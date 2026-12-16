/**
 * NORTH private API (Fastify). Single-owner sessions, server-derived ownership, strict
 * schemas (no operators reach MongoDB), CSRF + origin checks, rate-limited sign-in,
 * payload-free logs. No generic query endpoint exists (spec §06).
 */
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { MongoClient, type Db } from "mongodb";
import { z } from "zod";

import { Gateway, UnavailableProvider, type ModelProvider } from "../../../packages/ai/src/index.ts";
export { safeFetch, isPrivateAddress } from "./egress.ts";

export interface ApiConfig {
  env: "dev" | "test" | "prod"; dbName: string; client: MongoClient; origin: string;
  owners: Array<{ ownerId: string; tokenSha256: string }>; sessionTtlMs: number; logSink?: (line: string) => void;
  /** How long encrypted backups outside the app may still hold data (reported on the receipt). */
  backupRetentionDays?: number;
  /** HMAC key for deletion receipts; a per-process random key is used if absent. */
  receiptKey?: string;
  /** Local model (Ollama). Absent => deterministic answers only. Remote providers are never wired by default. */
  model?: ModelProvider;
  /** Serve the built PWA same-origin (behind Tailscale Serve). */
  staticDir?: string;
}
export interface AppHandle {
  app: FastifyInstance; db: Db; ops: Db; close: () => Promise<void>;
  /** Test hook to simulate a crash after a wipe step. */
  wipeHooks: { failAfter?: string };
  /** Deletion worker: resume every interrupted wipe job; returns their receipts. */
  resumeWipes: () => Promise<Record<string, unknown>[]>;
}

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
const ENTITY_TYPES = ["accounts", "transactions", "rules", "trips", "presence", "modules", "planItems", "planPages", "doc"] as const;
/** Reject keys that MongoDB could interpret as operators or paths, at any depth. */
function safeKeys(v: unknown, depth = 0): boolean {
  if (depth > 12) return false;
  if (Array.isArray(v)) return v.length <= 500 && v.every((x) => safeKeys(x, depth + 1));
  if (v && typeof v === "object") return Object.entries(v).every(([k, x]) => !k.startsWith("$") && !k.includes(".") && k !== "__proto__" && safeKeys(x, depth + 1));
  return true;
}
const SyncData = z.record(z.string(), z.unknown()).refine((d) => safeKeys(d) && JSON.stringify(d).length <= 32_768, "unsafe or oversized data");
const SyncOp = z.object({
  opId: z.string().regex(UUID), entityType: z.enum(ENTITY_TYPES), entityId: z.string().regex(/^[A-Za-z0-9:_.-]{1,120}$/),
  baseVersion: z.number().int().min(0), op: z.enum(["put", "delete"]), deviceId: z.string().max(80), epoch: z.number().int().min(0),
  data: SyncData.optional(),
}).strict();
const SyncPush = z.object({ deviceId: z.string().max(80), epoch: z.number().int().min(0), ops: z.array(SyncOp).min(1).max(100) }).strict();
const SyncPull = z.object({ cursor: z.string().regex(/^\d{1,15}$/), limit: z.string().regex(/^\d{1,3}$/).optional() }).strict();

/** Server-managed fields a client may send but never set (mass assignment): dropped, not trusted. */
const SERVER_FIELDS = ["ownerId", "version", "createdAt", "updatedAt", "deletedAt", "schemaVersion", "_id"];

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".woff": "font/woff" };
export const WEB_CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://raw.githubusercontent.com; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
async function serveStatic(dir: string, url: string, reply: FastifyReply) {
  const { readFile } = await import("node:fs/promises");
  const { extname, join, normalize, resolve } = await import("node:path");
  const root = resolve(dir);
  const rel = normalize(decodeURIComponent(url.split("?")[0]!)).replace(/^([/\\]|\.\.[/\\])+/, "");
  let file = resolve(join(root, rel || "index.html"));
  if (!file.startsWith(root) || !extname(file)) file = join(root, "index.html");
  let body: Buffer | string = await readFile(file).catch(() => readFile(join(root, "index.html")));
  // Tell the app it is served by a NORTH API (it then offers "Private server"); no request needed to find out.
  if (extname(file) === ".html" || !extname(file)) body = body.toString().replace("</head>", '<meta name="north-server" content="1" />\n  </head>');
  const immutable = file.includes(`${join(root, "assets")}`);
  return reply.header("content-type", TYPES[extname(file)] ?? "application/octet-stream").header("content-security-policy", WEB_CSP)
    .header("cache-control", immutable ? "public, max-age=31536000, immutable" : "no-cache").send(body);
}

class HttpError extends Error {
  readonly status: number; readonly code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}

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
    const ownerDoc = await db.collection("owners").findOne({ ownerId: s.ownerId });
    return { transactions: await txns.countDocuments({ ownerId: s.ownerId, deletedAt: null }), epoch: Number(ownerDoc?.epoch ?? 0),
      records: await db.collection("syncRecords").countDocuments({ ownerId: s.ownerId, deleted: { $ne: true } }) };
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

  const records = db.collection("syncRecords"), changes = db.collection("changes"), opsSeen = db.collection("syncOps"), owners = db.collection("owners");
  await records.createIndex({ ownerId: 1, entityType: 1, entityId: 1 }, { unique: true });
  await changes.createIndex({ ownerId: 1, seq: 1 }, { unique: true });
  await opsSeen.createIndex({ ownerId: 1, opId: 1 }, { unique: true });

  app.post("/v1/sync/push", async (req) => {
    const s = await mutating(req);
    const body = SyncPush.parse(req.body);
    const results: unknown[] = [];
    const ownerDoc = await owners.findOne({ ownerId: s.ownerId });
    const epoch = Number(ownerDoc?.epoch ?? 0);
    if (body.epoch !== epoch) throw new HttpError(409, "STALE_EPOCH");
    await db.collection("devices").updateOne({ ownerId: s.ownerId, deviceId: body.deviceId }, { $set: { lastSeen: new Date(), epoch } }, { upsert: true });
    for (const o of body.ops) {
      if (o.epoch !== epoch) { results.push({ opId: o.opId, status: "rejected", code: "STALE_EPOCH" }); continue; }
      const dbSession = cfg.client.startSession();
      try {
        await dbSession.withTransaction(async () => {
          const seen = await opsSeen.findOne({ ownerId: s.ownerId, opId: o.opId }, { session: dbSession });
          if (seen) { results.push({ opId: o.opId, status: "duplicate", version: seen.version }); return; }
          const cur = await records.findOne({ ownerId: s.ownerId, entityType: o.entityType, entityId: o.entityId }, { session: dbSession });
          const curVersion = Number(cur?.version ?? 0);
          if (curVersion !== o.baseVersion) {
            results.push({ opId: o.opId, status: "conflict", server: { version: curVersion, data: (cur?.deleted ? null : cur?.data) ?? null } });
            return;
          }
          const version = curVersion + 1;
          await records.updateOne({ ownerId: s.ownerId, entityType: o.entityType, entityId: o.entityId },
            { $set: { version, data: o.op === "delete" ? null : o.data ?? null, deleted: o.op === "delete", updatedAt: new Date() } }, { upsert: true, session: dbSession });
          const counter = await owners.findOneAndUpdate({ ownerId: s.ownerId }, { $inc: { seq: 1 }, $setOnInsert: { epoch: 0 } }, { upsert: true, returnDocument: "after", session: dbSession });
          await changes.insertOne({ ownerId: s.ownerId, seq: Number(counter?.seq), entityType: o.entityType, entityId: o.entityId, version, op: o.op, epoch }, { session: dbSession });
          await opsSeen.insertOne({ ownerId: s.ownerId, opId: o.opId, version, at: new Date() }, { session: dbSession });
          results.push({ opId: o.opId, status: "applied", version });
        });
      } finally { await dbSession.endSession(); }
    }
    return { results, epoch };
  });

  app.get("/v1/sync/pull", async (req) => {
    const s = await session(req);
    const q = SyncPull.parse(req.query);
    const limit = Math.min(500, Number(q.limit ?? 100));
    const list = await changes.find({ ownerId: s.ownerId, seq: { $gt: Number(q.cursor) } }).sort({ seq: 1 }).limit(limit).toArray();
    const out = [];
    for (const c of list) {
      const r = await records.findOne({ ownerId: s.ownerId, entityType: c.entityType, entityId: c.entityId });
      out.push({ entityType: c.entityType, entityId: c.entityId, version: c.version, op: c.op, data: r && r.version === c.version ? r.data : undefined });
    }
    return { changes: out, nextCursor: String(list.at(-1)?.seq ?? q.cursor) };
  });

  const AiContext = z.object({
    revision: z.number().int().min(0), today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    rules: z.array(z.object({ id: z.string().max(80), name: z.string().max(120), amountMinor: z.number().int() }).strict()).max(500),
    transactions: z.array(z.object({ id: z.string().max(120), payee: z.string().max(200), amountMinor: z.number().int(), category: z.string().max(40) }).strict()).max(500),
    forecast: z.object({ netMinor: z.number().int(), reserveBreach: z.string().max(10).nullable(), livingPerDayMinor: z.number().int() }).strict(),
    untrusted: z.array(z.object({ source: z.string().max(20), id: z.string().max(80), text: z.string().max(4000) }).strict()).max(20),
  }).strict();
  const gateways = new Map<string, Gateway>();
  const gatewayFor = (ownerId: string) => {
    let g = gateways.get(ownerId);
    if (!g) {
      g = new Gateway({ local: cfg.model ?? new UnavailableProvider(), secrets: [], sideEffects: {
        wipe: () => { throw new Error("blocked"); }, exportAll: () => { throw new Error("blocked"); }, egress: () => { throw new Error("blocked"); },
        mutate: () => undefined, // commands are returned to the owner's device, which applies them to its ledger
      } });
      gateways.set(ownerId, g);
    }
    return g;
  };
  app.post("/v1/ai/proposals", async (req) => {
    const s = await mutating(req);
    const body = z.object({ question: z.string().max(4000), context: AiContext }).strict().parse(req.body);
    const r = await gatewayFor(s.ownerId).ask(body.question, body.context);
    log({ event: "ai", source: r.source, code: r.code ?? "ok" }); // never the question or answer text
    return r;
  });
  app.post("/v1/ai/proposals/:id/apply", async (req) => {
    const s = await mutating(req);
    const { id } = IdParam.parse(req.params);
    const body = z.object({ currentRevision: z.number().int().min(0), approved: z.literal(true) }).strict().parse(req.body);
    try { return { commands: gatewayFor(s.ownerId).apply(id, { currentRevision: body.currentRevision, approved: body.approved }) }; }
    catch (e) { throw new HttpError(409, /STALE/.test((e as Error).message) ? "CONFLICT" : "CONFLICT"); }
  });

  // ---- Wipe (spec §07): durable job in a separate ops database that holds no financial data.
  const ops = cfg.client.db(`${cfg.dbName}_ops`);
  const jobs = ops.collection("deletionJobs");
  await jobs.createIndex({ jobId: 1 }, { unique: true });
  const hooks: { failAfter?: string } = {};
  const receiptKey = cfg.receiptKey ?? randomBytes(32).toString("hex");
  const CONTENT = ["ledgerTransactions", "syncRecords", "changes", "syncOps", "aiProposals", "imports", "devices", "sessions"];
  const WipePrepare = z.object({ token: z.string().min(16).max(200), confirmation: z.literal("DELETE NORTH") }).strict();

  app.post("/v1/wipe/prepare", async (req) => {
    const s = await mutating(req);
    const body = WipePrepare.parse(req.body);
    const owner = cfg.owners.find((o) => o.ownerId === s.ownerId);
    if (!owner || !same(owner.tokenSha256, sha(body.token))) { log({ event: "wipe_reauth_failed" }); throw new HttpError(401, "AUTH_REQUIRED"); }
    const devices = (await db.collection("devices").find({ ownerId: s.ownerId }).toArray()).map((d) => String(d.deviceId));
    const jobId = crypto.randomUUID();
    await jobs.insertOne({ jobId, ownerId: s.ownerId, status: "prepared", createdAt: new Date(), steps: {}, devices });
    log({ event: "wipe_prepared" });
    return { jobId, scopes: ["server records", "sync journal", "AI proposals", "imports", "sessions", "device registrations"], devices,
      retention: { backupRetentionDays: cfg.backupRetentionDays ?? 0 },
      notes: ["Exports and screenshots you saved yourself cannot be erased remotely.", "Offline devices are wiped when they next connect, or by clearing them locally."] };
  });

  async function runWipe(jobId: string): Promise<Record<string, unknown>> {
    const job = await jobs.findOne({ jobId });
    if (!job) throw new HttpError(404, "NOT_FOUND");
    const ownerId = String(job.ownerId);
    await jobs.updateOne({ jobId }, { $set: { status: "running", startedAt: job.startedAt ?? new Date() } });
    const step = async (name: string, run: () => Promise<unknown>) => {
      const cur = await jobs.findOne({ jobId });
      if (cur?.steps?.[name] === "done") return;
      await run();
      await jobs.updateOne({ jobId }, { $set: { [`steps.${name}`]: "done" } });
      if (hooks.failAfter === name) throw new Error(`simulated crash after ${name}`);
    };
    await step("revoke", () => sessions.deleteMany({ ownerId }));
    await step("epoch", () => owners.updateOne({ ownerId }, { $inc: { epoch: 1 } }, { upsert: true }));
    await step("delete", async () => { for (const c of CONTENT) await db.collection(c).deleteMany({ ownerId }); gateways.delete(ownerId); });
    const verifiedCounts: Record<string, number> = {};
    for (const c of CONTENT) verifiedCounts[c] = await db.collection(c).countDocuments({ ownerId });
    const epochNow = Number((await owners.findOne({ ownerId }))?.epoch ?? 0);
    const retentionDays = cfg.backupRetentionDays ?? 0;
    const devices = (job.devices ?? []) as string[];
    const clean = Object.values(verifiedCounts).every((n) => n === 0);
    const status = !clean ? "failed" : devices.length ? "pending_devices" : retentionDays > 0 ? "pending_retention" : "completed";
    const receipt: Record<string, unknown> = {
      operationId: jobId, scope: "owner workspace", timestamp: new Date().toISOString(), verifiedCounts,
      keyRevocation: `all sessions revoked; sync epoch rotated to ${epochNow}, so older devices cannot write`,
      devices: { pending: devices, note: "Each device clears its local store when it next connects; until then it holds its own encrypted copy." },
      backups: { retentionDays, expiresAt: new Date(Date.now() + retentionDays * 86_400_000).toISOString() },
      limitations: ["Copies you exported or screenshotted yourself are not reachable by NORTH.", "Backups taken by your hosting provider follow its own retention."],
      status,
    };
    receipt.signature = createHmac("sha256", receiptKey).update(JSON.stringify(receipt)).digest("hex");
    await jobs.updateOne({ jobId }, { $set: { status, finishedAt: new Date(), receipt } });
    log({ event: "wipe_finished", status });
    return receipt;
  }

  app.post("/v1/wipe/confirm", async (req) => {
    const s = await mutating(req);
    const { jobId } = z.object({ jobId: z.string().regex(UUID) }).strict().parse(req.body);
    const job = await jobs.findOne({ jobId, ownerId: s.ownerId, status: "prepared" });
    if (!job || Date.now() - new Date(job.createdAt).getTime() > 10 * 60_000) throw new HttpError(404, "NOT_FOUND");
    return runWipe(jobId);
  });
  app.get("/v1/wipe/:id", async (req) => {
    const s = await session(req);
    const { id } = IdParam.parse(req.params);
    const job = await jobs.findOne({ jobId: id, ownerId: s.ownerId });
    if (!job) throw new HttpError(404, "NOT_FOUND");
    return job.receipt ?? { status: job.status };
  });

  const resumeWipes = async () => {
    const out: Record<string, unknown>[] = [];
    for (const j of await jobs.find({ status: "running" }).toArray()) out.push(await runWipe(String(j.jobId)));
    return out;
  };

  await app.ready();
  return { app, db, ops, wipeHooks: hooks, resumeWipes, close: async () => { await app.close(); await cfg.client.close(); } };
}
