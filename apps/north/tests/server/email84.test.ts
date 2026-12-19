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
const send = { subject: "NORTH windows · Wed 3 Mar – Tue 9 Mar", text: "Wed 3 Mar\n08:30–10:30 Morning focus", file: { name: "north-windows-2027-03-03.north", base64: Buffer.from("{\"format\":\"north-archive\"}").toString("base64") } };

async function confirmed(w: ReturnType<typeof world>, address = "owner@example.com") {
  expect((await w.call("email/start", { json: { address } })).status).toBe(200);
  const link = linkIn(w.mails.at(-1)!.text, "email/confirm");
  const page = await w.call(`email/confirm?t=${link[1]}`, { auth: null });
  expect(await page.text()).toContain("Email confirmed");
}

describe("NORTH emails my windows (slice 84)", () => {
  it("Scenario: Email my windows for the next 7 days to my confirmed address", async () => {
    const w = world();
    expect(await (await w.call("email/status", { json: {} })).json()).toMatchObject({ configured: true, address: null, pending: null });
    await confirmed(w);
    expect(w.mails[0]).toMatchObject({ to: ["owner@example.com"], subject: "Confirm your email for NORTH", from: "NORTH <onboarding@resend.dev>" });
    expect(await (await w.call("email/status", { json: {} })).json()).toMatchObject({ address: "owner@example.com", sentToday: 0 });
    const r = await w.call("email/send", { json: send });
    expect(await r.json()).toMatchObject({ ok: true, to: "owner@example.com" });
    const m = w.mails.at(-1)!;
    expect(m).toMatchObject({ to: ["owner@example.com"], subject: send.subject, attachments: [{ filename: "north-windows-2027-03-03.north", content: send.file.base64 }] });
    expect(m.text).toMatch(/^Wed 3 Mar\n08:30–10:30 Morning focus\n\n—\nYou get this because you asked NORTH/);
    expect(m.headers).toMatchObject({ "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    // EMAIL_FROM switches to the owner's own domain for public use, with no code change.
    const pub = world({ RESEND_API_KEY: "re_synthetic", EMAIL_FROM: "NORTH <backup@mail.north.example>" });
    await confirmed(pub);
    expect(pub.mails[0]!.from).toBe("NORTH <backup@mail.north.example>");
  });

  it("Scenario: NORTH only emails an address I confirmed, at most 10 a day", async () => {
    const w = world();
    // Not confirmed yet: nothing is sent.
    expect((await w.call("email/send", { json: send })).status).toBe(409);
    await w.call("email/start", { json: { address: "owner@example.com" } });
    expect((await w.call("email/send", { json: send })).status).toBe(409);
    // A wrong or old link confirms nothing.
    expect(await (await w.call("email/confirm?t=forged-token", { auth: null })).text()).toContain("expired");
    // The sender cannot pick another recipient: the body's "to" is ignored.
    const link = linkIn(w.mails.at(-1)!.text, "email/confirm");
    await w.call(`email/confirm?t=${link[1]}`, { auth: null });
    await w.call("email/send", { json: { ...send, to: "someone-else@example.com" } });
    expect(w.mails.at(-1)!.to).toEqual(["owner@example.com"]);
    // Only a file NORTH made, and nothing without the NORTH key.
    expect((await w.call("email/send", { json: { ...send, file: { name: "invoice.exe", base64: "AAAA" } } })).status).toBe(400);
    expect((await w.call("email/send", { json: send, auth: "WRONG-KEY" })).status).toBe(401);
    // Ten a day.
    for (let i = 2; i <= 10; i++) expect((await w.call("email/send", { json: send })).status).toBe(200);
    const eleventh = await w.call("email/send", { json: send });
    expect([eleventh.status, (await eleventh.json()).error]).toEqual([429, "NORTH sends at most 10 emails a day. Try again tomorrow."]);
    // Stop link: opening it only asks; the button (or one-click POST) stops the emails.
    const stop = linkIn(w.mails.at(-1)!.text, "email/stop");
    expect(await (await w.call(`email/stop?t=${stop[1]}`, { auth: null })).text()).toContain("Stop the emails");
    expect(await (await w.call("email/status", { json: {} })).json()).toMatchObject({ address: "owner@example.com" });
    await w.call(`email/stop?t=${stop[1]}`, { auth: null, method: "POST" });
    expect(await (await w.call("email/status", { json: {} })).json()).toMatchObject({ address: null });
  });

  it("Scenario: Email that cannot go out says why in one line", async () => {
    const off = world({ RESEND_API_KEY: undefined });
    expect(await (await off.call("email/status", { json: {} })).json()).toMatchObject({ configured: false });
    expect((await off.call("email/start", { json: { address: "owner@example.com" } })).status).toBe(503);
    const w = world();
    expect((await w.call("email/start", { json: { address: "not an address" } })).status).toBe(400);
    w.setResend(403);
    const r = await w.call("email/start", { json: { address: "other@example.com" } });
    expect([r.status, (await r.json()).error]).toEqual([502, expect.stringMatching(/only sends to the address you signed up to Resend with/)]);
    expect(await (await w.call("email/status", { json: {} })).json()).toMatchObject({ pending: null });   // a failed link leaves nothing waiting
  });
});
