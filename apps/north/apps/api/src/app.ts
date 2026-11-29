/**
 * NORTH private API (Fastify). Single-owner sessions, server-derived ownership, strict
 * schemas (no operators reach MongoDB), CSRF + origin checks, rate-limited sign-in,
 * payload-free logs. No generic query endpoint exists (spec §06).
 */
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { MongoClient, type Db } from "mongodb";
import { z } from "zod";

export { safeFetch, isPrivateAddress } from "./egress.ts";

export interface ApiConfig {
  env: "dev" | "test" | "prod"; dbName: string; client: MongoClient; origin: string;
  owners: Array<{ ownerId: string; tokenSha256: string }>; sessionTtlMs: number; logSink?: (line: string) => void;
  /** Serve the built PWA same-origin (behind Tailscale Serve). */
  staticDir?: string;
}
export interface AppHandle { app: FastifyInstance; db: Db; close: () => Promise<void> }

/** Connect with the API's own driver; TLS and credentials come from the URI held in the secret store. */
export const connectMongo = (uri: string): Promise<MongoClient> => new MongoClient(uri, { appName: "north-api", maxPoolSize: 10 }).connect();

export function assertDatabaseForEnv(env: string, dbName: string): void {
  const ok = dbName === `north_${env}` || (env === "test" && dbName.startsWith("north_test_"));
  if (!ok) throw new Error(`refusing to start: NORTH_ENV=${env} must use database north_${env}, not ${dbName}`);
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Strict schemas: unknown keys are rejected, values are typed, so "$ne"/"$where" objects never reach a query.
const Posting = z.object({ accountId: z.string().regex(/^[a-z0-9_-]{1,40}$/i), amountMinor: z.number().int().refine(Number.isSafeInteger) }).strict();
const TxnCreate = z.object({
  id: z.string().regex(UUID), type: z.enum(["expense", "income", "transfer", "card-payment", "refund", "opening-balance"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), payee: z.string().max(200).optional(), category: z.string().max(40).optional(),
  postings: z.array(Posting).min(1).max(10),
}).strict();
const TxnPatch = z.object({ payee: z.string().max(200).optional(), category: z.string().max(40).optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict();
const IdParam = z.object({ id: z.string().regex(UUID) }).strict();
const NoQuery = z.object({}).strict();
const SignIn = z.object({ token: z.string().min(16).max(200), deviceName: z.string().max(60) }).strict();
/** Server-managed fields a client may send but never set (mass assignment): dropped, not trusted. */
const SERVER_FIELDS = ["ownerId", "version", "createdAt", "updatedAt", "deletedAt", "schemaVersion", "_id"];

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".woff": "font/woff" };
export const WEB_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
async function serveStatic(dir: string, url: string, reply: FastifyReply) {
  const { readFile } = await import("node:fs/promises");
  const { extname, join, normalize, resolve } = await import("node:path");
  const root = resolve(dir);
  const rel = normalize(decodeURIComponent(url.split("?")[0]!)).replace(/^([/\\]|\.\.[/\\])+/, "");
  let file = resolve(join(root, rel || "index.html"));
  if (!file.startsWith(root) || !extname(file)) file = join(root, "index.html");
  const body = await readFile(file).catch(() => readFile(join(root, "index.html")));
  const immutable = file.includes(`${join(root, "assets")}`);
  return reply.header("content-type", TYPES[extname(file)] ?? "application/octet-stream").header("content-security-policy", WEB_CSP)
    .header("cache-control", immutable ? "public, max-age=31536000, immutable" : "no-cache").send(body);
}

class HttpError extends Error { constructor(public status: number, public code: string) { super(code); } }

export async function buildApp(cfg: ApiConfig): Promise<AppHandle> {
  assertDatabaseForEnv(cfg.env, cfg.dbName);
  const db = cfg.client.db(cfg.dbName);
  const txns = db.collection("ledgerTransactions"), sessions = db.collection("sessions");
  await txns.createIndex({ ownerId: 1, id: 1 }, { unique: true });
  await txns.createIndex({ ownerId: 1, date: 1 });
  await sessions.createIndex({ tokenHash: 1 }, { unique: true });
  await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  const log = (o: Record<string, unknown>) => cfg.logSink?.(JSON.stringify({ t: new Date().toISOString(), ...o }));
  const app = Fastify({ logger: false, bodyLimit: 256 * 1024, trustProxy: false, requestIdHeader: false });
  const failures = new Map<string, { n: number; since: number }>();
  const WINDOW = 60_000, MAX_FAILS = 10;

  app.addHook("onSend", async (req, reply, payload) => {
    if (req.url.startsWith("/v1/")) {
      reply.header("content-security-policy", "default-src 'none'; frame-ancestors 'none'");
      reply.header("cache-control", "no-store");
    }
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    reply.header("strict-transport-security", "max-age=31536000");
    return payload;
  });
  // One line per request: route template (never the raw URL with ids), status, latency, error code.
  app.addHook("onResponse", async (req, reply) => {
    log({ event: "request", id: req.id, method: req.method, route: req.routeOptions.url ?? "unmatched", status: reply.statusCode, ms: Math.round(reply.elapsedTime) });
  });
  app.setErrorHandler((err: unknown, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ code: err.code });
    if (err instanceof z.ZodError) return reply.status(400).send({ code: "VALIDATION" });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) return reply.status(status).send({ code: status === 413 ? "TOO_LARGE" : "VALIDATION" });
    log({ event: "error", kind: (err as Error)?.name ?? "Error" });
    return reply.status(500).send({ code: "INTERNAL" });
  });
  app.setNotFoundHandler(async (req, reply) => {
    if (!cfg.staticDir || req.method !== "GET" || req.url.startsWith("/v1/")) return reply.status(404).send({ code: "NOT_FOUND" });
    return serveStatic(cfg.staticDir, req.url, reply);
  });

  const cookie = (req: FastifyRequest, name: string) => {
    for (const part of String(req.headers.cookie ?? "").split(";")) { const [k, ...v] = part.trim().split("="); if (k === name) return v.join("="); }
    return undefined;
  };
  async function session(req: FastifyRequest): Promise<{ ownerId: string; csrfHash: string; tokenHash: string }> {
    const token = cookie(req, "north_session");
    if (!token || token.length > 100) throw new HttpError(401, "AUTH_REQUIRED");
    const s = await sessions.findOne({ tokenHash: sha(token), revoked: false, expiresAt: { $gt: new Date() } });
    if (!s) throw new HttpError(401, "AUTH_REQUIRED");
    return { ownerId: String(s.ownerId), csrfHash: String(s.csrfHash), tokenHash: String(s.tokenHash) };
  }
  function checkOrigin(req: FastifyRequest) { if (req.headers.origin !== cfg.origin) throw new HttpError(403, "FORBIDDEN"); }
  async function mutating(req: FastifyRequest) {
    const s = await session(req);
    checkOrigin(req);
    const t = req.headers["x-csrf-token"];
    if (typeof t !== "string" || !same(sha(t), s.csrfHash)) throw new HttpError(403, "FORBIDDEN");
    return s;
  }

  app.post("/v1/auth/session", async (req, reply) => {
    checkOrigin(req);
    const ipKey = sha(req.ip).slice(0, 12);
    const f = failures.get(ipKey);
    const now = Date.now();
    if (f && now - f.since < WINDOW && f.n >= MAX_FAILS) {
      log({ event: "auth_throttled", ip: ipKey });
      return reply.status(429).header("retry-after", String(Math.ceil((WINDOW - (now - f.since)) / 1000))).send({ code: "RATE_LIMITED" });
    }
    const body = SignIn.safeParse(req.body);
    const owner = body.success ? cfg.owners.find((o) => same(o.tokenSha256, sha(body.data.token))) : undefined;
    if (!owner) {
      const cur = f && now - f.since < WINDOW ? f : { n: 0, since: now };
      cur.n++; failures.set(ipKey, cur);
      log({ event: "auth_failed", ip: ipKey, attempts: cur.n });
      throw new HttpError(401, "AUTH_REQUIRED");
    }
    failures.delete(ipKey);
    const token = randomBytes(32).toString("base64url"), csrf = randomBytes(24).toString("base64url");
    await sessions.insertOne({ tokenHash: sha(token), csrfHash: sha(csrf), ownerId: owner.ownerId, createdAt: new Date(), expiresAt: new Date(now + cfg.sessionTtlMs), revoked: false });
    log({ event: "auth_ok" });
    reply.header("set-cookie", `north_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/v1; Max-Age=${Math.floor(cfg.sessionTtlMs / 1000)}`);
    return { csrfToken: csrf, expiresInSeconds: Math.floor(cfg.sessionTtlMs / 1000) };
  });

  app.post("/v1/auth/logout", async (req, reply) => {
    const s = await mutating(req);
    await sessions.updateOne({ tokenHash: s.tokenHash }, { $set: { revoked: true } });
    reply.header("set-cookie", "north_session=; HttpOnly; Secure; SameSite=Strict; Path=/v1; Max-Age=0");
    return { ok: true };
  });

  app.get("/v1/healthz", async () => ({ ok: true }));
  app.get("/v1/bootstrap", async (req) => {
    const s = await session(req);
    NoQuery.parse(req.query);
    return { transactions: await txns.countDocuments({ ownerId: s.ownerId, deletedAt: null }) };
  });

  app.post("/v1/transactions", async (req, reply: FastifyReply) => {
    const s = await mutating(req);
    const raw = (req.body && typeof req.body === "object" ? { ...(req.body as Record<string, unknown>) } : {}) as Record<string, unknown>;
    for (const k of SERVER_FIELDS) delete raw[k];
    const data = TxnCreate.parse(raw);
    const now = new Date().toISOString();
    try {
      await txns.insertOne({ ...data, ownerId: s.ownerId, version: 1, createdAt: now, updatedAt: now, deletedAt: null, schemaVersion: 1 });
    } catch (e) { if ((e as { code?: number }).code === 11000) throw new HttpError(409, "CONFLICT"); throw e; }
    return reply.status(201).send({ id: data.id, version: 1 });
  });

  app.get("/v1/transactions/:id", async (req) => {
    const s = await session(req);
    NoQuery.parse(req.query);
    const { id } = IdParam.parse(req.params);
    const doc = await txns.findOne({ ownerId: s.ownerId, id, deletedAt: null }, { projection: { _id: 0, ownerId: 0 } });
    if (!doc) throw new HttpError(404, "NOT_FOUND");
    return doc;
  });

  app.patch("/v1/transactions/:id", async (req) => {
    const s = await mutating(req);
    const { id } = IdParam.parse(req.params);
    const patch = TxnPatch.parse(req.body ?? {});
    const r = await txns.findOneAndUpdate({ ownerId: s.ownerId, id, deletedAt: null },
      { $set: { ...patch, updatedAt: new Date().toISOString() }, $inc: { version: 1 } }, { returnDocument: "after", projection: { _id: 0, ownerId: 0 } });
    if (!r) throw new HttpError(404, "NOT_FOUND");
    return r;
  });

  await app.ready();
  return { app, db, close: async () => { await app.close(); await cfg.client.close(); } };
}
