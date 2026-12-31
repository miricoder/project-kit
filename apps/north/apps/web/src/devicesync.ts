import { useEffect, useRef, useSyncExternalStore } from "react";
import { mergeWorkspaces, openWorkspace, sealWorkspace, syncHashes, SYNC_COLLECTIONS, type SyncHashes } from "@north/storage";
import type { Workspace } from "@north/test-fixtures";
import { cloudCall } from "./cloud.ts";

/**
 * Keeps this device's workspace in step with the encrypted copy on NORTH's server (slice 34,
 * ADR-0021): pull → three-way merge → push on top of the revision seen. Runs when NORTH opens or
 * comes back to the screen, every 30 seconds while it is on screen, and shortly after each change.
 * A device takes part once it is linked (ws.cloud.syncId); wiping the device unlinks it.
 */
export interface SyncState { busy: boolean; at: string | null; from: string | null; error: string | null; rev: number }
let state: SyncState = { busy: false, at: null, from: null, error: null, rev: 0 };
const listeners = new Set<() => void>();
const set = (p: Partial<SyncState>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };
/** Slice 153: the sync state right now, for code that runs right after a round. */
export const syncNow = (): SyncState => state;
export const useSyncState = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sync still works this session */ } },
};
const keys = (id: string) => ({ rev: `north.sync.${id}.rev`, base: `north.sync.${id}.base` });
const same = (a: SyncHashes, b: SyncHashes) => { const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]); };
const count = (ws: Record<string, unknown>) => SYNC_COLLECTIONS.reduce((n, c) => n + (((ws[c] as unknown[] | undefined) ?? []).length), 0);
export const deviceName = () => (/iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Android/.test(navigator.userAgent) ? "Android" : /Mac/.test(navigator.userAgent) ? "Mac" : /Windows/.test(navigator.userAgent) ? "Windows PC" : "a browser");

type Apply = (ws: Workspace) => void;
let running = false, again = false;

/** One round. `getWs` reads the newest workspace; `apply` puts a merged one in place. */
export async function syncOnce(getWs: () => Workspace | null, apply: Apply): Promise<void> {
  if (running) { again = true; return; }
  running = true; set({ busy: true });
  try {
    for (let round = 0; round < 3; round++) {
      again = false;
      const ws = getWs(), key = ws?.cloud?.key, id = ws?.cloud?.syncId;
      if (!ws || !key || !id) return;
      const k = keys(id);
      const rev = Number(ls.get(k.rev) ?? 0);
      let base: SyncHashes = JSON.parse(ls.get(k.base) ?? "{}");
      const pull = await cloudCall<{ rev: number; unchanged?: boolean; blob?: string | null; at?: string; device?: string }>(key, `sync/pull?rev=${rev}`);
      if (!pull.ok) { set({ error: pull.data.error ?? "Sync could not reach NORTH's server." }); return; }
      let current: Workspace = ws;
      let remoteHashes: SyncHashes | null = null;
      if (!pull.data.unchanged && pull.data.blob) {
        const remote = await openWorkspace(pull.data.blob, key);
        // A device that lost its data must not delete everything everywhere: treat it as new.
        if (count(ws as unknown as Record<string, unknown>) === 0 && count(remote) > 0) base = {};
        const { merged, changed } = mergeWorkspaces(ws as unknown as Record<string, unknown>, remote, base);
        if (changed) { current = merged as unknown as Workspace; apply(current); }
        remoteHashes = syncHashes(remote);
        set({ from: pull.data.device ?? null, at: pull.data.at ?? null });
      }
      const now = syncHashes(current as unknown as Record<string, unknown>);
      const needPush = remoteHashes ? !same(now, remoteHashes) : (pull.data.rev === 0 || !same(now, base));
      if (!needPush) { ls.set(k.rev, String(pull.data.rev)); ls.set(k.base, JSON.stringify(now)); set({ rev: pull.data.rev, error: null }); if (!again) return; continue; }
      const push = await cloudCall<{ rev?: number }>(key, "sync/push", { ifRev: pull.data.rev, blob: await sealWorkspace(current as unknown as Record<string, unknown>, key), device: deviceName() });
      if (push.status === 409) continue; // another device synced first: merge again
      if (!push.ok) { set({ error: push.data.error ?? "Sync could not upload this device's changes." }); return; }
      ls.set(k.rev, String(push.data.rev)); ls.set(k.base, JSON.stringify(now));
      set({ rev: push.data.rev ?? 0, at: new Date().toISOString(), from: deviceName(), error: null });
      if (!again) return;
    }
  } catch (e) {
    set({ error: e instanceof Error && /decrypt|operation/i.test(e.message + e.name) ? "The synced copy was made with a different NORTH key." : "Sync hit a problem; it will try again." });
  } finally { running = false; set({ busy: false }); }
}

/** Link this device. "replace" takes the synced copy; "merge" combines both; "upload" starts from this device. */
export async function linkDevice(ws: Workspace, choice: "replace" | "merge" | "upload", apply: Apply): Promise<string | null> {
  const key = ws.cloud?.key;
  if (!key) return "Sign this device in first.";
  const id = crypto.randomUUID();
  const k = keys(id);
  if (choice === "replace") {
    const pull = await cloudCall<{ rev: number; blob?: string | null }>(key, "sync/pull");
    if (!pull.ok || !pull.data.blob) return pull.data.error ?? "There is no synced copy yet.";
    let remote: Record<string, unknown>;
    try { remote = await openWorkspace(pull.data.blob, key); } catch { return "The synced copy was made with a different NORTH key."; }
    ls.set(k.rev, String(pull.data.rev)); ls.set(k.base, JSON.stringify(syncHashes(remote)));
    apply({ ...(remote as unknown as Workspace), cloud: { ...ws.cloud!, syncId: id } });
    return null;
  }
  ls.set(k.rev, "0"); ls.set(k.base, "{}");
  apply({ ...ws, cloud: { ...ws.cloud!, syncId: id } });
  return null;
}

export async function remoteCopy(key: string): Promise<{ exists: boolean; at: string | null; device: string | null } | null> {
  const r = await cloudCall<{ rev: number; blob?: string | null; at?: string; device?: string }>(key, "sync/pull");
  return r.ok ? { exists: !!r.data.blob, at: r.data.at ?? null, device: r.data.device ?? null } : null;
}

export function useDeviceSync(ws: Workspace | null, apply: Apply) {
  const ref = useRef(ws); ref.current = ws;
  const applyRef = useRef(apply); applyRef.current = apply;
  const linked = !!(ws?.cloud?.key && ws.cloud.syncId);
  const run = () => void syncOnce(() => ref.current, (w) => applyRef.current(w));
  useEffect(() => {
    if (!linked) return;
    run();
    const t = setInterval(() => { if (document.visibilityState === "visible") run(); }, 30_000);
    const vis = () => { if (document.visibilityState === "visible") run(); };
    document.addEventListener("visibilitychange", vis); addEventListener("online", run);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); removeEventListener("online", run); };
  }, [linked, ws?.cloud?.syncId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!linked) return;
    const t = setTimeout(run, 2500);
    return () => clearTimeout(t);
  }, [ws]); // eslint-disable-line react-hooks/exhaustive-deps
}
