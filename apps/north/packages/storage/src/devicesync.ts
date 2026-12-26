/**
 * Device sync through NORTH's server (slice 34, ADR-0021). The whole workspace is compressed and
 * encrypted on the device (AES-256-GCM, key from the NORTH key by PBKDF2) before it leaves; the
 * server and Upstash only hold ciphertext and a revision number. Devices merge record by record
 * with a three-way merge against what they last synced, so edits on two devices both survive.
 */
type Doc = Record<string, unknown>;
type Rec = { id: string };

/** Collections merged record by record. Anything else at the top level is merged as a whole value. */
export const SYNC_COLLECTIONS = ["accounts", "transactions", "rules", "trips", "presence", "modules", "planItems", "planPages", "goals", "windows", "routines", "incomeStreams", "dayCosts"] as const;
/** Per-device settings that never sync. */
const LOCAL_ONLY = new Set(["cloud", "updatedAt", "assistant"]);

function fnv(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ c, 2246822519) >>> 0; }
  return h1.toString(36) + h2.toString(36);
}
/** Canonical JSON: object keys sorted, so the same record hashes the same on every device. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().filter((k) => (v as Doc)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon((v as Doc)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

export type SyncHashes = Record<string, string>;
/** One short hash per record ("planItems/abc") and per top-level value ("doc/name"). */
export function syncHashes(ws: Doc): SyncHashes {
  const out: SyncHashes = {};
  for (const [k, v] of Object.entries(ws)) {
    if (LOCAL_ONLY.has(k) || v === undefined) continue;
    if ((SYNC_COLLECTIONS as readonly string[]).includes(k) && Array.isArray(v)) for (const r of v as Rec[]) out[`${k}/${r.id}`] = fnv(canon(r));
    else out[`doc/${k}`] = fnv(canon(v));
  }
  return out;
}

/**
 * Three-way merge. For each record: changed on one side only → that side; changed on both → this
 * device's (the newest action); deleted on one side and untouched on the other → deleted; deleted on
 * one side but edited on the other → the edit is kept. With no base (first link) it is a union.
 */
export function mergeWorkspaces<T extends Doc>(local: T, remote: Doc, base: SyncHashes): { merged: T; changed: boolean } {
  const L = syncHashes(local), R = syncHashes(remote);
  const pick = (key: string, inLocal: boolean, inRemote: boolean): "local" | "remote" | "drop" => {
    const b = base[key], l = L[key], r = R[key];
    if (inLocal && inRemote) return l === r || r === b ? "local" : l === b ? "remote" : "local";
    if (inLocal) return b !== undefined && l === b ? "drop" : "local";
    if (inRemote) return b !== undefined && r === b ? "drop" : "remote";
    return "drop";
  };
  const merged: Doc = {};
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    if (LOCAL_ONLY.has(k)) { if (k in local) merged[k] = local[k]; continue; }
    if ((SYNC_COLLECTIONS as readonly string[]).includes(k)) {
      const lr = new Map(((local[k] as Rec[] | undefined) ?? []).map((r) => [r.id, r] as const));
      const rr = new Map(((remote[k] as Rec[] | undefined) ?? []).map((r) => [r.id, r] as const));
      const out: Rec[] = [];
      for (const id of new Set([...rr.keys(), ...lr.keys()])) {
        const p = pick(`${k}/${id}`, lr.has(id), rr.has(id));
        if (p !== "drop") out.push(p === "local" ? lr.get(id)! : rr.get(id)!);
      }
      if (k in local || k in remote) merged[k] = out;
    } else {
      const p = pick(`doc/${k}`, k in local, k in remote);
      if (p !== "drop") merged[k] = p === "local" ? local[k] : remote[k];
    }
  }
  return { merged: merged as T, changed: canon(syncable(merged)) !== canon(syncable(local)) };
}

export function syncable(ws: Doc): Doc {
  return Object.fromEntries(Object.entries(ws).filter(([k]) => !LOCAL_ONLY.has(k)));
}

const enc = new TextEncoder(), dec = new TextDecoder();
async function syncKey(northKey: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", enc.encode(northKey), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("north-device-sync-v1"), iterations: 210_000 }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream)).arrayBuffer());
}
const toB64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** "v1." + base64(iv ‖ AES-GCM(gzip(JSON))). */
export async function sealWorkspace(ws: Doc, northKey: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const packed = await pipe(enc.encode(JSON.stringify(syncable(ws))), new CompressionStream("gzip"));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await syncKey(northKey), packed as BufferSource));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return "v1." + toB64(out);
}
export async function openWorkspace(blob: string, northKey: string): Promise<Doc> {
  if (!blob.startsWith("v1.")) throw new Error("unknown sync format");
  const raw = fromB64(blob.slice(3));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.subarray(0, 12) }, await syncKey(northKey), raw.subarray(12));
  return JSON.parse(dec.decode(await pipe(new Uint8Array(plain), new DecompressionStream("gzip")))) as Doc;
}
