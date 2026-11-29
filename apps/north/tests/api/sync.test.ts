import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, signIn, stopMongo, OWNER_A, ORIGIN, mongo } from "./harness.ts";
import { MemoryOutbox, pushOnce, type SyncTransport, type QueuedOp } from "@north/storage";

beforeAll(mongo, 180_000);                 // starting the replica set can be slow; it is not part of any scenario
afterAll(stopMongo, 60_000);

const op = (over: Partial<QueuedOp> = {}): QueuedOp => ({
  opId: crypto.randomUUID(), entityType: "transactions", entityId: "t-1", baseVersion: 0, op: "put", deviceId: "dev-a", epoch: 0,
  data: { id: "t-1", type: "expense", date: "2027-03-02", payee: "Synthetic Grocer", postings: [{ accountId: "chk", amountMinor: -4_250 }] }, ...over,
});

function transport(h: Awaited<ReturnType<typeof app>>, headers: Record<string, string>, fail?: { afterServer: number }): SyncTransport {
  let calls = 0;
  return {
    async push(body) {
      const r = await h.app.inject({ method: "POST", url: "/v1/sync/push", headers, payload: body });
      calls++;
      if (fail && calls <= fail.afterServer) throw new Error("network dropped before the acknowledgement arrived");
      if (r.statusCode !== 200) throw Object.assign(new Error(r.json().code), { status: r.statusCode });
      return r.json();
    },
  };
}

describe("sync", () => {
  it("Scenario: Synchronize idempotently after reconnect", async () => {
    const h = await app();
    const a = await signIn(h, OWNER_A);
    const box = new MemoryOutbox([op()]);
    await expect(pushOnce(box, transport(h, a.headers, { afterServer: 1 }), { deviceId: "dev-a", epoch: 0 })).rejects.toThrow(/network/);
    expect(box.pending()).toHaveLength(1);                                     // not cleared without an ack
    expect(await h.db.collection("syncRecords").countDocuments()).toBe(1);     // server did commit
    const res = await pushOnce(box, transport(h, a.headers), { deviceId: "dev-a", epoch: 0 });
    expect(res.results[0]).toMatchObject({ status: "duplicate", version: 1 });
    expect(box.pending()).toHaveLength(0);                                     // cleared after durable ack
    expect(await h.db.collection("syncRecords").countDocuments()).toBe(1);
    expect(await h.db.collection("changes").countDocuments()).toBe(1);         // exactly once
    const pull = await h.app.inject({ method: "GET", url: "/v1/sync/pull?cursor=0&limit=50", headers: a.headers });
    expect(pull.json()).toMatchObject({ changes: [{ entityId: "t-1", version: 1, op: "put" }], nextCursor: expect.any(String) });
    const again = await h.app.inject({ method: "GET", url: `/v1/sync/pull?cursor=${encodeURIComponent(pull.json().nextCursor)}&limit=50`, headers: a.headers });
    expect(again.json().changes).toEqual([]);
    await h.close();
  });

  it("Scenario: Resolve conflicting financial edits", async () => {
    const h = await app();
    const a = await signIn(h, OWNER_A);
    await pushOnce(new MemoryOutbox([op()]), transport(h, a.headers), { deviceId: "dev-a", epoch: 0 });
    const edit = (dev: string, amount: number) => op({ deviceId: dev, baseVersion: 1, data: { ...op().data, postings: [{ accountId: "chk", amountMinor: amount }] } });
    const r1 = await pushOnce(new MemoryOutbox([edit("dev-a", -5_000)]), transport(h, a.headers), { deviceId: "dev-a", epoch: 0 });
    const boxB = new MemoryOutbox([edit("dev-b", -6_000)]);
    const r2 = await pushOnce(boxB, transport(h, a.headers), { deviceId: "dev-b", epoch: 0 });
    expect(r1.results[0]!.status).toBe("applied");
    expect(r2.results[0]).toMatchObject({ status: "conflict", server: { version: 2, data: { postings: [{ amountMinor: -5_000 }] } } });
    expect(boxB.conflicts()).toHaveLength(1);                                  // kept for explicit resolution
    expect(boxB.pending()).toHaveLength(0);
    const stored = await h.db.collection("syncRecords").findOne({ entityId: "t-1" });
    expect(stored).toMatchObject({ version: 2, data: { postings: [{ amountMinor: -5_000 }] } }); // not silently overwritten
    // explicit choice: re-submit against the current version
    const chosen = boxB.resolve(boxB.conflicts()[0]!.opId, "mine");
    expect(chosen.baseVersion).toBe(2);
    const r3 = await pushOnce(boxB, transport(h, a.headers), { deviceId: "dev-b", epoch: 0 });
    expect(r3.results[0]).toMatchObject({ status: "applied", version: 3 });
    await h.close();
  });

  it("Scenario: Reject a replayed operation from a revoked session", async () => {
    const h = await app();
    const a = await signIn(h, OWNER_A);
    const body = { deviceId: "dev-a", epoch: 0, ops: [op()] };
    expect((await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: a.headers, payload: body })).statusCode).toBe(200);
    expect((await h.app.inject({ method: "POST", url: "/v1/auth/logout", headers: a.headers })).statusCode).toBe(200);
    const before = await h.db.collection("changes").countDocuments();
    const replay = await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: a.headers, payload: { ...body, ops: [op({ opId: crypto.randomUUID(), entityId: "t-2" })] } });
    expect(replay.statusCode).toBe(401);
    expect(replay.json().code).toBe("AUTH_REQUIRED");
    expect(await h.db.collection("changes").countDocuments()).toBe(before);
    // operator payloads in synced data are refused before storage
    const b = await signIn(h, OWNER_A);
    const bad = await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: b.headers, payload: { deviceId: "d", epoch: 0, ops: [op({ data: { id: "x", $where: "1" } as never })] } });
    expect(bad.statusCode).toBe(400);
    const typ = await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: b.headers, payload: { deviceId: "d", epoch: 0, ops: [op({ entityType: "sessions" as never })] } });
    expect(typ.statusCode).toBe(400);
    expect(ORIGIN).toMatch(/^https:/);
    await h.close();
  });
});
