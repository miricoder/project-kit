import { describe, expect, it } from "vitest";
import { createECDH, createHash, createHmac, createPublicKey, generateKeyPairSync, randomBytes, verify } from "node:crypto";
// @ts-expect-error http_ece ships no types; it is an independent RFC 8188 implementation used only to check ours.
import ece from "http_ece";
import { handle, allowedRedirect, HORIZON_MS } from "../../api/_lib/core.js";
import { encryptPush, vapidAuthorization, b64u, unb64u, validSubscription } from "../../api/_lib/push.js";
import { verifyQstash } from "../../api/_lib/stores.js";

// Synthetic keys and stores only: an in-memory Redis behind Upstash's REST shape, a recording QStash,
// and a fake Apple push endpoint that decrypts what NORTH sends.
const ORIGIN = "https://north.example";
function vapid() {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = privateKey.export({ format: "jwk" }) as { x: string; y: string; d: string };
  return { pub: b64u(Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)])), priv: jwk.d };
}
function world(extra: Record<string, string> = {}) {
  const v = vapid();
  const env: Record<string, string> = {
    NORTH_ORIGIN: ORIGIN, KV_REST_API_URL: "https://kv.example", KV_REST_API_TOKEN: "kv-synthetic", QSTASH_TOKEN: "qs-synthetic",
    QSTASH_CURRENT_SIGNING_KEY: "sig_current_synthetic", QSTASH_NEXT_SIGNING_KEY: "sig_next_synthetic",
    VAPID_PUBLIC_KEY: v.pub, VAPID_PRIVATE_KEY: v.priv, NORTH_CONNECTOR_PASSWORD: "ABCD-EFGH-JKLM-NPQR-STUV", ...extra,
  };
  const kv = new Map<string, string>(); const hashes = new Map<string, Map<string, string>>();
  const h = (k: string) => { if (!hashes.has(k)) hashes.set(k, new Map()); return hashes.get(k)!; };
  const published: Array<{ dest: string; body: unknown; notBefore: number; id: string }> = [];
  const cancelled: string[] = []; const schedules: string[] = []; const pushes: Array<{ url: string; headers: Record<string, string>; body: Buffer }> = [];
  let clock = Date.parse("2026-12-14T08:00:00Z"); let n = 0; let pushStatus = 201;
  const fetchFn = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, val]) => [k.toLowerCase(), val]));
    if (url.startsWith("https://kv.example")) {
      expect(headers.authorization).toBe("Bearer kv-synthetic");
      const [c, ...a] = JSON.parse(String(init.body)) as string[];
      let result: unknown = null;
      switch (c) {
        case "GET": result = kv.get(a[0]!) ?? null; break;
        case "SET": kv.set(a[0]!, a[1]!); result = "OK"; break;
        case "GETDEL": result = kv.get(a[0]!) ?? null; kv.delete(a[0]!); break;
        case "DEL": result = kv.delete(a[0]!) ? 1 : 0; break;
        case "INCR": kv.set(a[0]!, String(Number(kv.get(a[0]!) ?? 0) + 1)); result = Number(kv.get(a[0]!)); break;
        case "EXPIRE": result = 1; break;
        case "HSET": h(a[0]!).set(a[1]!, a[2]!); result = 1; break;
        case "HDEL": result = h(a[0]!).delete(a[1]!) ? 1 : 0; break;
        case "HGETALL": result = [...h(a[0]!).entries()].flat(); break;
        case "EVAL": {
          expect(a[0]).toContain("north-sync-cas");
          const [, , revKey, blobKey, ifRev, value] = a;
          const cur = Number(kv.get(revKey!) ?? 0);
          if (cur !== Number(ifRev)) { result = -1; break; }
          kv.set(blobKey!, value!); kv.set(revKey!, String(cur + 1)); result = cur + 1; break;
        }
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
    if (url.startsWith("https://qstash.upstash.io/v2/schedules/")) { schedules.push(headers["upstash-cron"]!); return new Response(JSON.stringify({ scheduleId: "north-tick" })); }
    if (url.startsWith("https://web.push.apple.com/")) { pushes.push({ url, headers, body: Buffer.from(init.body as Uint8Array) }); return new Response(null, { status: pushStatus }); }
    throw new Error("unexpected fetch " + url);
  }) as typeof fetch;
  const call = (path: string, init: RequestInit & { json?: unknown; auth?: string | null } = {}) => {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
    if (init.auth !== null) headers.Authorization = `Bearer ${init.auth ?? env.NORTH_CONNECTOR_PASSWORD}`;
    if (init.json !== undefined) headers["Content-Type"] = "application/json";
    return handle(new Request(ORIGIN + path, { method: init.method ?? (init.json !== undefined || init.body ? "POST" : "GET"), headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body }), { env, fetch: fetchFn, now: () => clock });
  };
  const signed = (bodyText: string, key = env.QSTASH_CURRENT_SIGNING_KEY!) => {
    const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const now = Math.floor(clock / 1000);
    const claims = b64u(JSON.stringify({ iss: "Upstash", sub: `${ORIGIN}/n/push/fire`, exp: now + 300, nbf: now - 1, body: createHash("sha256").update(bodyText).digest("base64url") }));
    return `${head}.${claims}.${createHmac("sha256", key).update(`${head}.${claims}`).digest("base64url")}`;
  };
  const ua = createECDH("prime256v1"); ua.generateKeys(); const auth = randomBytes(16);
  const subscription = { endpoint: "https://web.push.apple.com/QSynthetic-device-token", keys: { p256dh: b64u(ua.getPublicKey()), auth: b64u(auth) } };
  const decrypt = (b: Buffer) => JSON.parse(ece.decrypt(b, { version: "aes128gcm", privateKey: ua, authSecret: b64u(auth) }).toString("utf8"));
  return { env, kv, hashes, published, cancelled, schedules, pushes, call, signed, subscription, decrypt, tick: (ms: number) => { clock += ms; }, get clock() { return clock; }, setPushStatus: (s: number) => { pushStatus = s; } };
}

describe("Push notifications from NORTH's server (slice 33)", () => {
  it("Window alerts arrive from NORTH while it is closed", async () => {
    const w = world();
    // The encryption matches an independent implementation and the VAPID token verifies with the public key.
    const sealed = encryptPush(JSON.stringify({ hi: "there" }), w.subscription.keys.p256dh, w.subscription.keys.auth);
    expect(w.decrypt(sealed)).toEqual({ hi: "there" });
    const header = vapidAuthorization(w.subscription.endpoint, w.env.VAPID_PUBLIC_KEY!, w.env.VAPID_PRIVATE_KEY!, ORIGIN, 1_800_000_000);
    const [, t, k] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
    const [h, c, s] = t!.split(".");
    const pub = unb64u(k!);
    const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: "jwk" });
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key, dsaEncoding: "ieee-p1363" }, unb64u(s!))).toBe(true);
    expect(JSON.parse(unb64u(c!).toString())).toMatchObject({ aud: "https://web.push.apple.com", sub: ORIGIN });

    // The phone subscribes and sends its reminders; only those within QStash's horizon are scheduled.
    expect((await w.call("/n/push/subscribe", { json: { subscription: w.subscription } })).status).toBe(200);
    const at = w.clock + 45 * 60_000;
    const res = await w.call("/n/push/nudges", { json: { nudges: [
      { id: "window:w1:15", at, title: "⏱ Deep work · closes in 15 min", body: "2 success criteria\nFinish strong.", route: "#/plan" },
      { id: "goal:g1:20160", at: w.clock + HORIZON_MS + 86_400_000, title: "⚑ Race · in 2 weeks", body: "Start your build.", route: "#/goals" },
    ] } });
    expect(await res.json()).toMatchObject({ ok: true, saved: 2, scheduled: 1, published: 1 });
    expect(w.published).toHaveLength(1);
    expect(w.published[0]).toMatchObject({ dest: `${ORIGIN}/n/push/fire`, body: { id: "window:w1:15" }, notBefore: Math.floor(at / 1000) });
    expect(w.schedules).toEqual(["0 */6 * * *"]);

    // Saving the same reminders again schedules nothing twice; moving one cancels the old delivery.
    await w.call("/n/push/nudges", { json: { nudges: [{ id: "window:w1:15", at, title: "⏱ Deep work · closes in 15 min", body: "x", route: "#/plan" }] } });
    expect(w.published).toHaveLength(1);
    // Slice 57: the route says which window to open; anything else falls back to Today.
    await w.call("/n/push/nudges", { json: { nudges: [{ id: "window:w1:15.2", at: at + 600_000, title: "⏱ Deep work · closes in 15 min", body: "x", route: "#/plan?open=window:w1" }] } });
    expect(w.cancelled).toEqual(["msg_1"]);
    expect(w.published).toHaveLength(2);

    // QStash delivers at the time: an unsigned call is refused, a signed one pushes to the phone.
    w.tick(55 * 60_000);
    const raw = JSON.stringify({ id: "window:w1:15.2" });
    expect((await w.call("/n/push/fire", { body: raw, auth: null, headers: { "Content-Type": "application/json" } })).status).toBe(401);
    expect((await w.call("/n/push/fire", { body: raw, auth: null, headers: { "Upstash-Signature": w.signed(raw, "wrong") } })).status).toBe(401);
    const fired = await w.call("/n/push/fire", { body: raw, auth: null, headers: { "Upstash-Signature": w.signed(raw, w.env.QSTASH_NEXT_SIGNING_KEY!) } });
    expect(await fired.json()).toMatchObject({ ok: true, sent: 1 });
    expect(w.pushes).toHaveLength(1);
    expect(w.pushes[0]!.headers["content-encoding"]).toBe("aes128gcm");
    expect(w.pushes[0]!.headers.authorization).toMatch(/^vapid t=/);
    expect(w.decrypt(w.pushes[0]!.body)).toEqual({ title: "⏱ Deep work · closes in 15 min", body: "x", tag: "window:w1:15.2", route: "#/plan?open=window:w1" });

    // The six-hourly tick does not send it again, and a phone that unsubscribed is forgotten.
    const tick = JSON.stringify({ tick: true });
    await w.call("/n/push/fire", { body: tick, auth: null, headers: { "Upstash-Signature": w.signed(tick) } });
    expect(w.published).toHaveLength(2);
    w.setPushStatus(410);
    await w.call("/n/push/test", { json: {} });
    expect(w.hashes.get("north:subs")!.size).toBe(0);
  });

  it("The NORTH app must sign in with the NORTH key", async () => {
    const w = world();
    expect((await w.call("/n/push/test", { json: {}, auth: "wrong-key" })).status).toBe(401);
    expect((await w.call("/n/push/test", { json: {}, auth: null })).status).toBe(401);
    expect(await (await w.call("/n/status", { auth: null })).json()).toEqual({ redis: true, qstash: true, keys: true, vapidPublicKey: w.env.VAPID_PUBLIC_KEY });
    expect(validSubscription({ endpoint: "https://attacker.example/x", keys: w.subscription.keys })).toBe(false);
    expect((await w.call("/n/push/subscribe", { json: { subscription: { ...w.subscription, endpoint: "https://169.254.169.254/latest" } } })).status).toBe(400);
    const bare = world({ NORTH_CONNECTOR_PASSWORD: "", VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "" });
    expect(await (await bare.call("/n/status", { auth: null })).json()).toMatchObject({ keys: false });
    expect((await bare.call("/n/check", { json: {} })).status).toBe(503);
    expect(verifyQstash(w.env, "{}", null, 0)).toBe(false);
  });
});

describe("The NORTH connector for Claude (slice 33)", () => {
  async function connect(w: ReturnType<typeof world>) {
    const meta = await (await w.call("/.well-known/oauth-authorization-server", { auth: null })).json();
    expect(meta).toMatchObject({ authorization_endpoint: `${ORIGIN}/oauth/authorize`, token_endpoint: `${ORIGIN}/oauth/token`, code_challenge_methods_supported: ["S256"] });
    const redirect = "https://claude.ai/api/mcp/auth_callback";
    const reg = await (await w.call("/oauth/register", { auth: null, json: { client_name: "Claude", redirect_uris: [redirect] } })).json();
    const verifier = "synthetic-verifier-0123456789-abcdefghijklmnopqrstuvwxyz";
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const q = new URLSearchParams({ client_id: reg.client_id, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "s1" });
    const form = await w.call(`/oauth/authorize?${q}`, { auth: null });
    expect(form.status).toBe(200);
    expect(await form.text()).toContain("Connect Claude to NORTH");
    expect(form.headers.get("content-security-policy")).toContain("form-action 'self' https://claude.ai");
    const wrong = await w.call("/oauth/authorize", { auth: null, body: `${q}&password=nope`, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    expect(wrong.status).toBe(401);
    const ok = await w.call("/oauth/authorize", { auth: null, body: `${q}&password=${encodeURIComponent(w.env.NORTH_CONNECTOR_PASSWORD!)}`, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    expect(ok.status).toBe(302);
    const back = new URL(ok.headers.get("location")!);
    expect(back.origin + back.pathname).toBe(redirect);
    expect(back.searchParams.get("state")).toBe("s1");
    const tok = (body: Record<string, string>) => w.call("/oauth/token", { auth: null, body: new URLSearchParams(body).toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    const code = back.searchParams.get("code")!;
    expect((await tok({ grant_type: "authorization_code", code, client_id: reg.client_id, redirect_uri: redirect, code_verifier: "not-the-verifier" })).status).toBe(400);
    // A failed PKCE check burns the code, so sign in again.
    const ok2 = await w.call("/oauth/authorize", { auth: null, body: `${q}&password=${encodeURIComponent(w.env.NORTH_CONNECTOR_PASSWORD!)}`, headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    const code2 = new URL(ok2.headers.get("location")!).searchParams.get("code")!;
    const t = await (await tok({ grant_type: "authorization_code", code: code2, client_id: reg.client_id, redirect_uri: redirect, code_verifier: verifier })).json();
    expect(t).toMatchObject({ token_type: "Bearer" });
    const refreshed = await (await tok({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: reg.client_id })).json();
    expect(refreshed.access_token).toBeTruthy();
    expect((await tok({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: reg.client_id })).status).toBe(400);
    // connect() already used one wrong try; seven more make eight.
    lockout = async () => {
      for (let i = 0; i < 7; i++) expect((await w.call("/oauth/authorize", { auth: null, body: `${q}&password=wrong${i}`, headers: { "Content-Type": "application/x-www-form-urlencoded" } })).status).toBe(401);
      return (await w.call("/oauth/authorize", { auth: null, body: `${q}&password=${encodeURIComponent(w.env.NORTH_CONNECTOR_PASSWORD!)}`, headers: { "Content-Type": "application/x-www-form-urlencoded" } })).status;
    };
    return refreshed.access_token as string;
  }
  let lockout: () => Promise<number> = async () => 0;
  const rpc = (w: ReturnType<typeof world>, access: string, method: string, params: unknown = {}, id: number | null = 1) =>
    w.call("/mcp", { auth: access, json: { jsonrpc: "2.0", ...(id === null ? {} : { id }), method, params }, headers: { Accept: "application/json, text/event-stream" } });

  it("Claude signs in to NORTH with the connector password", async () => {
    const w = world();
    const noAuth = await w.call("/mcp", { auth: null, json: { jsonrpc: "2.0", id: 1, method: "initialize", params: {} } });
    expect(noAuth.status).toBe(401);
    expect(noAuth.headers.get("www-authenticate")).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`);
    expect(await (await w.call("/.well-known/oauth-protected-resource/mcp", { auth: null })).json()).toMatchObject({ resource: `${ORIGIN}/mcp`, authorization_servers: [ORIGIN] });
    expect(allowedRedirect("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(allowedRedirect("https://evil.example/cb")).toBe(false);
    expect((await w.call("/oauth/register", { auth: null, json: { redirect_uris: ["https://evil.example/cb"] } })).status).toBe(400);
    const access = await connect(w);
    const init = await (await rpc(w, access, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude", version: "1" } })).json();
    expect(init.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "NORTH" }, capabilities: { tools: {} } });
    expect((await rpc(w, access, "notifications/initialized", {}, null)).status).toBe(202);
    const tools = (await (await rpc(w, access, "tools/list")).json()).result.tools.map((t: { name: string }) => t.name);
    expect(tools).toEqual(["get_overview", "get_windows", "get_open_plans", "get_coaching_guide", "propose_windows", "list_proposals"]);
    // Repeated wrong passwords lock sign-in for 15 minutes, even for the right one.
    expect(await lockout()).toBe(429);
  });

  it("Claude reads my week and proposes windows I approve in NORTH", async () => {
    const w = world();
    const access = await connect(w);
    const call = async (name: string, args: unknown = {}) => (await (await rpc(w, access, "tools/call", { name, arguments: args })).json()).result;
    expect((await call("get_overview")).isError).toBe(true);
    const snapshot = { version: 1, today: "2026-12-14", syncedAt: "2026-12-14T08:00:00Z", routine: { style: "Deep work", mustHaves: [{ title: "Work", start: "09:00", end: "17:00" }] },
      stats7: { score: 0.78 }, windows: [{ date: "2026-12-14", start: "2026-12-14T18:00", end: "2026-12-14T20:00", title: "Growth" }, { date: "2026-12-15", start: "2026-12-15T18:00", end: "2026-12-15T20:00", title: "Read" }],
      openPlans: [{ text: "Export project photos", carried: 3 }], stuck: [{ text: "Export project photos", carried: 3 }] };
    expect((await w.call("/n/plan/sync", { json: { snapshot } })).status).toBe(200);
    const overview = JSON.parse((await call("get_overview")).content[0].text);
    expect(overview).toMatchObject({ today: "2026-12-14", stats7: { score: 0.78 } });
    expect(overview.todayWindows).toHaveLength(1);
    expect(JSON.parse((await call("get_windows", { from: "2026-12-15", to: "2026-12-15" })).content[0].text).windows[0].title).toBe("Read");
    expect((await call("get_coaching_guide")).content[0].text).toContain("7 hours of sleep");
    const sent = await call("propose_windows", { note: "Deep work at 06:00 when you score best.", windows: [
      { date: "2026-12-15", start: "06:00", end: "07:30", title: "Deep work", category: "growth", criteria: [{ text: "Draft chapter", target: 1 }] },
      { date: "bad", start: "x", end: "y", title: "?", category: "growth" },
    ], plans: [{ text: "Book the physio", due: "2026-12-16", priority: "high" }] });
    expect(sent.content[0].text).toMatch(/Sent to NORTH: 1 window\(s\) for 2026-12-15 and 1 plan\(s\)\. Skipped: Window 2/);
    const pending = await (await w.call("/n/plan/proposals")).json();
    expect(pending.proposals).toHaveLength(1);
    expect(pending.proposals[0]).toMatchObject({ note: "Deep work at 06:00 when you score best.", windows: [{ title: "Deep work", criteria: [{ text: "Draft chapter", target: 1 }] }], plans: [{ text: "Book the physio", priority: "high" }] });
    await w.call("/n/plan/dismiss", { json: { id: pending.proposals[0].id } });
    expect((await (await w.call("/n/plan/proposals")).json()).proposals).toHaveLength(0);
    expect((await call("propose_windows", { note: "empty" })).isError).toBe(true);
  });
});

describe("Device sync through NORTH's server (slice 34)", () => {
  it("Changes on my phone reach my laptop and back", async () => {
    const { sealWorkspace, openWorkspace, mergeWorkspaces, syncHashes } = await import("@north/storage");
    const w = world();
    const key = w.env.NORTH_CONNECTOR_PASSWORD!;
    // Nothing synced yet.
    expect(await (await w.call("/n/sync/pull")).json()).toMatchObject({ rev: 0, blob: null });
    // The phone uploads its workspace, encrypted: the server never sees a plan name.
    const phone = { name: "Mine", planItems: [{ id: "p1", text: "Pay the synthetic deposit" }], goals: [], cloud: { key } };
    const sealed = await sealWorkspace(phone, key);
    expect(sealed).not.toContain("synthetic");
    expect(await (await w.call("/n/sync/push", { json: { ifRev: 0, blob: sealed, device: "iPhone" } })).json()).toEqual({ ok: true, rev: 1 });
    expect([...w.kv.values()].join(" ")).not.toContain("synthetic deposit");
    // The laptop pulls it, merges with what it has, and pushes the result on top of revision 1.
    const pulled = await (await w.call("/n/sync/pull")).json();
    expect(pulled).toMatchObject({ rev: 1, device: "iPhone" });
    expect(await (await w.call("/n/sync/pull?rev=1")).json()).toEqual({ rev: 1, unchanged: true });
    const remote = await openWorkspace(pulled.blob, key);
    expect(remote).not.toHaveProperty("cloud");
    const laptop = { name: "Mine", planItems: [{ id: "p2", text: "Laptop plan" }], goals: [] };
    const { merged } = mergeWorkspaces(laptop, remote, {});
    expect((merged.planItems as Array<{ id: string }>).map((i) => i.id).sort()).toEqual(["p1", "p2"]);
    expect((await w.call("/n/sync/push", { json: { ifRev: 1, blob: await sealWorkspace(merged, key) } })).status).toBe(200);
    // A device that missed revision 2 is told to merge first instead of overwriting it.
    const stale = await w.call("/n/sync/push", { json: { ifRev: 1, blob: sealed } });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: "conflict", rev: 2 });
    expect(syncHashes(await openWorkspace((await (await w.call("/n/sync/pull")).json()).blob, key))).toEqual(syncHashes(merged));
    // Wrong key, wrong format.
    await expect(openWorkspace(sealed, "another-key")).rejects.toThrow();
    expect((await w.call("/n/sync/push", { json: { ifRev: 2, blob: "plain text" } })).status).toBe(400);
    expect((await w.call("/n/sync/pull", { auth: "nope" })).status).toBe(401);
  });
});

describe("Adding a device with a one-time code (slice 35)", () => {
  it("A code from my phone signs my laptop in once", async () => {
    const w = world();
    expect((await w.call("/n/pair/start", { json: { id: "0123456789abcdef0123", sealed: "iv.ct" }, auth: "wrong" })).status).toBe(401);
    expect((await w.call("/n/pair/start", { json: { id: "0123456789abcdef0123", sealed: "iv.ct" } })).status).toBe(200);
    // Claiming needs no key (the new device has none) but works once.
    expect(await (await w.call("/n/pair/claim", { json: { id: "0123456789abcdef0123" }, auth: null })).json()).toEqual({ sealed: "iv.ct" });
    expect((await w.call("/n/pair/claim", { json: { id: "0123456789abcdef0123" }, auth: null })).status).toBe(404);
    // Guessing is cut off.
    for (let i = 0; i < 19; i++) await w.call("/n/pair/claim", { json: { id: `guess${i}` }, auth: null });
    expect((await w.call("/n/pair/claim", { json: { id: "x" }, auth: null })).status).toBe(429);
  });
});


describe("Wiping the server copy (slice 154)", () => {
  it("Scenario: Wipe this source only deletes the synced copy; Kill The Data deletes everything kept for me", async () => {
    const { sealWorkspace } = await import("@north/storage");
    const w = world();
    const key = w.env.NORTH_CONNECTOR_PASSWORD!;
    const sealed = await sealWorkspace({ name: "Mine", planItems: [{ id: "p1", text: "Synthetic" }] }, key);
    expect((await w.call("/n/sync/push", { json: { ifRev: 0, blob: sealed, device: "iPhone" } })).status).toBe(200);
    expect((await w.call("/n/push/nudges", { json: { nudges: [{ id: "n1", at: w.clock + 3_600_000, title: "Synthetic", body: "x" }] } })).status).toBe(200);
    expect((await w.call("/n/data/erase", { json: { scope: "nope" } })).status).toBe(400);
    expect((await w.call("/n/data/erase", { json: { scope: "sync" }, auth: "wrong" })).status).toBe(401);
    expect(await (await w.call("/n/data/erase", { json: { scope: "sync" } })).json()).toEqual({ ok: true, erased: "sync" });
    expect(await (await w.call("/n/sync/pull")).json()).toMatchObject({ rev: 0, blob: null });
    expect(w.kv.get("north:nudges")).toBeTruthy();
    expect(await (await w.call("/n/data/erase", { json: { scope: "all" } })).json()).toEqual({ ok: true, erased: "all" });
    expect(w.kv.has("north:nudges")).toBe(false);
    expect(w.cancelled.length).toBeGreaterThan(0);
    expect([...w.kv.keys()].filter((k) => /north:(sync|nudges|plan|proposals)/.test(k))).toEqual([]);
  });
});
