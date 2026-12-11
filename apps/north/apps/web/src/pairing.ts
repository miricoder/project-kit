import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Workspace } from "@north/test-fixtures";
import { cloudCall } from "./cloud.ts";
import { linkDevice, remoteCopy } from "./devicesync.ts";

/**
 * Adding a device without copying keys (slice 35): the phone makes a one-time code, encrypts the
 * NORTH key with it on the phone and leaves the ciphertext on the server for 10 minutes. Opening the
 * link (or typing the code) on the new device fetches it once, decrypts it, signs in and syncs.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const enc = new TextEncoder();
const PENDING = "north.pair";

const normal = (code: string) => code.toUpperCase().replace(/[^A-Z2-9]/g, "");
async function idOf(code: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`north-pair-id:${normal(code)}`)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function keyOf(code: string) {
  const m = await crypto.subtle.importKey("raw", enc.encode(normal(code)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("north-pair-v1"), iterations: 150_000 }, m, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function startPairing(northKey: string): Promise<{ code: string; link: string } | { error: string }> {
  const raw = crypto.getRandomValues(new Uint8Array(10));
  const code = Array.from(raw, (b) => ALPHABET[b % 32]).join("").replace(/^(.{5})/, "$1-");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(code), enc.encode(northKey)));
  const r = await cloudCall(northKey, "pair/start", { id: await idOf(code), sealed: `${b64(iv)}.${b64(ct)}` });
  if (!r.ok) return { error: r.data.error ?? "NORTH's server could not make a code." };
  return { code, link: `${location.origin}/?pair=${code}` };
}

/** Fetches and opens the NORTH key left for this code (works once). */
export async function claimPairing(code: string): Promise<{ key: string } | { error: string }> {
  try {
    const r = await fetch("/n/pair/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: await idOf(code) }), cache: "no-store" });
    const data = (await r.json().catch(() => ({}))) as { sealed?: string; error?: string };
    if (!r.ok || !data.sealed) return { error: data.error ?? "That code did not work." };
    const [iv, ct] = data.sealed.split(".");
    const key = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv!) }, await keyOf(code), unb64(ct!)));
    return { key };
  } catch { return { error: "That code did not work. Make a new one on your phone." }; }
}

/** Signs this device in with the code and joins sync: takes the synced copy if there is one. */
export async function joinWithCode(ws: Workspace, code: string, apply: (w: Workspace) => void): Promise<string | null> {
  const got = await claimPairing(code);
  if ("error" in got) return got.error;
  const check = await cloudCall(got.key, "check", {});
  if (!check.ok) return check.data.error ?? "NORTH's server did not accept the key.";
  const signed: Workspace = { ...ws, cloud: { ...(ws.cloud ?? {}), key: got.key, share: ws.cloud?.share ?? true } };
  const copy = await remoteCopy(got.key);
  return linkDevice(signed, copy?.exists ? "replace" : "upload", apply);
}

// A code that arrived in the link waits here while the owner sets up this device's passphrase.
let status: { state: "idle" | "joining" | "done" | "error"; message: string | null } = { state: "idle", message: null };
const subs = new Set<() => void>();
const setStatus = (s: typeof status) => { status = s; subs.forEach((f) => f()); };
export const usePairStatus = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => status);

export function capturePairLink(): void {
  try {
    const u = new URL(location.href);
    const code = u.searchParams.get("pair");
    if (!code) return;
    sessionStorage.setItem(PENDING, code);
    u.searchParams.delete("pair");
    history.replaceState(null, "", u.pathname + u.search + u.hash);
  } catch { /* the code can still be typed */ }
}
export const pendingPair = () => { try { return sessionStorage.getItem(PENDING); } catch { return null; } };

/** Once this device is unlocked, a waiting code signs it in and syncs it. */
export function usePairLink(ws: Workspace | null, apply: (w: Workspace) => void) {
  const tried = useRef(false);
  useEffect(() => {
    const code = pendingPair();
    if (!ws || !code || tried.current) return;
    tried.current = true;
    try { sessionStorage.removeItem(PENDING); } catch { /* fine */ }
    if (ws.cloud?.key && ws.cloud.syncId) return;
    setStatus({ state: "joining", message: "Adding this device to NORTH…" });
    void joinWithCode(ws, code, apply).then((err) => setStatus(err ? { state: "error", message: err } : { state: "done", message: "This device is signed in and syncing with your phone." }));
  }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps
}
