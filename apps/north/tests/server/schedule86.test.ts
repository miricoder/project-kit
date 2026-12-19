import { describe, expect, it } from "vitest";
import { createHash, createHmac } from "node:crypto";
import { handle } from "../../api/_lib/core.js";
import { b64u } from "../../api/_lib/push.js";

// SYNTHETIC only: an in-memory Redis behind Upstash's REST shape, a recording QStash and a fake Resend.
const ORIGIN = "https://north.example";
const KEY = "ABCD-EFGH-JKLM-NPQR-STUV";
function world() {
  const env: Record<string, string> = {
    NORTH_ORIGIN: ORIGIN, KV_REST_API_URL: "https://kv.example", KV_REST_API_TOKEN: "kv-synthetic", NORTH_CONNECTOR_PASSWORD: KEY, RESEND_API_KEY: "re_synthetic",
    QSTASH_TOKEN: "qs-synthetic", QSTASH_CURRENT_SIGNING_KEY: "sig_current_synthetic", QSTASH_NEXT_SIGNING_KEY: "sig_next_synthetic",
  };
  const kv = new Map<string, string>();
  const mails: Array<{ to: string[]; subject: string; text: string; attachments?: Array<{ filename: string; content: string }> }> = [];
  const published: Array<{ dest: string; body: { key: string; at: number }; notBefore: number; id: string }> = [];
  const cancelled: string[] = [];
  let clock = Date.parse("2027-03-03T10:42:00Z"), n = 0;
  const fetchFn = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    if (url.startsWith("https://kv.example")) {
      const [c, ...a] = JSON.parse(String(init.body)) as string[];
      let result: unknown = null;
      switch (c) {
        case "GET": result = kv.get(a[0]!) ?? null; break;
        case "SET": kv.set(a[0]!, a[1]!); result = "OK"; break;
        case "DEL": result = kv.delete(a[0]!) ? 1 : 0; break;
        case "INCR": kv.set(a[0]!, String(Number(kv.get(a[0]!) ?? 0) + 1)); result = Number(kv.get(a[0]!)); break;
        case "EXPIRE": result = 1; break;
        default: throw new Error("unexpected redis " + c);
      }
      return new Response(JSON.stringify({ result }));
    }
    if (url.startsWith("https://qstash.upstash.io/v2/publish/")) {
      const id = `msg_${++n}`;
      published.push({ dest: url.slice("https://qstash.upstash.io/v2/publish/".length), body: JSON.parse(String(init.body)), notBefore: Number(headers["upstash-not-before"]), id });
      return new Response(JSON.stringify({ messageId: id }));
    }
    if (url.startsWith("https://qstash.upstash.io/v2/messages/")) { cancelled.push(url.split("/").pop()!); return new Response("{}"); }
    if (url === "https://api.resend.com/emails") { mails.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ id: `em_${mails.length}` })); }
    throw new Error("unexpected fetch " + url);
  }) as typeof fetch;
  const call = (path: string, o: { json?: unknown; body?: string; auth?: string | null; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { ...o.headers };
    if (o.auth !== null) headers.Authorization = `Bearer ${o.auth ?? KEY}`;
    const body = o.json !== undefined ? JSON.stringify(o.json) : o.body;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return handle(new Request(`${ORIGIN}/n/${path}`, { method: body === undefined ? "GET" : "POST", headers, ...(body === undefined ? {} : { body }) }), { env, fetch: fetchFn, now: () => clock });
  };
  const signed = (bodyText: string, key = env.QSTASH_CURRENT_SIGNING_KEY!) => {
    const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" })), now = Math.floor(clock / 1000);
    const claims = b64u(JSON.stringify({ iss: "Upstash", sub: `${ORIGIN}/n/email/fire`, exp: now + 300, nbf: now - 1, body: createHash("sha256").update(bodyText).digest("base64url") }));
    return `${head}.${claims}.${createHmac("sha256", key).update(`${head}.${claims}`).digest("base64url")}`;
  };
  const fire = (m: { key: string; at: number }, sign = true) => { const raw = JSON.stringify(m); return call("email/fire", { body: raw, auth: null, headers: sign ? { "Upstash-Signature": signed(raw) } : {} }); };
  return { call, fire, mails, published, cancelled, kv, tick: (ms: number) => { clock += ms; }, get clock() { return clock; } };
}
async function confirmed(w: ReturnType<typeof world>) {
  await w.call("email/start", { json: { address: "owner@example.com" } });
  const t = w.mails.at(-1)!.text.match(/email\/confirm\?t=([\w-]+)/)![1];
  await w.call(`email/confirm?t=${t}`, { auth: null });
  w.mails.length = 0;
}
const locked = Buffer.from(JSON.stringify({ format: "north-archive", formatVersion: 1, ct: "c3ludGhldGljLWxvY2tlZA" })).toString("base64");
const item = (key: string, at: number, text: string) => ({ key, at, subject: "NORTH windows · Wed 3 Mar", text, file: { name: "north-windows-2027-03-03.north", base64: locked } });

describe("Scheduled emails on NORTH's server (slice 86)", () => {
  it("Scenario: A Later email is listed and sent at its time with the latest plans", async () => {
    const w = world();
    await confirmed(w);
    const at = w.clock + 20 * 3_600_000;
    const r = await w.call("email/schedule", { json: { items: [item("job:j1", at, "16:00–17:00 Synthetic focus\n  ● Medium · Synthetic call · To do")] } });
    expect(await r.json()).toMatchObject({ ok: true, scheduled: 1, published: 1, cancelled: 0 });
    expect(w.published[0]).toMatchObject({ dest: `${ORIGIN}/n/email/fire`, body: { key: "job:j1", at }, notBefore: Math.floor(at / 1000) });
    expect((await (await w.call("email/status", { json: {} })).json()).scheduled).toEqual([{ key: "job:j1", at }]);
    // A change after scheduling replaces the prepared copy; the time is the same, so QStash keeps its message.
    await w.call("email/schedule", { json: { items: [item("job:j1", at, "16:00–17:00 Synthetic focus\n  ● Medium · Synthetic call moved · To do")] } });
    expect(w.published).toHaveLength(1);
    expect(w.cancelled).toEqual([]);
    w.tick(20 * 3_600_000);
    expect(await (await w.fire({ key: "job:j1", at })).json()).toEqual({ ok: true, sent: 1 });
    expect(w.mails).toHaveLength(1);
    expect(w.mails[0]).toMatchObject({ to: ["owner@example.com"], subject: "NORTH windows · Wed 3 Mar" });
    expect(w.mails[0]!.text).toContain("Synthetic call moved");
    const st = await (await w.call("email/status", { json: {} })).json();
    expect(st.scheduled).toEqual([]);
    expect(st.log).toEqual([{ key: "job:j1", at, ok: true, sentAt: w.clock }]);
    // QStash retrying the same message sends nothing more.
    await w.fire({ key: "job:j1", at });
    expect(w.mails).toHaveLength(1);
  });

  it("Scenario: A daily routine emails every day until cancelled", async () => {
    const w = world();
    await confirmed(w);
    const d1 = w.clock + 3_600_000, d2 = d1 + 86_400_000;
    await w.call("email/schedule", { json: { items: [item("r:r1:2027-03-04", d1, "Day 1"), item("r:r1:2027-03-05", d2, "Day 2")] } });
    expect(w.published.map((p) => p.body.key)).toEqual(["r:r1:2027-03-04", "r:r1:2027-03-05"]);
    // Cancelling the routine sends an empty set: QStash's messages are cancelled and nothing goes out.
    await w.call("email/schedule", { json: { items: [] } });
    expect(w.cancelled).toEqual(["msg_1", "msg_2"]);
    w.tick(3_600_000);
    expect(await (await w.fire({ key: "r:r1:2027-03-04", at: d1 })).json()).toEqual({ ok: true, sent: 0 });
    expect(w.mails).toHaveLength(0);
    // A moved time cancels the old message and the old time sends nothing.
    await w.call("email/schedule", { json: { items: [item("job:j2", d2, "x")] } });
    await w.call("email/schedule", { json: { items: [item("job:j2", d2 + 600_000, "x")] } });
    expect(w.cancelled).toContain("msg_3");
    expect(await (await w.fire({ key: "job:j2", at: d2 })).json()).toEqual({ ok: true, sent: 0 });
  });

  it("Scenario: A scheduled email carries the locked file and the server never unlocks it", async () => {
    const w = world();
    await confirmed(w);
    const at = w.clock + 600_000;
    await w.call("email/schedule", { json: { items: [item("job:j1", at, "Synthetic")] } });
    // Only QStash, signing with its key, can make the server send.
    expect((await w.fire({ key: "job:j1", at }, false)).status).toBe(401);
    expect((await w.call("email/fire", { json: { key: "job:j1", at } })).status).toBe(401);
    w.tick(600_000);
    await w.fire({ key: "job:j1", at });
    // The attachment is byte for byte what the device locked; nothing on the server reads inside it.
    expect(w.mails[0]!.attachments).toEqual([{ filename: "north-windows-2027-03-03.north", content: locked }]);
    // A file that is not a NORTH windows file, a time past 7 days, or too many emails are refused.
    expect((await w.call("email/schedule", { json: { items: [{ ...item("job:x", at + 60_000, "x"), file: { name: "evil.exe", base64: locked } }] } })).status).toBe(400);
    expect((await w.call("email/schedule", { json: { items: [item("job:x", w.clock + 8 * 86_400_000, "x")] } })).status).toBe(400);
    expect((await w.call("email/schedule", { json: { items: Array.from({ length: 21 }, (_, i) => item(`job:${i}`, w.clock + 3_600_000, "x")) } })).status).toBe(400);
    expect((await w.call("email/schedule", { json: { items: [] }, auth: "WRONG-KEY" })).status).toBe(401);
  });

  it("Scenario: A scheduled email NORTH could not send waits for me", async () => {
    const w = world();
    // No confirmed address at the time: the server logs why, so the app can show it waiting.
    const at = w.clock + 600_000;
    await w.call("email/schedule", { json: { items: [item("job:j1", at, "Synthetic")] } });
    w.tick(600_000);
    expect(await (await w.fire({ key: "job:j1", at })).json()).toEqual({ ok: true, sent: 0 });
    expect((await (await w.call("email/status", { json: {} })).json()).log).toEqual([{ key: "job:j1", at, ok: false, error: "No confirmed email address.", sentAt: w.clock }]);
  });
});
