// Upstash Redis (REST) and QStash clients, using fetch only. Configured by the Vercel integration.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { b64u, unb64u } from "./push.js";

export function redisConfigured(env) {
  return !!((env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL) && (env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN));
}
export function qstashConfigured(env) {
  return !!(env.QSTASH_TOKEN && (env.QSTASH_CURRENT_SIGNING_KEY || env.QSTASH_NEXT_SIGNING_KEY));
}

export function redis(env, fetchFn) {
  const url = (env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, "");
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  const cmd = async (...args) => {
    const res = await fetchFn(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(args.map(String)) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(`redis ${args[0]}: ${j.error ?? res.status}`);
    return j.result;
  };
  const parse = (v) => (v === null || v === undefined ? null : JSON.parse(v));
  return {
    cmd,
    get: async (k) => parse(await cmd("GET", k)),
    set: (k, v, ttlSec) => (ttlSec ? cmd("SET", k, JSON.stringify(v), "EX", ttlSec) : cmd("SET", k, JSON.stringify(v))),
    take: async (k) => parse(await cmd("GETDEL", k)),
    del: (k) => cmd("DEL", k),
    hgetall: async (k) => {
      const flat = (await cmd("HGETALL", k)) ?? [];
      const out = {};
      for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i]] = flat[i + 1];
      return out;
    },
    hset: (k, f, v) => cmd("HSET", k, f, v),
    hdel: (k, f) => cmd("HDEL", k, f),
  };
}

export function qstash(env, fetchFn) {
  const base = (env.QSTASH_URL || "https://qstash.upstash.io").replace(/\/$/, "");
  const auth = { Authorization: `Bearer ${env.QSTASH_TOKEN}` };
  const call = async (method, path, headers = {}, body) => {
    const res = await fetchFn(base + path, { method, headers: { ...auth, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`qstash ${method} ${res.status}: ${j.error ?? ""}`);
    return j;
  };
  return {
    /** Delivers `body` to `dest` no earlier than `notBeforeSec`; returns the message id. */
    publish: async (dest, body, notBeforeSec) =>
      (await call("POST", `/v2/publish/${dest}`, { "Content-Type": "application/json", "Upstash-Not-Before": String(notBeforeSec), "Upstash-Retries": "2" }, body)).messageId,
    cancel: (id) => call("DELETE", `/v2/messages/${encodeURIComponent(id)}`),
    schedule: (dest, cron, id, body) => call("POST", `/v2/schedules/${dest}`, { "Content-Type": "application/json", "Upstash-Cron": cron, "Upstash-Schedule-Id": id }, body),
  };
}

const norm = (s) => String(s ?? "").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
export const sameSecret = (a, b) => {
  const x = createHash("sha256").update(String(a ?? "")).digest(), y = createHash("sha256").update(String(b ?? "")).digest();
  return timingSafeEqual(x, y) && !!a && !!b;
};

/** Checks the Upstash-Signature JWT that QStash puts on every delivery (current key, then next). */
export function verifyQstash(env, rawBody, signature, nowSec) {
  const parts = String(signature ?? "").split(".");
  if (parts.length !== 3) return false;
  for (const key of [env.QSTASH_CURRENT_SIGNING_KEY, env.QSTASH_NEXT_SIGNING_KEY].filter(Boolean)) {
    const expect = b64u(createHmac("sha256", key).update(`${parts[0]}.${parts[1]}`).digest());
    if (!sameSecret(expect, norm(parts[2]))) continue;
    let c;
    try { c = JSON.parse(unb64u(parts[1]).toString("utf8")); } catch { return false; }
    if (c.iss !== "Upstash") return false;
    if (typeof c.exp === "number" && nowSec > c.exp + 60) return false;
    if (typeof c.nbf === "number" && nowSec + 60 < c.nbf) return false;
    return norm(c.body) === b64u(createHash("sha256").update(rawBody).digest());
  }
  return false;
}
