// Slice 84: NORTH emails your windows to the address you confirmed, through Resend (ADR-0019 amendment 45).
// Only a confirmed address is ever sent to; the restore file arrives already locked on the device.
// Slice 86 (amendment 47): scheduled emails. The device prepares each one (body and locked file) and
// replaces the set whenever plans change; QStash calls /n/email/fire at the time and the server sends it.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { verifyQstash } from "./stores.js";

export const EMAIL_DAY_MAX = 10, START_DAY_MAX = 5, CODE_TRIES = 5;
const CONFIRM_TTL = 86_400, MAX_FILE_B64 = 2_800_000, MAX_TEXT = 100_000;
const RESEND = "https://api.resend.com/emails";
const K = { addr: "north:email:addr", pending: "north:email:pending", sent: (d) => `north:email:sent:${d}`, starts: (d) => `north:email:starts:${d}`,
  jobs: "north:email:jobs", job: (k) => `north:email:job:${k}`, log: "north:email:log" };
/** QStash's free plan delays a message at most 7 days. */
export const SCHEDULE_AHEAD_MS = 7 * 86_400_000, MAX_SCHEDULED = 20;
const MAX_SCHEDULE_BODY = 4_000_000, MAX_SCHEDULED_FILE_B64 = 400_000, LOG_MAX = 40;

const hash = (s) => createHash("sha256").update(String(s)).digest("hex");
const token = () => randomBytes(24).toString("base64url");
export const emailConfigured = (env) => !!env.RESEND_API_KEY;
const fromOf = (env) => env.EMAIL_FROM || "NORTH <onboarding@resend.dev>";
export function validEmail(v) {
  const s = String(v ?? "").trim();
  return s.length <= 254 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i.test(s);
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const day = (ctx) => new Date(ctx.now()).toISOString().slice(0, 10);
async function count(ctx, key) { const n = Number(await ctx.r.cmd("INCR", key)); if (n === 1) await ctx.r.cmd("EXPIRE", key, 2 * 86_400); return n; }

/** A small page for the links in emails. Styles come from /email-page.css: the site's CSP allows no inline styles. */
function page(title, text, form = "") {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>`
    + `<link rel="stylesheet" href="/email-page.css"></head><body><main><h1>${esc(title)}</h1><p>${esc(text)}</p>${form}<p><a href="/#/workspace">Open NORTH</a></p></main></body></html>`,
  { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

/** Sends one email through Resend; a refusal comes back as a short reason the owner can act on. */
async function resend(ctx, msg) {
  const res = await ctx.fetchFn(RESEND, {
    method: "POST",
    headers: { Authorization: `Bearer ${ctx.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromOf(ctx.env), ...msg }),
  });
  const j = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, id: j.id ?? null };
  const why = String(j.message ?? j.error ?? "");
  console.error("north email", res.status, why.slice(0, 200));
  if (res.status === 401 || res.status === 400 && /api key/i.test(why)) return { ok: false, error: "The RESEND_API_KEY in Vercel was not accepted. Make a new key in Resend and save it in Vercel." };
  if (res.status === 403) return { ok: false, error: "Resend only sends to the address you signed up to Resend with until a domain is verified. Use that address, or verify a domain in Resend." };
  if (res.status === 429) return { ok: false, error: "The email service is busy. Try again in a minute." };
  return { ok: false, error: "The email service did not send it. Try again in a minute." };
}

/** Checks an email the app asks to send; returns a reason it cannot, or the clean email. */
function cleanMail({ subject, text, file } = {}, maxFile = MAX_FILE_B64) {
  if (typeof subject !== "string" || !subject.trim() || subject.length > 200 || typeof text !== "string" || text.length > MAX_TEXT) return "The email is empty or too long.";
  if (file !== undefined && file !== null && (typeof file?.name !== "string" || !/^(north-windows-[\d-]{10}\.north|north-data-\d{8}-\d{4}\.zip)$/.test(file.name) || typeof file.base64 !== "string" || file.base64.length > maxFile || !/^[A-Za-z0-9+/=]+$/.test(file.base64)))
    return "The restore file is not one NORTH made, or it is too large.";
  return { subject: subject.trim(), text, ...(file ? { file: { name: file.name, base64: file.base64 } } : {}) };
}

/** Sends one email to the confirmed address, within the daily limit, with the Stop link. */
async function deliver(ctx, addr, { subject, text, file }) {
  if (await count(ctx, K.sent(day(ctx))) > EMAIL_DAY_MAX) return { ok: false, status: 429, error: `NORTH sends at most ${EMAIL_DAY_MAX} emails a day. Try again tomorrow.` };
  const stop = `${ctx.origin}/n/email/stop?t=${addr.stop}`;
  return resend(ctx, {
    to: [addr.address], subject,
    text: `${text}\n\n—\nYou get this because you asked NORTH to email you. Stop these emails: ${stop}`,
    html: `<pre style="font-family:system-ui,sans-serif;white-space:pre-wrap;font-size:15px;line-height:1.5">${esc(text)}</pre><p style="color:#666;font-size:12px">You get this because you asked NORTH to email you. <a href="${esc(stop)}">Stop these emails</a></p>`,
    headers: { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    ...(file ? { attachments: [{ filename: file.name, content: file.base64 }] } : {}),
  });
}

/** QStash calls this at a scheduled email's time; only a signed call for the current time of that email sends. */
export async function emailFire(req, ctx, { json }) {
  const raw = await req.text();
  if (!ctx.q || !verifyQstash(ctx.env, raw, req.headers.get("upstash-signature"), Math.floor(ctx.now() / 1000))) return json({ error: "signature" }, 401);
  const { key, at } = raw ? JSON.parse(raw) : {};
  const index = (await ctx.r.get(K.jobs)) ?? {};
  // A cancelled or moved email is not sent.
  if (typeof key !== "string" || !index[key] || index[key].at !== at) return json({ ok: true, sent: 0 });
  delete index[key];
  await ctx.r.set(K.jobs, index);
  const mail = await ctx.r.get(K.job(key));
  await ctx.r.del(K.job(key));
  const addr = await ctx.r.get(K.addr);
  const sent = !mail ? { ok: false, error: "The prepared email was not found." }
    : !emailConfigured(ctx.env) ? { ok: false, error: "Email is not set up on NORTH's server." }
    : !addr?.address ? { ok: false, error: "No confirmed email address." }
    : await deliver(ctx, addr, mail);
  const log = [...((await ctx.r.get(K.log)) ?? []), { key, at, ok: !!sent.ok, ...(sent.ok ? {} : { error: sent.error }), sentAt: ctx.now() }].slice(-LOG_MAX);
  await ctx.r.set(K.log, log);
  return json({ ok: true, sent: sent.ok ? 1 : 0 });
}

/** The NORTH app's email routes (signed in with the NORTH key). */
export async function emailRoute(route, req, ctx, { json, body }) {
  if (route === "email/status") {
    const [addr, pending] = await Promise.all([ctx.r.get(K.addr), ctx.r.get(K.pending)]);
    return json({ configured: emailConfigured(ctx.env), address: addr?.address ?? null, pending: pending && pending.exp > ctx.now() ? pending.address : null, sentToday: Number((await ctx.r.cmd("GET", K.sent(day(ctx)))) ?? 0), dayMax: EMAIL_DAY_MAX,
      canSchedule: !!ctx.q, scheduled: Object.entries((await ctx.r.get(K.jobs)) ?? {}).map(([key, v]) => ({ key, at: v.at })), log: (await ctx.r.get(K.log)) ?? [] });
  }
  if (route === "email/remove") { await ctx.r.del(K.addr); await ctx.r.del(K.pending); return json({ ok: true }); }
  if (!emailConfigured(ctx.env)) return json({ error: "Email is not set up on NORTH's server yet: add RESEND_API_KEY in Vercel." }, 503);
  if (route === "email/start") {
    const { address } = await body(req);
    if (!validEmail(address)) return json({ error: "That does not look like an email address." }, 400);
    if (await count(ctx, K.starts(day(ctx))) > START_DAY_MAX) return json({ error: "Too many confirmation emails today. Try again tomorrow." }, 429);
    // Slice 87: a 6-digit code as well as the link. Gmail turns links off in Spam and in messages it distrusts,
    // and then the button does nothing; the code is typed into NORTH instead (email/verify).
    const t = token(), to = String(address).trim(), code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await ctx.r.set(K.pending, { address: to, tokenHash: hash(t), codeHash: hash(`code:${code}`), tries: 0, exp: ctx.now() + CONFIRM_TTL * 1000 }, CONFIRM_TTL);
    const link = `${ctx.origin}/n/email/confirm?t=${t}`;
    const sent = await resend(ctx, {
      to: [to], subject: "Confirm your email for NORTH",
      text: `Tap this link to let NORTH email your windows to this address:\n${link}\n\nOr type this code in NORTH (Workspace → Email): ${code}\n\nIt works for 24 hours. If you did not ask for this, ignore this email.`,
      html: `<p>Tap the button to let NORTH email your windows to this address.</p><p><a href="${esc(link)}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#45bfff;color:#0f1720;text-decoration:none;font-weight:700">Confirm my email</a></p><p>Button does nothing? Type this code in NORTH (Workspace → Email):</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p style="color:#666">It works for 24 hours. If you did not ask for this, ignore this email.</p>`,
    });
    if (!sent.ok) { await ctx.r.del(K.pending); return json({ error: sent.error }, 502); }
    return json({ ok: true, pending: to });
  }
  if (route === "email/verify") {
    const code = String((await body(req))?.code ?? "").replace(/\D/g, "");
    const pending = await ctx.r.get(K.pending);
    if (!pending || pending.exp < ctx.now() || !pending.codeHash) return json({ error: "That code has expired. Send a new link." }, 410);
    if (code.length === 6 && hash(`code:${code}`) === pending.codeHash) return json({ ok: true, address: await confirmAddress(ctx, pending) });
    const tries = (pending.tries ?? 0) + 1;
    if (tries >= CODE_TRIES) { await ctx.r.del(K.pending); return json({ error: "Too many wrong codes. Send a new link." }, 429); }
    await ctx.r.set(K.pending, { ...pending, tries }, Math.max(1, Math.ceil((pending.exp - ctx.now()) / 1000)));
    return json({ error: `That code is not right. ${CODE_TRIES - tries} ${CODE_TRIES - tries === 1 ? "try" : "tries"} left.` }, 400);
  }
  if (route === "email/send") {
    const addr = await ctx.r.get(K.addr);
    if (!addr?.address) return json({ error: "Confirm your email address first (Workspace → Email)." }, 409);
    const mail = cleanMail(await body(req, 3_000_000));
    if (typeof mail === "string") return json({ error: mail }, 400);
    const sent = await deliver(ctx, addr, mail);
    if (!sent.ok) return json({ error: sent.error }, sent.status ?? 502);
    return json({ ok: true, to: addr.address, id: sent.id });
  }
  if (route === "email/schedule") {
    if (!ctx.q) return json({ error: "Scheduled emails need QStash, which is not connected to this project." }, 503);
    const { items } = await body(req, MAX_SCHEDULE_BODY);
    if (!Array.isArray(items) || items.length > MAX_SCHEDULED) return json({ error: `NORTH schedules at most ${MAX_SCHEDULED} emails at a time.` }, 400);
    const t = ctx.now(), want = new Map();
    for (const it of items) {
      const at = Number(it?.at);
      if (typeof it?.key !== "string" || !/^[\w:.\-]{1,80}$/.test(it.key) || !Number.isFinite(at) || at < t - 5 * 60_000 || at > t + SCHEDULE_AHEAD_MS) return json({ error: "A scheduled email has a time NORTH cannot use." }, 400);
      const mail = cleanMail(it, MAX_SCHEDULED_FILE_B64);
      if (typeof mail === "string") return json({ error: mail }, 400);
      want.set(it.key, { at, mail });
    }
    const index = (await ctx.r.get(K.jobs)) ?? {};
    let published = 0, cancelled = 0;
    for (const [key, v] of Object.entries(index)) {
      if (want.get(key)?.at === v.at) continue;
      await ctx.q.cancel(v.msg).catch(() => {}); cancelled++;
      if (!want.has(key)) await ctx.r.del(K.job(key));
      delete index[key];
    }
    const dest = `${ctx.origin}/n/email/fire`;
    for (const [key, { at, mail }] of want) {
      // The newest copy always replaces the stored one, so the email holds the latest plans.
      await ctx.r.set(K.job(key), mail, Math.ceil((at - t) / 1000) + 2 * 86_400);
      if (index[key]) continue;
      index[key] = { at, msg: await ctx.q.publish(dest, { key, at }, Math.floor(at / 1000)) };
      published++;
    }
    await ctx.r.set(K.jobs, index);
    return json({ ok: true, scheduled: want.size, published, cancelled });
  }
  return null;
}

/** Confirms the waiting address, from the link or the code. */
async function confirmAddress(ctx, pending) {
  await ctx.r.set(K.addr, { address: pending.address, confirmedAt: new Date(ctx.now()).toISOString(), stop: token() });
  await ctx.r.del(K.pending);
  return pending.address;
}

/** Links in emails, opened without the NORTH key: confirm an address, or stop the emails. */
export async function emailLink(route, req, ctx) {
  const t = ctx.url.searchParams.get("t") ?? "";
  if (route === "email/confirm") {
    const pending = await ctx.r.get(K.pending);
    if (!t || !pending || pending.exp < ctx.now() || pending.tokenHash !== hash(t)) return page("That link has expired", "Ask NORTH for a new confirmation link in Workspace → Email.");
    await confirmAddress(ctx, pending);
    return page("Email confirmed", `NORTH will email your windows to ${pending.address}. Go back to NORTH to send them.`);
  }
  if (route === "email/stop") {
    // A GET only asks: mail scanners open links, so the emails stop on the button (or the one-click POST).
    if (req.method !== "POST") return page("Stop emails from NORTH?", "NORTH will stop emailing your windows to this address.", `<form method="post" action="/n/email/stop?t=${esc(t)}"><button type="submit">Stop the emails</button></form>`);
    const addr = await ctx.r.get(K.addr);
    if (addr?.stop && t === addr.stop) await ctx.r.del(K.addr);
    return page("Emails from NORTH are off", "NORTH will not email you again. You can turn emails back on in Workspace → Email.");
  }
  return null;
}
