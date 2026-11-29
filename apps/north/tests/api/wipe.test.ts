import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, signIn, stopMongo, OWNER_A, OWNER_B, ORIGIN, mongo } from "./harness.ts";

beforeAll(mongo, 180_000);                 // starting the replica set can be slow; it is not part of any scenario
afterAll(stopMongo, 60_000);
const put = (id: string, deviceId: string, epoch = 0) => ({ deviceId, epoch, ops: [{ opId: crypto.randomUUID(), entityType: "transactions", entityId: id, baseVersion: 0, op: "put", deviceId, epoch, data: { id, payee: "Wipe Synthetic", postings: [{ accountId: "chk", amountMinor: -100 }] } }] });
const ownerCounts = async (h: Awaited<ReturnType<typeof app>>, ownerId: string) => {
  const out: Record<string, number> = {};
  for (const c of ["ledgerTransactions", "syncRecords", "changes", "syncOps", "sessions", "devices"]) out[c] = await h.db.collection(c).countDocuments({ ownerId });
  return out;
};

describe("wipe", () => {
  it("Scenario: Wipe data without stale resurrection", async () => {
    const h = await app({ backupRetentionDays: 7 });
    const a = await signIn(h, OWNER_A), b = await signIn(h, OWNER_B);
    for (const [hdr, dev, id] of [[a, "dev-a", "a1"], [a, "dev-offline", "a2"], [b, "dev-b", "b1"]] as const)
      expect((await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: hdr.headers, payload: put(id, dev) })).statusCode).toBe(200);
    // re-authentication and the typed confirmation are both required
    expect((await h.app.inject({ method: "POST", url: "/v1/wipe/prepare", headers: a.headers, payload: { token: "wrong-token-000000000000", confirmation: "DELETE NORTH" } })).statusCode).toBe(401);
    expect((await h.app.inject({ method: "POST", url: "/v1/wipe/prepare", headers: a.headers, payload: { token: OWNER_A, confirmation: "delete" } })).statusCode).toBe(400);
    const prep = await h.app.inject({ method: "POST", url: "/v1/wipe/prepare", headers: a.headers, payload: { token: OWNER_A, confirmation: "DELETE NORTH" } });
    expect(prep.json()).toMatchObject({ jobId: expect.any(String), scopes: expect.arrayContaining(["server records", "sessions"]), retention: { backupRetentionDays: 7 } });
    const done = await h.app.inject({ method: "POST", url: "/v1/wipe/confirm", headers: a.headers, payload: { jobId: prep.json().jobId } });
    const receipt = done.json();
    expect(receipt).toMatchObject({ status: "pending_devices", scope: "owner workspace", verifiedCounts: { ledgerTransactions: 0, syncRecords: 0, changes: 0, syncOps: 0, sessions: 0 },
      devices: { pending: expect.arrayContaining(["dev-a", "dev-offline"]) }, backups: { retentionDays: 7, expiresAt: expect.any(String) }, signature: expect.any(String) });
    expect(JSON.stringify(receipt)).not.toMatch(/Wipe Synthetic|amountMinor/);
    expect(Object.values(await ownerCounts(h, "owner-a")).filter((c) => c > 0)).toEqual([]);
    expect((await ownerCounts(h, "owner-b")).syncRecords).toBe(1);                        // other owner untouched
    // old session is dead; a stale device with the old epoch cannot resurrect anything
    expect((await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: a.headers, payload: put("a1", "dev-offline") })).statusCode).toBe(401);
    const fresh = await signIn(h, OWNER_A);
    const stale = await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: fresh.headers, payload: put("a1", "dev-offline", 0) });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("STALE_EPOCH");
    expect(await h.db.collection("syncRecords").countDocuments({ ownerId: "owner-a" })).toBe(0);
    await h.close();
  });

  it("Scenario: Resume an interrupted wipe", async () => {
    const h = await app({ backupRetentionDays: 0 });
    const a = await signIn(h, OWNER_A);
    await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: a.headers, payload: put("a1", "dev-a") });
    const prep = await h.app.inject({ method: "POST", url: "/v1/wipe/prepare", headers: a.headers, payload: { token: OWNER_A, confirmation: "DELETE NORTH" } });
    h.wipeHooks.failAfter = "revoke";
    const crashed = await h.app.inject({ method: "POST", url: "/v1/wipe/confirm", headers: a.headers, payload: { jobId: prep.json().jobId } });
    expect(crashed.statusCode).toBe(500);
    const job = await h.ops.collection("deletionJobs").findOne({ jobId: prep.json().jobId });
    expect(job).toMatchObject({ status: "running", steps: { revoke: "done" } });
    expect(JSON.stringify(job)).not.toMatch(/Wipe Synthetic/);
    expect((await h.app.inject({ method: "POST", url: "/v1/sync/push", headers: a.headers, payload: put("a9", "dev-a") })).statusCode).toBe(401); // revoked already
    h.wipeHooks.failAfter = undefined;
    const receipt = await h.resumeWipes();
    expect(receipt).toHaveLength(1);
    expect(receipt[0]).toMatchObject({ status: "pending_devices", verifiedCounts: { syncRecords: 0, changes: 0 } });
    expect(await h.db.collection("syncRecords").countDocuments({ ownerId: "owner-a" })).toBe(0);
    expect(await h.resumeWipes()).toEqual([]);                                             // idempotent: nothing left to resume
    expect(ORIGIN).toBeTruthy();
    await h.close();
  });
});
