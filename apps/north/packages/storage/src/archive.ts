/**
 * Portable encrypted backup (.north): versioned JSON, AES-256-GCM over the whole payload with
 * the header as additional data (so editing the header, KDF or ciphertext is detected), and a
 * manifest of counts and per-collection SHA-256 hashes verified on restore (spec §07).
 */
import { deriveKey, KDF_ITERATIONS, newSalt } from "./crypto.ts";

export const ARCHIVE_FORMAT = "north-archive";
export const ARCHIVE_VERSION = 1;
export const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
const COLLECTIONS = ["accounts", "transactions", "rules", "trips", "presence", "modules"] as const;
/** Merged on restore as well (plans and goals); not in the manifest, so backups made before they existed still verify. */
const MERGED = [...COLLECTIONS, "planItems", "planPages", "goals", "windows", "routines", "incomeStreams", "dayCosts"] as const;
type Doc = Record<string, unknown> & { [K in (typeof COLLECTIONS)[number]]?: Array<{ id: string }> };
export interface Manifest { formatVersion: number; engineVersion: string; createdAt: string; counts: Record<string, number>; hashes: Record<string, string>; currency: string }
export type ArchiveRead = { ok: true; manifest: Manifest; data: Doc } | { ok: false; reason: string };

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u: Uint8Array) => { let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function sha256(s: string) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))].map((x) => x.toString(16).padStart(2, "0")).join(""); }
async function manifestFor(doc: Doc, engineVersion: string, createdAt: string): Promise<Manifest> {
  const counts: Record<string, number> = {}, hashes: Record<string, string> = {};
  for (const c of COLLECTIONS) { const v = (doc[c] ?? []) as unknown[]; counts[c] = v.length; hashes[c] = await sha256(JSON.stringify(v)); }
  return { formatVersion: ARCHIVE_VERSION, engineVersion, createdAt, counts, hashes, currency: String(doc.currency ?? "USD") };
}

export async function createArchive(doc: Doc, passphrase: string, o: { engineVersion: string }): Promise<Uint8Array> {
  if (passphrase.length < 10) throw new Error("Use a backup passphrase of at least 10 characters");
  const header = { format: ARCHIVE_FORMAT, formatVersion: ARCHIVE_VERSION, kdf: { name: "PBKDF2-SHA256", salt: newSalt(), iterations: KDF_ITERATIONS } };
  const key = await deriveKey(passphrase, header.kdf.salt, header.kdf.iterations);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = { manifest: await manifestFor(doc, o.engineVersion, new Date().toISOString()), data: doc };
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(JSON.stringify(header)) }, key, enc.encode(JSON.stringify(payload)));
  return enc.encode(JSON.stringify({ ...header, iv: b64(iv), ct: b64(new Uint8Array(ct)) }));
}

export async function readArchive(bytes: Uint8Array, passphrase: string): Promise<ArchiveRead> {
  if (bytes.length > MAX_ARCHIVE_BYTES) return { ok: false, reason: "Archive is too large" };
  let outer: Record<string, unknown>;
  try { outer = JSON.parse(dec.decode(bytes)); } catch { return { ok: false, reason: "Not a NORTH archive (unreadable or corrupt)" }; }
  if (outer.format === ARCHIVE_FORMAT && typeof outer.formatVersion === "number" && outer.formatVersion > ARCHIVE_VERSION)
    return { ok: false, reason: "Archive was made by a newer NORTH; update NORTH to read it" };
  const kdf = outer.kdf as { name?: unknown; salt?: unknown; iterations?: unknown } | undefined;
  if (outer.format !== ARCHIVE_FORMAT || outer.formatVersion !== ARCHIVE_VERSION || !kdf || kdf.name !== "PBKDF2-SHA256" || typeof kdf.salt !== "string"
    || typeof kdf.iterations !== "number" || kdf.iterations < KDF_ITERATIONS || typeof outer.iv !== "string" || typeof outer.ct !== "string")
    return { ok: false, reason: "Unsupported or corrupt archive header" };
  const header = { format: outer.format, formatVersion: outer.formatVersion, kdf: { name: kdf.name, salt: kdf.salt, iterations: kdf.iterations } };
  let payload: { manifest: Manifest; data: Doc };
  try {
    const key = await deriveKey(passphrase, kdf.salt, kdf.iterations);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(outer.iv), additionalData: enc.encode(JSON.stringify(header)) }, key, unb64(outer.ct));
    payload = JSON.parse(dec.decode(pt));
  } catch { return { ok: false, reason: "Wrong passphrase or corrupt/tampered archive" }; }
  const data = payload?.data;
  if (!data || typeof data !== "object" || (data as { schemaVersion?: unknown }).schemaVersion !== 1) return { ok: false, reason: "Archive data has an unknown schema" };
  for (const c of COLLECTIONS) {
    const v = data[c];
    if (v !== undefined && (!Array.isArray(v) || v.some((x) => !x || typeof x !== "object" || typeof (x as { id?: unknown }).id !== "string"))) return { ok: false, reason: `Archive collection ${c} is malformed` };
  }
  const check = await manifestFor(data, payload.manifest?.engineVersion ?? "", payload.manifest?.createdAt ?? "");
  if (JSON.stringify(check.counts) !== JSON.stringify(payload.manifest?.counts) || JSON.stringify(check.hashes) !== JSON.stringify(payload.manifest?.hashes))
    return { ok: false, reason: "Archive manifest does not match its contents" };
  return { ok: true, manifest: payload.manifest, data };
}

/** Never touches the live workspace without an explicit mode and a successful pre-restore backup. */
export async function restoreWorkspace<T extends Doc>(live: T | null, archive: { ok: true; data: Doc }, o: { mode: "merge" | "replace"; backup: () => Promise<unknown> }): Promise<T> {
  if (o.mode !== "merge" && o.mode !== "replace") throw new Error("Choose merge or replace before restoring");
  if (live) { try { await o.backup(); } catch (e) { throw new Error(`Pre-restore backup failed; nothing was changed (${(e as Error).message})`); } }
  const incoming = structuredClone(archive.data) as T;
  if (!live || o.mode === "replace") return incoming;
  const out = structuredClone(live) as Record<string, unknown>;
  for (const c of MERGED) {
    const have = new Map(((out[c] ?? []) as Array<{ id: string }>).map((x) => [x.id, x]));
    for (const item of (incoming[c] ?? []) as Array<{ id: string }>) if (!have.has(item.id)) have.set(item.id, item); // live wins on the same id
    out[c] = [...have.values()];
  }
  return out as T;
}
