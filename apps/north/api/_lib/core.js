// NORTH's server on Vercel (ADR-0020): push notifications while NORTH is closed, plan data for Claude,
// and the NORTH connector (MCP over HTTP with OAuth sign-in). Finances never reach this server.
import { createHash, randomBytes } from "node:crypto";
import { sendPush, validSubscription } from "./push.js";
import { qstash, qstashConfigured, redis, redisConfigured, sameSecret, verifyQstash } from "./stores.js";
import { GUIDE } from "./guide.js";
import { emailFire, emailLink, emailRoute } from "./email.js";

const DAY = 86_400_000;
/** QStash's free plan delays a message at most 7 days; nudges further out wait for a later reconcile. */
export const HORIZON_MS = 6 * DAY;
const TICK_CRON = "0 */6 * * *";
const MAX_NUDGES = 600, MAX_PUBLISH = 150, MAX_SUBS = 10, MAX_PROPOSALS = 10;
const ACCESS_TTL = 30 * 86_400, REFRESH_TTL = 365 * 86_400;
const K = {
  subs: "north:subs", nudges: "north:nudges", sched: "north:sched", tick: "north:tick", plan: "north:plan", proposals: "north:proposals",
  client: (id) => `north:oauth:client:${id}`, code: (c) => `north:oauth:code:${hash(c)}`, at: (t) => `north:oauth:at:${hash(t)}`,
  rt: (t) => `north:oauth:rt:${hash(t)}`, fail: "north:oauth:fail",
  syncRev: "north:sync:rev", syncBlob: "north:sync:blob",
  pair: (id) => `north:pair:${hash(id)}`, pairFail: "north:pair:fail",
};
/** Compare-and-set for device sync: write only if the caller saw the latest revision. */
const SYNC_CAS = `-- north-sync-cas
local cur = tonumber(redis.call('GET', KEYS[1]) or '0')
if cur ~= tonumber(ARGV[1]) then return -1 end
redis.call('SET', KEYS[2], ARGV[2])
return redis.call('INCR', KEYS[1])`;
const MAX_SYNC = 4_000_000;

const hash = (s) => createHash("sha256").update(String(s)).digest("hex");
const token = (n = 32) => randomBytes(n).toString("base64url");
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const str = (v, max) => String(v ?? "").slice(0, max);

export function originOf(env, url) {
  if (env.NORTH_ORIGIN) return env.NORTH_ORIGIN.replace(/\/$/, "");
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return url.origin;
}

export function status(env) {
  return {
    redis: redisConfigured(env),
    qstash: qstashConfigured(env),
    keys: !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.NORTH_CONNECTOR_PASSWORD),
    vapidPublicKey: env.VAPID_PUBLIC_KEY || null,
  };
}

/** One entry point for every NORTH server route (Vercel rewrites /n/*, /mcp, /oauth/* and /.well-known/* here). */
export async function handle(req, deps = {}) {
  const env = deps.env ?? process.env;
  const fetchFn = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const url = new URL(req.url);
  const route = (url.searchParams.get("route") ?? url.pathname.replace(/^\/(n\/)?/, "")).replace(/^\/+|\/+$/g, "");
  const origin = originOf(env, url);
  const ctx = { env, fetchFn, now, origin, url, r: redisConfigured(env) ? redis(env, fetchFn) : null, q: qstashConfigured(env) ? qstash(env, fetchFn) : null };
  try {
    if (route === "status") return json(status(env));
    if (route.startsWith(".well-known/oauth-protected-resource")) return json({ resource: `${origin}/mcp`, authorization_servers: [origin], bearer_methods_supported: ["header"], resource_name: "NORTH" });
    if (route.startsWith(".well-known/oauth-authorization-server")) return json(authServerMeta(origin));
    if (!ctx.r) return json({ error: "Upstash Redis is not connected to this project." }, 503);
    if (route === "mcp") return await mcp(req, ctx);
    if (route === "oauth/register") return await register(req, ctx);
    if (route === "oauth/authorize") return await authorize(req, ctx);
    if (route === "oauth/token") return await tokenEndpoint(req, ctx);
    if (route === "push/fire") return await fire(req, ctx);
    if (route === "pair/claim") return await pairClaim(req, ctx);
    if (route === "email/confirm" || route === "email/stop") return await emailLink(route, req, ctx);
    if (route === "email/fire") return await emailFire(req, ctx, { json });
    // Everything else is the NORTH app on the owner's devices, signed in with the NORTH key.
    if (!env.NORTH_CONNECTOR_PASSWORD) return json({ error: "The NORTH keys are not in Vercel yet." }, 503);
    if (!sameSecret(bearer(req), env.NORTH_CONNECTOR_PASSWORD)) return json({ error: "The NORTH key on this device does not match Vercel." }, 401);
    if (req.method !== "POST" && route !== "plan/proposals" && route !== "sync/pull") return json({ error: "method" }, 405);
    switch (route) {
      case "check": return json({ ok: true, ...status(env) });
      case "push/subscribe": return await subscribe(req, ctx);
      case "push/unsubscribe": return await unsubscribe(req, ctx);
      case "push/nudges": return await saveNudges(req, ctx);
      case "push/test": return await testPush(ctx);
      case "plan/sync": return await syncPlan(req, ctx);
      case "plan/proposals": return json({ proposals: (await ctx.r.get(K.proposals)) ?? [] });
      case "plan/dismiss": return await dismiss(req, ctx);
      case "sync/pull": return await syncPull(ctx);
      case "sync/push": return await syncPush(req, ctx);
      case "data/erase": return await dataErase(req, ctx);
      case "pair/start": return await pairStart(req, ctx);
      case "email/status": case "email/start": case "email/verify": case "email/send": case "email/schedule": case "email/remove": return await emailRoute(route, req, ctx, { json, body });
      default: return json({ error: "not found" }, 404);
    }
  } catch (e) {
    console.error("north server", route, e instanceof Error ? e.message : e);
    return json({ error: "The NORTH server hit a problem. Try again in a minute." }, 500);
  }
}

const bearer = (req) => (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
const body = async (req, max = 300_000) => {
  const raw = await req.text();
  if (raw.length > max) throw Object.assign(new Error("too large"), { status: 413 });
  return raw ? JSON.parse(raw) : {};
};

// ------------------------------------------------------------------ push
async function subscribe(req, ctx) {
  const { subscription } = await body(req);
  if (!validSubscription(subscription)) return json({ error: "That is not a push subscription NORTH can use." }, 400);
  const subs = await ctx.r.hgetall(K.subs);
  const id = hash(subscription.endpoint);
  if (!subs[id] && Object.keys(subs).length >= MAX_SUBS) return json({ error: "Too many devices; turn notifications off on one first." }, 409);
  await ctx.r.hset(K.subs, id, JSON.stringify({ endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } }));
  return json({ ok: true, devices: Object.keys({ ...subs, [id]: 1 }).length });
}

async function unsubscribe(req, ctx) {
  const { endpoint } = await body(req);
  if (typeof endpoint === "string") await ctx.r.hdel(K.subs, hash(endpoint));
  return json({ ok: true });
}

function cleanNudge(n) {
  if (!n || typeof n !== "object") return null;
  const at = Number(n.at);
  if (!Number.isFinite(at) || typeof n.id !== "string" || !/^[\w:.\-]{1,160}$/.test(n.id)) return null;
  const route = typeof n.route === "string" && /^#\/[a-z]+(\?open=(window|plan):[\w-]{1,64})?$/.test(n.route) ? n.route : "#/today";
  return { id: n.id, at, title: str(n.title, 140), body: str(n.body, 400), route };
}

async function saveNudges(req, ctx) {
  const { nudges } = await body(req);
  if (!Array.isArray(nudges)) return json({ error: "nudges must be a list" }, 400);
  const list = nudges.slice(0, MAX_NUDGES).map(cleanNudge).filter(Boolean);
  await ctx.r.set(K.nudges, list);
  if (!ctx.q) return json({ ok: true, saved: list.length, scheduled: 0, warning: "QStash is not connected, so nothing is scheduled." });
  return json({ ok: true, saved: list.length, ...(await reconcile(ctx)) });
}

/** Makes QStash hold exactly one delivery for every saved nudge due within the horizon. */
export async function reconcile(ctx) {
  const t = ctx.now();
  const nudges = (await ctx.r.get(K.nudges)) ?? [];
  const sched = await ctx.r.hgetall(K.sched);
  const want = new Map(nudges.filter((n) => n.at > t - 60_000 && n.at <= t + HORIZON_MS).map((n) => [n.id, n]));
  let cancelled = 0, published = 0;
  for (const [id, msg] of Object.entries(sched)) {
    if (want.has(id)) continue;
    if (msg !== "fired") { await ctx.q.cancel(msg).catch(() => {}); cancelled++; }
    await ctx.r.hdel(K.sched, id);
  }
  const dest = `${ctx.origin}/n/push/fire`;
  for (const [id, n] of want) {
    if (sched[id] || published >= MAX_PUBLISH) continue;
    const msg = await ctx.q.publish(dest, { id }, Math.floor(n.at / 1000));
    await ctx.r.hset(K.sched, id, msg);
    published++;
  }
  if (!(await ctx.r.cmd("GET", K.tick))) {
    await ctx.q.schedule(dest, TICK_CRON, "north-tick", { tick: true });
    await ctx.r.cmd("SET", K.tick, "1");
  }
  return { scheduled: want.size, published, cancelled };
}

async function fire(req, ctx) {
  const raw = await req.text();
  if (!ctx.q || !verifyQstash(ctx.env, raw, req.headers.get("upstash-signature"), Math.floor(ctx.now() / 1000))) return json({ error: "signature" }, 401);
  const msg = raw ? JSON.parse(raw) : {};
  if (msg.tick) return json({ ok: true, ...(await reconcile(ctx)) });
  const nudges = (await ctx.r.get(K.nudges)) ?? [];
  const n = nudges.find((x) => x.id === msg.id);
  // A changed or removed reminder, or one far past its time, is not sent.
  if (!n || ctx.now() - n.at > 30 * 60_000) return json({ ok: true, sent: 0 });
  await ctx.r.hset(K.sched, n.id, "fired");
  return json({ ok: true, ...(await pushAll(ctx, { title: n.title, body: n.body, tag: n.id, route: n.route })) });
}

async function pushAll(ctx, message) {
  if (!ctx.env.VAPID_PUBLIC_KEY || !ctx.env.VAPID_PRIVATE_KEY) return { sent: 0, failed: 0, error: "VAPID keys missing" };
  const subs = await ctx.r.hgetall(K.subs);
  let sent = 0, failed = 0;
  const env = { ...ctx.env, subject: ctx.origin };
  for (const [id, raw] of Object.entries(subs)) {
    try {
      const s = await sendPush(ctx.fetchFn, JSON.parse(raw), message, env, Math.floor(ctx.now() / 1000));
      if (s === 404 || s === 410) { await ctx.r.hdel(K.subs, id); failed++; } else if (s >= 200 && s < 300) sent++; else failed++;
    } catch { failed++; }
  }
  return { sent, failed, devices: Object.keys(subs).length };
}

async function testPush(ctx) {
  return json({ ok: true, ...(await pushAll(ctx, { title: "⏱ NORTH test · from the server", body: "This came from NORTH's server, so it also arrives with NORTH closed.\nYou are set: window alerts will look like this.", tag: "north-server-test", route: "#/plan" })) });
}

// ------------------------------------------------------------------ plan data for Claude
async function syncPlan(req, ctx) {
  const { snapshot } = await body(req, 400_000);
  if (!snapshot || typeof snapshot !== "object" || snapshot.version !== 1) return json({ error: "snapshot" }, 400);
  await ctx.r.set(K.plan, { ...snapshot, receivedAt: new Date(ctx.now()).toISOString() });
  return json({ ok: true });
}

async function dismiss(req, ctx) {
  const { id } = await body(req);
  const list = (await ctx.r.get(K.proposals)) ?? [];
  await ctx.r.set(K.proposals, list.filter((p) => p.id !== id));
  return json({ ok: true });
}

const KINDS = ["growth", "self", "training", "work", "chores", "meals", "sleep", "other"];
export function cleanProposal(args, nowMs) {
  const errors = [];
  const windows = (Array.isArray(args?.windows) ? args.windows : []).slice(0, 200).flatMap((w, n) => {
    const date = str(w?.date, 10), start = str(w?.start, 5), end = str(w?.end, 5);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) { errors.push(`Window ${n + 1} needs date YYYY-MM-DD and start/end HH:MM.`); return []; }
    const criteria = (Array.isArray(w.criteria) ? w.criteria : []).slice(0, 10).map((c) => ({ text: str(c?.text, 120).trim(), ...(Number.isInteger(c?.target) && c.target > 0 ? { target: c.target } : {}) })).filter((c) => c.text);
    return [{ date, start, end, title: str(w.title, 80).trim() || "Growth", category: KINDS.includes(w.category) ? w.category : "other", must: w.must === true, criteria }];
  });
  const plans = (Array.isArray(args?.plans) ? args.plans : []).slice(0, 50).map((p) => ({
    text: str(p?.text, 200).trim(), ...(/^\d{4}-\d{2}-\d{2}$/.test(String(p?.due ?? "")) ? { due: p.due } : {}),
    ...(["high", "medium", "low"].includes(p?.priority) ? { priority: p.priority } : {}),
  })).filter((p) => p.text);
  if (!windows.length && !plans.length) errors.push("The proposal has no windows or plans.");
  return { proposal: { id: token(9), at: new Date(nowMs).toISOString(), note: str(args?.note, 1500), windows, plans }, errors };
}

// ------------------------------------------------------------------ device sync (ciphertext only)
async function syncPull(ctx) {
  const rev = Number((await ctx.r.cmd("GET", K.syncRev)) ?? 0);
  const seen = ctx.url.searchParams.get("rev");
  if (seen !== null && Number(seen) === rev) return json({ rev, unchanged: true });
  const stored = rev ? await ctx.r.get(K.syncBlob) : null;
  return json({ rev, blob: stored?.blob ?? null, at: stored?.at ?? null, device: stored?.device ?? null });
}

async function syncPush(req, ctx) {
  const b = await body(req, MAX_SYNC + 10_000);
  if (typeof b.blob !== "string" || !b.blob.startsWith("v1.") || b.blob.length > MAX_SYNC) return json({ error: "The sync copy is not in NORTH's format or is too large." }, 400);
  const value = JSON.stringify({ blob: b.blob, at: new Date(ctx.now()).toISOString(), device: str(b.device, 60) });
  const rev = Number(await ctx.r.cmd("EVAL", SYNC_CAS, 2, K.syncRev, K.syncBlob, Number(b.ifRev) || 0, value));
  if (rev < 0) return json({ error: "conflict", ...(await (await syncPull(ctx)).json()) }, 409);
  return json({ ok: true, rev });
}

// ------------------------------------------------------------------ wiping (slice 154, FEAT-DS-001 PBI-3)
// "sync" deletes only the encrypted synced copy (Wipe this source only); "all" also deletes the phone alerts,
// reminders and assistant plans kept for this owner, and cancels reminders already handed to QStash.
async function dataErase(req, ctx) {
  const { scope } = await body(req, 2_000);
  if (scope !== "sync" && scope !== "all") return json({ error: "Say what to erase: sync or all." }, 400);
  const keys = [K.syncBlob, K.syncRev];
  if (scope === "all") {
    await ctx.r.set(K.nudges, []);
    if (ctx.q) await reconcile(ctx).catch(() => null);
    keys.push(K.nudges, K.sched, K.subs, K.plan, K.proposals);
  }
  for (const k of keys) await ctx.r.del(k);
  return json({ ok: true, erased: scope });
}

// ------------------------------------------------------------------ adding a device with a one-time code
// The phone encrypts the NORTH key with the code (on the device) and leaves it here for 10 minutes;
// the new device fetches it once by the code's id and decrypts it. The server never sees the code.
async function pairStart(req, ctx) {
  const b = await body(req, 10_000);
  if (typeof b.id !== "string" || b.id.length < 16 || typeof b.sealed !== "string" || b.sealed.length > 2000) return json({ error: "pairing" }, 400);
  await ctx.r.set(K.pair(b.id), { sealed: b.sealed }, 600);
  return json({ ok: true, expiresIn: 600 });
}
async function pairClaim(req, ctx) {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const fails = Number((await ctx.r.cmd("GET", K.pairFail)) ?? 0);
  if (fails >= 20) return json({ error: "Too many tries. Wait 10 minutes and make a new code on your phone." }, 429);
  const { id } = await body(req, 2_000);
  const got = typeof id === "string" ? await ctx.r.take(K.pair(id)) : null;
  if (!got) { await ctx.r.cmd("INCR", K.pairFail); await ctx.r.cmd("EXPIRE", K.pairFail, 600); return json({ error: "That code is wrong, used or expired. Make a new one on your phone." }, 404); }
  return json({ sealed: got.sealed });
}

// ------------------------------------------------------------------ OAuth for the Claude connector
function authServerMeta(origin) {
  return {
    issuer: origin, authorization_endpoint: `${origin}/oauth/authorize`, token_endpoint: `${origin}/oauth/token`, registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"], scopes_supported: ["north"],
  };
}

export function allowedRedirect(uri) {
  let u;
  try { u = new URL(uri); } catch { return false; }
  if (u.protocol === "https:") return /(^|\.)claude\.(ai|com)$/.test(u.hostname);
  return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
}

async function register(req, ctx) {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const b = await body(req, 20_000);
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String).slice(0, 5) : [];
  if (!uris.length || !uris.every(allowedRedirect)) return json({ error: "invalid_redirect_uri", error_description: "Only Claude's sign-in addresses can use NORTH." }, 400);
  const id = token(16);
  await ctx.r.set(K.client(id), { redirect_uris: uris, name: str(b.client_name, 80) }, REFRESH_TTL);
  return json({ client_id: id, client_id_issued_at: Math.floor(ctx.now() / 1000), redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", client_name: b.client_name }, 201);
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function page(title, inner, redirectOrigin, status = 200) {
  const csp = `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${redirectOrigin ? " " + redirectOrigin : ""}; frame-ancestors 'none'; base-uri 'none'`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;background:#0b0f14;color:#e8edf2;margin:0;padding:24px 16px}main{max-width:420px;margin:8vh auto}
h1{font-size:22px;margin:0 0 4px}.mark{color:#7cc4ff;font-weight:700;letter-spacing:.12em}p{color:#a9b4bf}label{display:block;margin:18px 0 6px}
input{width:100%;box-sizing:border-box;font:inherit;padding:12px;border-radius:10px;border:1px solid #2a3440;background:#121820;color:#e8edf2}
button{width:100%;margin-top:16px;padding:13px;border:0;border-radius:10px;background:#7cc4ff;color:#06121f;font:600 16px system-ui}.err{color:#ff9b8f}</style></head>
<body><main><div class="mark">NORTH</div>${inner}</main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": csp, "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" } });
}

async function authorize(req, ctx) {
  const p = req.method === "POST" ? new URLSearchParams(await req.text()) : ctx.url.searchParams;
  const clientId = p.get("client_id") ?? "", redirectUri = p.get("redirect_uri") ?? "", challenge = p.get("code_challenge") ?? "", state = p.get("state") ?? "";
  const client = clientId ? await ctx.r.get(K.client(clientId)) : null;
  if (!client || !client.redirect_uris.includes(redirectUri)) return page("NORTH", "<h1>This sign-in link is not valid</h1><p>Start again from Claude: Settings → Connectors → NORTH → Connect.</p>", null, 400);
  if (p.get("response_type") !== "code" || !challenge || (p.get("code_challenge_method") ?? "S256") !== "S256") return page("NORTH", "<h1>Claude sent an unsupported sign-in</h1>", null, 400);
  const redirectOrigin = new URL(redirectUri).origin;
  const hidden = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "scope", "resource"]
    .map((k) => `<input type="hidden" name="${k}" value="${esc(p.get(k) ?? (k === "code_challenge_method" ? "S256" : ""))}">`).join("");
  const form = (err) => `<h1>Connect Claude to NORTH</h1><p>Claude will be able to read your must-haves, windows, scores and open plans, and send you plans to approve in NORTH. Never your finances.</p>
<form method="post" action="/oauth/authorize">${hidden}<label for="pw">NORTH connector password</label><input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
${err ? `<p class="err" role="alert">${esc(err)}</p>` : ""}<button type="submit">Allow Claude</button></form><p style="font-size:13px">The password is in NORTH → Workspace → Notifications &amp; Claude.</p>`;
  if (req.method !== "POST") return page("Connect Claude to NORTH", form(null), redirectOrigin);
  const fails = Number((await ctx.r.cmd("GET", K.fail)) ?? 0);
  if (fails >= 8) return page("NORTH", "<h1>Too many tries</h1><p>Wait 15 minutes, then try again.</p>", null, 429);
  if (!ctx.env.NORTH_CONNECTOR_PASSWORD || !sameSecret(p.get("password"), ctx.env.NORTH_CONNECTOR_PASSWORD)) {
    await ctx.r.cmd("INCR", K.fail); await ctx.r.cmd("EXPIRE", K.fail, 900);
    return page("Connect Claude to NORTH", form("That password does not match. Copy it again from NORTH."), redirectOrigin, 401);
  }
  const code = token();
  await ctx.r.set(K.code(code), { clientId, redirectUri, challenge }, 300);
  const back = new URL(redirectUri);
  back.searchParams.set("code", code);
  if (state) back.searchParams.set("state", state);
  return new Response(null, { status: 302, headers: { Location: back.href, "Cache-Control": "no-store" } });
}

async function tokenEndpoint(req, ctx) {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const raw = await req.text();
  const p = (req.headers.get("content-type") ?? "").includes("json") ? new URLSearchParams(Object.entries(JSON.parse(raw || "{}")).map(([k, v]) => [k, String(v)])) : new URLSearchParams(raw);
  const bad = (d) => json({ error: "invalid_grant", error_description: d }, 400);
  const grant = p.get("grant_type");
  let clientId;
  if (grant === "authorization_code") {
    const c = await ctx.r.take(K.code(p.get("code") ?? ""));
    if (!c) return bad("code expired or used");
    if (c.clientId !== p.get("client_id") || c.redirectUri !== p.get("redirect_uri")) return bad("client or redirect mismatch");
    const verifier = p.get("code_verifier") ?? "";
    if (createHash("sha256").update(verifier).digest("base64url") !== c.challenge) return bad("PKCE check failed");
    clientId = c.clientId;
  } else if (grant === "refresh_token") {
    const t = await ctx.r.take(K.rt(p.get("refresh_token") ?? ""));
    if (!t || (p.get("client_id") && p.get("client_id") !== t.clientId)) return bad("refresh token not valid");
    clientId = t.clientId;
  } else return json({ error: "unsupported_grant_type" }, 400);
  const access = token(), refresh = token();
  await ctx.r.set(K.at(access), { clientId }, ACCESS_TTL);
  await ctx.r.set(K.rt(refresh), { clientId }, REFRESH_TTL);
  return json({ access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: refresh, scope: "north" });
}

// ------------------------------------------------------------------ MCP (Streamable HTTP, stateless JSON responses)
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const W_SCHEMA = {
  type: "object", required: ["date", "start", "end", "title", "category"],
  properties: {
    date: { type: "string", description: "YYYY-MM-DD" }, start: { type: "string", description: "HH:MM, 24 h local" }, end: { type: "string", description: "HH:MM; earlier than start means it ends the next day" },
    title: { type: "string" }, category: { type: "string", enum: KINDS }, must: { type: "boolean", description: "true for must-haves (sleep, work, workout, chores, meals)" },
    criteria: { type: "array", items: { type: "object", required: ["text"], properties: { text: { type: "string" }, target: { type: "integer", description: "a count to reach, e.g. 3" } } } },
  },
};
export const TOOLS = [
  { name: "get_overview", description: "The owner's NORTH planning picture: style, must-haves, today's windows, last 7 days' score vs 85%, best hours, carry rate, stuck and open plans. Call this first.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "get_windows", description: "Windows (with criteria, plans and close-out scores) between two dates, from 14 days back to 14 days ahead.", inputSchema: { type: "object", properties: { from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD" } } }, annotations: { readOnlyHint: true } },
  { name: "get_open_plans", description: "Plans not done yet, with their day, priority and how many times they were carried.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "get_coaching_guide", description: "How NORTH windows work and the rules for planning them (sleep floor, styles after Ronaldo's sleep coach, Musk, Newport, The 12 Week Year).", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "propose_windows", description: "Send a plan to NORTH for the owner to approve: windows for one or more days (they replace only open windows on those days) and optional new plans. Nothing changes until the owner taps Approve in NORTH.",
    inputSchema: { type: "object", required: ["note"], properties: { note: { type: "string", description: "One or two sentences the owner sees with the proposal" }, windows: { type: "array", items: W_SCHEMA }, plans: { type: "array", items: { type: "object", required: ["text"], properties: { text: { type: "string" }, due: { type: "string", description: "YYYY-MM-DD" }, priority: { type: "string", enum: ["high", "medium", "low"] } } } } } } },
  { name: "list_proposals", description: "Proposals still waiting for the owner's approval in NORTH.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
];

async function mcp(req, ctx) {
  if (req.method === "GET") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (req.method === "DELETE") return new Response(null, { status: 204 });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const t = bearer(req);
  if (!t || !(await ctx.r.get(K.at(t)))) {
    return json({ error: "unauthorized" }, 401, { "WWW-Authenticate": `Bearer resource_metadata="${ctx.origin}/.well-known/oauth-protected-resource/mcp"` });
  }
  const msg = await body(req, 200_000);
  const one = async (m) => {
    if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return { jsonrpc: "2.0", id: m?.id ?? null, error: { code: -32600, message: "Invalid request" } };
    if (m.id === undefined || m.id === null) return null; // notifications get no reply
    try { return { jsonrpc: "2.0", id: m.id, result: await rpc(m.method, m.params ?? {}, ctx) }; }
    catch (e) { return { jsonrpc: "2.0", id: m.id, error: { code: e.code ?? -32603, message: e.message ?? "error" } }; }
  };
  const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter(Boolean) : await one(msg);
  if (!out || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202 });
  return json(out);
}

async function rpc(method, params, ctx) {
  if (method === "initialize") {
    return { protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[1], capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "NORTH", version: "1.0.0" }, instructions: "NORTH is the owner's private time planner. Call get_overview first, follow get_coaching_guide, and send plans with propose_windows; the owner approves them in NORTH." };
  }
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: TOOLS };
  if (method === "tools/call") return await callTool(String(params.name ?? ""), params.arguments ?? {}, ctx);
  throw Object.assign(new Error(`Unknown method ${method}`), { code: -32601 });
}

const text = (data, isError = false) => ({ content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 1) }], ...(isError ? { isError: true } : {}) });
async function callTool(name, args, ctx) {
  if (name === "get_coaching_guide") return text(GUIDE);
  const snap = await ctx.r.get(K.plan);
  const need = () => text("NORTH has not shared any plans yet. Ask the owner to open NORTH on their phone (Workspace → Notifications & Claude → Share plans with Claude) and try again.", true);
  switch (name) {
    case "get_overview": {
      if (!snap) return need();
      const { windows = [], ...rest } = snap;
      return text({ ...rest, todayWindows: windows.filter((w) => w.date === snap.today) });
    }
    case "get_windows": {
      if (!snap) return need();
      const from = /^\d{4}-\d{2}-\d{2}$/.test(args.from ?? "") ? args.from : snap.today, to = /^\d{4}-\d{2}-\d{2}$/.test(args.to ?? "") ? args.to : from;
      return text({ today: snap.today, from, to, windows: (snap.windows ?? []).filter((w) => w.date >= from && w.date <= to) });
    }
    case "get_open_plans": return snap ? text({ today: snap.today, openPlans: snap.openPlans ?? [], stuck: snap.stuck ?? [] }) : need();
    case "list_proposals": return text({ proposals: (await ctx.r.get(K.proposals)) ?? [] });
    case "propose_windows": {
      const { proposal, errors } = cleanProposal(args, ctx.now());
      if (!proposal.windows.length && !proposal.plans.length) return text(`Nothing was sent. ${errors.join(" ")}`, true);
      const list = (await ctx.r.get(K.proposals)) ?? [];
      await ctx.r.set(K.proposals, [...list, proposal].slice(-MAX_PROPOSALS));
      const days = [...new Set(proposal.windows.map((w) => w.date))].sort();
      return text(`Sent to NORTH: ${proposal.windows.length} window(s)${days.length ? ` for ${days.join(", ")}` : ""}${proposal.plans.length ? ` and ${proposal.plans.length} plan(s)` : ""}.${errors.length ? ` Skipped: ${errors.join(" ")}` : ""} Tell the owner: open NORTH → Plan → Windows and tap Approve.`);
    }
    default: throw Object.assign(new Error(`Unknown tool ${name}`), { code: -32602 });
  }
}
