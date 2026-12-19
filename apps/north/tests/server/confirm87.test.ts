import { describe, expect, it } from "vitest";
import { handle } from "../../api/_lib/core.js";

// SYNTHETIC only: an in-memory Redis behind Upstash's REST shape and a fake Resend that records every email.
const ORIGIN = "https://north.example";
const KEY = "ABCD-EFGH-JKLM-NPQR-STUV";
function world(extra: Record<string, string | undefined> = { RESEND_API_KEY: "re_synthetic" }) {
  const env: Record<string, string | undefined> = { NORTH_ORIGIN: ORIGIN, KV_REST_API_URL: "https://kv.example", KV_REST_API_TOKEN: "kv-synthetic", NORTH_CONNECTOR_PASSWORD: KEY, ...extra };
  const kv = new Map<string, string>();
  const mails: Array<Record<string, unknown> & { to: string[]; subject: string; text: string; headers?: Record<string, string>; attachments?: Array<{ filename: string; content: string }> }> = [];
  let resendStatus = 200;
  const clock = Date.parse("2027-03-03T08:00:00Z");
  const fetchFn = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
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
    if (url === "https://api.resend.com/emails") {
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_synthetic");
      if (resendStatus !== 200) return new Response(JSON.stringify({ message: "You can only send testing emails to your own email address" }), { status: resendStatus });
      mails.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: `em_${mails.length}` }));
    }
    throw new Error("unexpected fetch " + url);
  }) as typeof fetch;
  const call = (path: string, o: { json?: unknown; auth?: string | null; method?: string } = {}) => {
    const headers: Record<string, string> = {};
    if (o.auth !== null) headers.Authorization = `Bearer ${o.auth ?? KEY}`;
    if (o.json !== undefined) headers["Content-Type"] = "application/json";
    return handle(new Request(`${ORIGIN}/n/${path}`, { method: o.method ?? (o.json === undefined ? "GET" : "POST"), headers, ...(o.json === undefined ? {} : { body: JSON.stringify(o.json) }) }), { env, fetch: fetchFn, now: () => clock });
  };
  return { call, mails, kv, setResend: (s: number) => { resendStatus = s; } };
}
const linkIn = (text: string, path: string) => text.match(new RegExp(`${ORIGIN}/n/${path}\\?t=([\\w-]+)`))!;
const codeIn = (text: string) => text.match(/Or type this code in NORTH \(Workspace → Email\): (\d{6})/)?.[1];

describe("Confirm my email with a code when the link cannot be tapped (slice 87)", () => {
  it("Scenario: A confirmation code works when the link in the email cannot be tapped", async () => {
    const w = world();
    expect((await w.call("email/start", { json: { address: "owner@example.com" } })).status).toBe(200);
    const mail = w.mails.at(-1)! as unknown as { text: string; html: string };
    const code = codeIn(mail.text)!;
    expect(code).toMatch(/^\d{6}$/);
    expect(mail.html).toContain(code);                          // the code is in the email itself, readable with links off
    expect(mail.text).toMatch(linkIn(mail.text, "email/confirm")[0]!);   // the link is still there
    expect(JSON.stringify([...w.kv.values()])).not.toContain(code);      // the server keeps only a hash of the code
    const r = await w.call("email/verify", { json: { code: `${code.slice(0, 3)} ${code.slice(3)}` } });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, address: "owner@example.com" });
    expect(await (await w.call("email/status", { json: {} })).json()).toMatchObject({ address: "owner@example.com", pending: null });
    // The link was not needed, and a used code does not work twice.
    expect((await w.call("email/verify", { json: { code } })).status).toBe(410);
    // Only NORTH with the key can try a code.
    expect((await w.call("email/verify", { json: { code }, auth: "WRONG-KEY-WRONG-KEY-WRONG" })).status).toBe(401);
  });

  it("Scenario: A wrong code is refused, and five wrong codes end it", async () => {
    const w = world();
    await w.call("email/start", { json: { address: "owner@example.com" } });
    const code = codeIn((w.mails.at(-1)! as { text: string }).text)!;
    const wrong = code === "000000" ? "111111" : "000000";
    const first = await w.call("email/verify", { json: { code: wrong } });
    expect(first.status).toBe(400);
    expect(await first.json()).toMatchObject({ error: "That code is not right. 4 tries left." });
    for (const left of ["3 tries", "2 tries", "1 try"]) {
      expect(await (await w.call("email/verify", { json: { code: wrong } })).json()).toMatchObject({ error: `That code is not right. ${left} left.` });
    }
    const last = await w.call("email/verify", { json: { code: wrong } });
    expect(last.status).toBe(429);
    expect(await last.json()).toMatchObject({ error: "Too many wrong codes. Send a new link." });
    // Even the right code is refused now, and nothing is confirmed.
    expect((await w.call("email/verify", { json: { code } })).status).toBe(410);
    expect(await (await w.call("email/status", { json: {} })).json()).toMatchObject({ address: null, pending: null });
    // The link from that email no longer works either.
    expect(await (await w.call(`email/confirm?t=${linkIn((w.mails.at(-1)! as { text: string }).text, "email/confirm")[1]}`, { auth: null })).text()).toContain("expired");
  });
});
