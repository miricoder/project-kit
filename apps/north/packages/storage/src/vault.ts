/**
 * Encrypted local workspace in IndexedDB. Each entity is its own encrypted record; every save
 * writes changed records and their outbox operations in ONE transaction, so an edit and its
 * pending sync operation survive a crash or restart together (spec §06).
 */
import { decryptRecord, diffRecords, encryptRecord, openKey, createKey, type EncryptedRecord, type KeyMeta } from "./crypto.ts";

export const DB_NAME = "north-vault";
const VERSION = 1;
const RECORDS = "records", OUTBOX = "outbox", META = "meta";
export const RECORD_SCHEMA = 1;

export interface OutboxOp { opId: string; entityId: string; entityType: string; baseVersion: number; op: "put" | "delete"; deviceId: string; epoch: number; at: string }
export interface VaultInspect { records: Array<{ id: string; bytes: number }>; outbox: number; outboxBytes: number }
export interface SnapshotInfo { at: string; records: number; bytes: number }
interface StoredSnapshot { at: string; rows: Array<EncryptedRecord & { ver?: number }> }
const snapInfo = (s: StoredSnapshot): SnapshotInfo => ({ at: s.at, records: s.rows.length, bytes: new Blob([JSON.stringify(s.rows)]).size });
interface DeviceMeta { deviceId: string; epoch: number; enrolled: boolean }

function open(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB_NAME, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: "id" });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const done = (t: IDBTransaction) => new Promise<void>((ok, fail) => { t.oncomplete = () => ok(); t.onerror = () => fail(t.error); t.onabort = () => fail(t.error ?? new Error("transaction aborted")); });

export async function vaultExists(): Promise<boolean> {
  const db = await open();
  try { return Boolean(await req(db.transaction(META).objectStore(META).get("key"))); } finally { db.close(); }
}

/** Split a document into entity records: arrays of {id} become one record per item. */
export function toRecords(doc: Record<string, unknown>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(doc)) {
    if (Array.isArray(v) && v.every((x) => x && typeof x === "object" && typeof (x as { id?: unknown }).id === "string"))
      for (const item of v as Array<{ id: string }>) out.set(`${k}/${item.id}`, JSON.stringify(item));
    else out.set(`doc/${k}`, JSON.stringify(v));
  }
  return out;
}
export function fromRecords(records: Map<string, string>, arrays: readonly string[]): Record<string, unknown> {
  const doc: Record<string, unknown> = Object.fromEntries(arrays.map((a) => [a, []]));
  for (const [id, json] of [...records].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [coll, key] = [id.slice(0, id.indexOf("/")), id.slice(id.indexOf("/") + 1)];
    if (coll === "doc") doc[key] = JSON.parse(json);
    else ((doc[coll] ??= []) as unknown[]).push(JSON.parse(json));   // a collection this build does not list still loads
  }
  return doc;
}

export class Vault {
  private last = new Map<string, string>();
  private versions = new Map<string, number>();
  private key: CryptoKey; private device: DeviceMeta;
  private constructor(key: CryptoKey, device: DeviceMeta) { this.key = key; this.device = device; }

  static async create(passphrase: string): Promise<Vault> {
    const { key, meta } = await createKey(passphrase);
    const device: DeviceMeta = { deviceId: crypto.randomUUID(), epoch: 0, enrolled: false };
    const db = await open();
    try {
      const t = db.transaction([META, RECORDS, OUTBOX], "readwrite");
      t.objectStore(RECORDS).clear(); t.objectStore(OUTBOX).clear();
      t.objectStore(META).put(meta, "key"); t.objectStore(META).put(device, "device");
      await done(t);
    } finally { db.close(); }
    return new Vault(key, device);
  }

  static async unlock(passphrase: string): Promise<Vault | null> {
    const db = await open();
    try {
      const t = db.transaction(META);
      const meta = await req(t.objectStore(META).get("key")) as KeyMeta | undefined;
      const device = await req(t.objectStore(META).get("device")) as DeviceMeta | undefined;
      if (!meta || !device) return null;
      const key = await openKey(passphrase, meta);
      return key ? new Vault(key, device) : null;
    } finally { db.close(); }
  }

  get deviceId() { return this.device.deviceId; }
  get syncEnrolled() { return this.device.enrolled; }

  async load(arrays: readonly string[]): Promise<Record<string, unknown> | null> {
    const db = await open();
    try {
      const rows = await req(db.transaction(RECORDS).objectStore(RECORDS).getAll()) as Array<EncryptedRecord & { ver?: number }>;
      if (!rows.length) return null;
      const map = new Map<string, string>();
      for (const r of rows) { map.set(r.id, JSON.stringify(await decryptRecord(this.key, r))); this.versions.set(r.id, r.ver ?? 1); }
      this.last = map;
      return fromRecords(map, arrays);
    } finally { db.close(); }
  }

  /** Persist changes atomically with their outbox operations. Returns how many ops were queued. */
  async save(doc: Record<string, unknown>, opts: { queue?: boolean; skip?: ReadonlySet<string> } = {}): Promise<number> {
    const queue = opts.queue ?? true;
    const skip = opts.skip ?? new Set<string>();
    const next = toRecords(doc);
    const { put, del } = diffRecords(this.last, next);
    if (!put.length && !del.length) return 0;
    const now = new Date().toISOString();
    const encrypted = await Promise.all(put.map(async (id) => ({ ...(await encryptRecord(this.key, id, RECORD_SCHEMA, JSON.parse(next.get(id)!))), ver: (this.versions.get(id) ?? 0) + 1 })));
    const ops: OutboxOp[] = [
      ...put.map((id) => ({ opId: crypto.randomUUID(), entityId: id, entityType: id.split("/")[0]!, baseVersion: this.versions.get(id) ?? 0, op: "put" as const, deviceId: this.device.deviceId, epoch: this.device.epoch, at: now })),
      ...del.map((id) => ({ opId: crypto.randomUUID(), entityId: id, entityType: id.split("/")[0]!, baseVersion: this.versions.get(id) ?? 0, op: "delete" as const, deviceId: this.device.deviceId, epoch: this.device.epoch, at: now })),
    ].filter((o) => queue && !skip.has(o.entityId) && (o.entityType !== "doc" || !["updatedAt"].includes(o.entityId.slice(4))));
    const outbox = await Promise.all(ops.map((o) => encryptRecord(this.key, `outbox/${o.opId}`, RECORD_SCHEMA, o)));
    const db = await open();
    try {
      const t = db.transaction([RECORDS, OUTBOX], "readwrite");
      for (const r of encrypted) t.objectStore(RECORDS).put(r);
      for (const id of del) t.objectStore(RECORDS).delete(id);
      for (const r of outbox) t.objectStore(OUTBOX).put(r);
      await done(t);
    } finally { db.close(); }
    for (const r of encrypted) this.versions.set(r.id, r.ver);
    for (const id of del) this.versions.delete(id);
    this.last = next;
    return ops.length;
  }

  /** Slice 97: what this device holds, without decrypting anything: each record's id and stored size. */
  async inspect(): Promise<VaultInspect> {
    const db = await open();
    try {
      const t = db.transaction([RECORDS, OUTBOX]);
      const rows = await req(t.objectStore(RECORDS).getAll()) as Array<EncryptedRecord & { ver?: number }>;
      const out = await req(t.objectStore(OUTBOX).getAll()) as EncryptedRecord[];
      const size = (r: unknown) => new Blob([JSON.stringify(r)]).size;
      return { records: rows.map((r) => ({ id: r.id, bytes: size(r) })).sort((a, b) => a.id.localeCompare(b.id)), outbox: out.length, outboxBytes: out.reduce((s, r) => s + size(r), 0) };
    } finally { db.close(); }
  }

  /** Slice 98: one record exactly as it sits on this device (still encrypted), or null. */
  async stored(id: string): Promise<(EncryptedRecord & { ver?: number }) | null> {
    const db = await open();
    try { return (await req(db.transaction(RECORDS).objectStore(RECORDS).get(id)) as (EncryptedRecord & { ver?: number }) | undefined) ?? null; } finally { db.close(); }
  }

  /** A new workspace is the local baseline: stored, but not queued as individual changes. */
  baseline(doc: Record<string, unknown>): Promise<number> { return this.save(doc, { queue: false }); }

  /** Decrypted pending operations, oldest first. */
  async pendingOps(): Promise<OutboxOp[]> {
    const db = await open();
    try {
      const rows = await req(db.transaction(OUTBOX).objectStore(OUTBOX).getAll()) as EncryptedRecord[];
      const ops = await Promise.all(rows.map((r) => decryptRecord<OutboxOp>(this.key, r)));
      return ops.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    } finally { db.close(); }
  }

  /** Remove acknowledged operations (or all of them when the server copy replaces this device's). */
  async removeOps(opIds: readonly string[] | "all"): Promise<void> {
    const db = await open();
    try {
      const t = db.transaction(OUTBOX, "readwrite");
      if (opIds === "all") t.objectStore(OUTBOX).clear(); else for (const id of opIds) t.objectStore(OUTBOX).delete(`outbox/${id}`);
      await done(t);
    } finally { db.close(); }
  }

  /** Queue every current record (first link of a device that merges into the server). */
  async queueAll(doc: Record<string, unknown>): Promise<number> {
    this.last = new Map();
    return this.save(doc);
  }

  /** Server link settings (CSRF token, cursor, versions), encrypted with the vault key. */
  async saveLink(link: unknown): Promise<void> {
    const rec = await encryptRecord(this.key, "meta/link", RECORD_SCHEMA, link);
    const db = await open();
    try { const t = db.transaction(META, "readwrite"); t.objectStore(META).put(rec, "link"); await done(t); } finally { db.close(); }
  }
  async loadLink<T>(): Promise<T | null> {
    const db = await open();
    try {
      const rec = await req(db.transaction(META).objectStore(META).get("link")) as EncryptedRecord | undefined;
      return rec ? await decryptRecord<T>(this.key, rec) : null;
    } finally { db.close(); }
  }

  /**
   * Slice 104: a safety copy of every record exactly as stored (still encrypted), kept in this device's vault.
   * keep = take it only if there is none yet (the copy from before Release 1 is never overwritten).
   */
  async takeSnapshot(label: string, mode: "keep" | "replace" = "keep"): Promise<SnapshotInfo | null> {
    const db = await open();
    try {
      const t = db.transaction([RECORDS, META], "readwrite");
      const old = await req(t.objectStore(META).get(`snap:${label}`)) as StoredSnapshot | undefined;
      if (old && mode === "keep") return snapInfo(old);
      const rows = await req(t.objectStore(RECORDS).getAll()) as Array<EncryptedRecord & { ver?: number }>;
      if (!rows.length) return old ? snapInfo(old) : null;
      const snap: StoredSnapshot = { at: new Date().toISOString(), rows };
      t.objectStore(META).put(snap, `snap:${label}`);
      await done(t);
      return snapInfo(snap);
    } finally { db.close(); }
  }
  async snapshotInfo(label: string): Promise<SnapshotInfo | null> {
    const db = await open();
    try { const s = await req(db.transaction(META).objectStore(META).get(`snap:${label}`)) as StoredSnapshot | undefined; return s ? snapInfo(s) : null; } finally { db.close(); }
  }
  /** The copy, decrypted into a workspace document (nothing on the device changes). */
  async loadSnapshot(label: string, arrays: readonly string[]): Promise<Record<string, unknown> | null> {
    const db = await open();
    let s: StoredSnapshot | undefined;
    try { s = await req(db.transaction(META).objectStore(META).get(`snap:${label}`)) as StoredSnapshot | undefined; } finally { db.close(); }
    if (!s) return null;
    const map = new Map<string, string>();
    for (const r of s.rows) map.set(r.id, JSON.stringify(await decryptRecord(this.key, r)));
    return fromRecords(map, arrays);
  }
  async dropSnapshot(label: string): Promise<void> {
    const db = await open();
    try { const t = db.transaction(META, "readwrite"); t.objectStore(META).delete(`snap:${label}`); await done(t); } finally { db.close(); }
  }

  async outboxCount(): Promise<number> {
    const db = await open();
    try { return await req(db.transaction(OUTBOX).objectStore(OUTBOX).count()); } finally { db.close(); }
  }
}

/** Remove every local NORTH store this app controls (records, outbox, key metadata). */
export async function destroyVault(): Promise<void> {
  await new Promise<void>((ok, fail) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = () => ok(); r.onerror = () => fail(r.error); r.onblocked = () => ok(); });
}
