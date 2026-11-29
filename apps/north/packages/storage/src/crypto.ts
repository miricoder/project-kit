/**
 * Per-record AES-256-GCM with a key derived from the local passphrase (ADR-0009).
 * The CryptoKey is non-extractable and lives only in memory; nothing here touches localStorage.
 */
export const KDF_ITERATIONS = 600_000;
export const KDF_HASH = "SHA-256";
export interface KeyMeta { salt: string; iterations: number; check: EncryptedRecord }
export interface EncryptedRecord { id: string; v: number; iv: string; ct: string }

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u: Uint8Array): string => { let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const newSalt = (): string => b64(crypto.getRandomValues(new Uint8Array(16)));

export async function deriveKey(passphrase: string, salt: string, iterations = KDF_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: unb64(salt), iterations, hash: KDF_HASH }, base,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

const aad = (id: string, v: number) => enc.encode(`north|${id}|${v}`);

export async function encryptRecord(key: CryptoKey, id: string, v: number, value: unknown): Promise<EncryptedRecord> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(id, v) }, key, enc.encode(JSON.stringify(value)));
  return { id, v, iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

export async function decryptRecord<T = unknown>(key: CryptoKey, r: EncryptedRecord): Promise<T> {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(r.iv), additionalData: aad(r.id, r.v) }, key, unb64(r.ct));
  return JSON.parse(dec.decode(pt)) as T;
}

const CHECK = "north-vault-check";
export async function createKey(passphrase: string): Promise<{ key: CryptoKey; meta: KeyMeta }> {
  if (passphrase.length < 10) throw new Error("Use a passphrase of at least 10 characters");
  const salt = newSalt();
  const key = await deriveKey(passphrase, salt);
  return { key, meta: { salt, iterations: KDF_ITERATIONS, check: await encryptRecord(key, CHECK, 1, CHECK) } };
}
/** Returns the key when the passphrase is right, null otherwise (never throws on a wrong one). */
export async function openKey(passphrase: string, meta: KeyMeta): Promise<CryptoKey | null> {
  const key = await deriveKey(passphrase, meta.salt, meta.iterations);
  try { return (await decryptRecord(key, meta.check)) === CHECK ? key : null; } catch { return null; }
}

/** Keys whose serialized value changed (put) or disappeared (del). */
export function diffRecords(prev: Map<string, string>, next: Map<string, string>): { put: string[]; del: string[] } {
  const put = [...next].filter(([k, v]) => prev.get(k) !== v).map(([k]) => k);
  const del = [...prev.keys()].filter((k) => !next.has(k));
  return { put, del };
}
