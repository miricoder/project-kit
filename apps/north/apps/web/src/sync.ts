/**
 * Client sync with the owner's private server (spec §06). Same-origin HTTPS only; the session
 * is an HttpOnly cookie and the CSRF token lives in the encrypted vault, never in browser storage.
 * Local edits leave the outbox only after the server acknowledges them; remote changes never
 * overwrite an entity that still has a local edit waiting; money conflicts wait for the owner.
 */
import type { Vault, OutboxOp } from "@north/storage";
import type { Workspace } from "@north/test-fixtures";

export interface Conflict { recordId: string; label: string; mine: unknown; theirs: unknown; serverVersion: number }
export interface Link {
  origin: string; csrf: string; linked: boolean; epoch: number; cursor: string;
  versions: Record<string, number>; conflicts: Conflict[]; lastSync?: string;
}
export class ApiError extends Error { constructor(public status: number, public code: string) { super(code); } }

const ARRAYS = ["accounts", "transactions", "rules", "trips", "presence", "modules", "planItems", "planPages", "goals", "windows", "routines", "incomeStreams", "dayCosts", "stayReplies", "cardPayments", "borderCounts"] as const;
const DOC_KEYS = ["schemaVersion", "demo", "currency", "livingPerDayMinor", "name", "lastImport", "moneyAsk", "timeMoney"] as const;

export async function api<T>(csrf: string | null, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, credentials: "same-origin", cache: "no-store",
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(csrf ? { "x-csrf-token": csrf } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  } catch { throw new ApiError(0, "OFFLINE"); }
  const json = await res.json().catch(() => ({})) as { code?: string };
  if (!res.ok) throw new ApiError(res.status, json.code ?? "ERROR");
  return json as T;
}

export async function signIn(token: string): Promise<string> {
  const r = await api<{ csrfToken: string }>(null, "POST", "/v1/auth/session", { token, deviceName: navigator.userAgent.slice(0, 60) });
  return r.csrfToken;
}

/** "transactions/abc" <-> server entityType "transactions", entityId "abc". Doc fields travel as {value}. */
const split = (rec: string): [string, string] => [rec.slice(0, rec.indexOf("/")), rec.slice(rec.indexOf("/") + 1)];
/** The data a record sends to the private server, or undefined to delete it there. */
export function valueOf(ws: Workspace, rec: string): Record<string, unknown> | undefined {
  const [coll, id] = split(rec);
  if (coll === "doc" && id === "assistant") return ws.assistant?.keep === "server" ? { value: ws.assistant } : undefined;
  if (coll === "doc") return (DOC_KEYS as readonly string[]).includes(id) ? { value: (ws as unknown as Record<string, unknown>)[id] } : undefined;
  return ((ws as unknown as Record<string, Array<{ id: string }>>)[coll] ?? []).find((x) => x.id === id) as Record<string, unknown> | undefined;
}
export function applyRecord(ws: Workspace, rec: string, data: Record<string, unknown> | null): Workspace {
  const [coll, id] = split(rec);
  const w = { ...ws } as unknown as Record<string, unknown>;
  // Slice 76: the server's copy of the assistant notes is taken only by a device that keeps them there too.
  if (coll === "doc" && id === "assistant") { if (data && ws.assistant?.keep === "server") w[id] = data.value; return w as unknown as Workspace; }
  if (coll === "doc") { if ((DOC_KEYS as readonly string[]).includes(id) && data) w[id] = data.value; return w as unknown as Workspace; }
  if (!(ARRAYS as readonly string[]).includes(coll)) return ws;
  const list = ((w[coll] ?? []) as Array<{ id: string }>).filter((x) => x.id !== id);
  w[coll] = data ? [...list, { ...data, id }] : list;
  return w as unknown as Workspace;
}
const labelOf = (rec: string, v: unknown) => {
  const o = (v ?? {}) as { name?: string; payee?: string; city?: string };
  return o.name ?? o.payee ?? o.city ?? rec.split("/")[1] ?? rec;
};

export interface SyncDeps {
  vault: Vault; getWs: () => Workspace | null; applyRemote: (ws: Workspace, records: string[] | "all") => void;
  link: Link; saveLink: (l: Link) => Promise<void>;
}

/** Coalesce queued ops per record: the server needs only the latest state of each. */
function coalesce(ops: OutboxOp[]): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const o of ops) (by.get(o.entityId) ?? by.set(o.entityId, []).get(o.entityId)!).push(o.opId);
  return by;
}

export async function syncOnce(d: SyncDeps): Promise<{ pushed: number; pulled: number; conflicts: number }> {
  const link: Link = structuredClone(d.link);
  const ws0 = d.getWs();
  if (!ws0) return { pushed: 0, pulled: 0, conflicts: link.conflicts.length };
  const parked = new Set(link.conflicts.map((c) => c.recordId));
  const groups = coalesce(await d.vault.pendingOps());
  let pushed = 0;
  const batch = [...groups].filter(([rec]) => !parked.has(rec)).slice(0, 100);
  if (batch.length) {
    const ops = batch.map(([rec, ids]) => {
      const data = valueOf(ws0, rec);
      const [entityType, entityId] = split(rec);
      return { opId: ids.at(-1)!, entityType, entityId, baseVersion: link.versions[rec] ?? 0, op: data ? "put" : "delete", deviceId: d.vault.deviceId, epoch: link.epoch, ...(data ? { data } : {}) };
    });
    const res = await api<{ results: Array<{ opId: string; status: string; version?: number; server?: { version: number; data: unknown } }>; epoch: number }>(link.csrf, "POST", "/v1/sync/push", { deviceId: d.vault.deviceId, epoch: link.epoch, ops });
    const done: string[] = [];
    for (const r of res.results) {
      const [rec, ids] = batch.find(([, ids]) => ids.at(-1) === r.opId)!;
      if (r.status === "applied" || r.status === "duplicate") { link.versions[rec] = r.version!; done.push(...ids); pushed++; }
      else if (r.status === "conflict") link.conflicts.push({ recordId: rec, label: labelOf(rec, valueOf(ws0, rec)), mine: valueOf(ws0, rec) ?? null, theirs: r.server!.data, serverVersion: r.server!.version });
      else if (r.status === "rejected") throw new ApiError(409, "STALE_EPOCH");
    }
    await d.vault.removeOps(done);
  }
  // Pull everything newer than our cursor; skip records with a local edit still waiting.
  const waiting = new Set((await d.vault.pendingOps()).map((o) => o.entityId));
  let pulled = 0, ws = d.getWs()!;
  const touched: string[] = [];
  for (let page = 0; page < 50; page++) {
    const r = await api<{ changes: Array<{ entityType: string; entityId: string; version: number; op: string; data?: Record<string, unknown> | null }>; nextCursor: string }>(link.csrf, "GET", `/v1/sync/pull?cursor=${encodeURIComponent(link.cursor)}&limit=200`);
    for (const c of r.changes) {
      const rec = `${c.entityType}/${c.entityId}`;
      if (waiting.has(rec) || (link.versions[rec] ?? 0) >= c.version || c.data === undefined) continue;
      ws = applyRecord(ws, rec, c.op === "delete" ? null : c.data);
      link.versions[rec] = c.version; touched.push(rec); pulled++;
    }
    if (r.nextCursor === link.cursor || !r.changes.length) break;
    link.cursor = r.nextCursor;
  }
  if (touched.length) d.applyRemote(ws, touched);
  link.lastSync = new Date().toISOString();
  await d.saveLink(link);
  d.link = link;
  return { pushed, pulled, conflicts: link.conflicts.length };
}

/** First link: either adopt the server's copy (second device) or upload this device's records. */
export async function linkDevice(d: Omit<SyncDeps, "link"> & { csrf: string }, choice: "server" | "merge"): Promise<Link> {
  const boot = await api<{ epoch: number; records: number }>(d.csrf, "GET", "/v1/bootstrap");
  const link: Link = { origin: location.origin, csrf: d.csrf, linked: true, epoch: boot.epoch, cursor: "0", versions: {}, conflicts: [] };
  if (choice === "server" && boot.records > 0) {
    let base = d.getWs()!;
    base = { ...base, accounts: [], transactions: [], rules: [], trips: [], presence: [], modules: [], demo: false } as Workspace;
    const touched: string[] = [];
    for (let page = 0; page < 200; page++) {
      const r = await api<{ changes: Array<{ entityType: string; entityId: string; version: number; op: string; data?: Record<string, unknown> | null }>; nextCursor: string }>(d.csrf, "GET", `/v1/sync/pull?cursor=${encodeURIComponent(link.cursor)}&limit=200`);
      for (const c of r.changes) {
        const rec = `${c.entityType}/${c.entityId}`;
        if (c.data === undefined || (link.versions[rec] ?? 0) >= c.version) continue;
        base = applyRecord(base, rec, c.op === "delete" ? null : c.data);
        link.versions[rec] = c.version; touched.push(rec);
      }
      if (!r.changes.length || r.nextCursor === link.cursor) break;
      link.cursor = r.nextCursor;
    }
    await d.vault.removeOps("all");
    void touched; d.applyRemote(base, "all");
  } else {
    await d.vault.queueAll(d.getWs()! as unknown as Record<string, unknown>);
  }
  await d.saveLink(link);
  return link;
}

export function resolveConflict(link: Link, recordId: string, keep: "mine" | "theirs"): { link: Link; theirs?: { recordId: string; data: unknown } } {
  const c = link.conflicts.find((x) => x.recordId === recordId);
  if (!c) return { link };
  const next: Link = { ...link, conflicts: link.conflicts.filter((x) => x.recordId !== recordId), versions: { ...link.versions, [recordId]: c.serverVersion } };
  return keep === "mine" ? { link: next } : { link: next, theirs: { recordId, data: c.theirs } };
}

export interface Receipt { operationId: string; status: string; timestamp: string; verifiedCounts: Record<string, number>; devices: { pending: string[] }; backups: { retentionDays: number; expiresAt: string }; limitations: string[]; keyRevocation: string; signature: string }

export async function eraseEverything(csrf: string, token: string): Promise<Receipt> {
  const prep = await api<{ jobId: string }>(csrf, "POST", "/v1/wipe/prepare", { token, confirmation: "DELETE NORTH" });
  return api<Receipt>(csrf, "POST", "/v1/wipe/confirm", { jobId: prep.jobId });
}
