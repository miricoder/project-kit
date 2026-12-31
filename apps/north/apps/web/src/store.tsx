import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { validateModule, validateRecord, type CustomModule, type LegacyPreview, type ModuleDraft, type Transaction, type Trip } from "@north/domain";
import { demoWorkspace, emptyWorkspace, type Workspace } from "@north/test-fixtures";
import { Vault, vaultExists, destroyVault, type EncryptedRecord, type SnapshotInfo, type VaultInspect } from "@north/storage";
import { api, ApiError, applyRecord, eraseEverything, linkDevice, resolveConflict, signIn, syncOnce, type Link, type Receipt } from "./sync.ts";
import { todayISO, nowISO } from "./time.ts";

export type Action =
  | { type: "load"; ws: Workspace | null }
  | { type: "init"; demo: boolean }
  | { type: "add-transaction"; txn: Transaction }
  | { type: "delete-transaction"; id: string }
  | { type: "toggle-rule"; id: string }
  | { type: "toggle-trip-optional"; id: string }
  | { type: "set-stay-checkout"; tripId: string; stayId: string; checkOut: string }
  | { type: "set-living"; minor: number }
  | { type: "add-module"; module: CustomModule }
  | { type: "add-module-record"; moduleId: string; record: Record<string, string | number | boolean> }
  | { type: "delete-module"; id: string }
  | { type: "set-transactions"; transactions: Transaction[] }
  | { type: "import-legacy"; preview: LegacyPreview }
  | { type: "replace-workspace"; ws: Workspace }
  | { type: "remote"; ws: Workspace }
  | { type: "patch"; patch: Partial<Pick<Workspace, "accounts" | "transactions" | "rules" | "trips" | "presence" | "name" | "lastImport" | "planItems" | "planPages" | "goals" | "windows" | "routines" | "incomeStreams" | "dayCosts" | "stayReplies" | "cardPayments" | "borderCounts" | "moneyAsk" | "timeMoney" | "dayBudget" | "cloud" | "assistant">> }
  | { type: "reset" }
  /** Slice 109: the walkthrough's sample workspace (memory only; never saved or synced). */
  | { type: "tour-set"; ws: Workspace | null };

interface State { ws: Workspace | null; loaded: boolean }
export type Phase = "loading" | "setup" | "locked" | "ready";
const ARRAYS = ["accounts", "transactions", "rules", "trips", "presence", "modules", "planItems", "planPages", "goals", "windows", "routines", "incomeStreams", "dayCosts", "stayReplies", "cardPayments", "borderCounts"] as const;

function touch(ws: Workspace): Workspace { return { ...ws, updatedAt: nowISO() }; }
function mapTrip(ws: Workspace, id: string, f: (t: Trip) => Trip): Workspace {
  return touch({ ...ws, trips: ws.trips.map((t) => (t.id === id ? f(t) : t)) });
}

function reducer(state: State, a: Action): State {
  if (a.type === "load") return { ws: a.ws, loaded: true };
  if (a.type === "init") return { ...state, ws: a.demo ? demoWorkspace(todayISO(), nowISO()) : emptyWorkspace(nowISO()) };
  if (a.type === "reset") return { ws: null, loaded: false };
  if (a.type === "tour-set") return { ws: a.ws, loaded: a.ws !== null };
  const ws = state.ws;
  if (!ws) return state;
  switch (a.type) {
    case "add-transaction": return { ...state, ws: touch({ ...ws, transactions: [...ws.transactions, a.txn] }) };
    case "delete-transaction": return { ...state, ws: touch({ ...ws, transactions: ws.transactions.filter((t) => t.id !== a.id) }) };
    case "toggle-rule": return { ...state, ws: touch({ ...ws, rules: ws.rules.map((r) => r.id === a.id ? { ...r, status: r.status === "paused" ? "active" : "paused" } : r) }) };
    case "toggle-trip-optional": return { ...state, ws: mapTrip(ws, a.id, (t) => ({ ...t, optional: !t.optional })) };
    case "set-stay-checkout": return { ...state, ws: mapTrip(ws, a.tripId, (t) => ({ ...t, stays: t.stays.map((s) => s.id === a.stayId ? { ...s, checkOut: a.checkOut } : s) })) };
    case "set-living": return { ...state, ws: touch({ ...ws, livingPerDayMinor: a.minor }) };
    case "add-module": return { ...state, ws: touch({ ...ws, modules: [...ws.modules, a.module] }) };
    case "add-module-record": return { ...state, ws: touch({ ...ws, modules: ws.modules.map((m) => m.id === a.moduleId ? { ...m, records: [...m.records, a.record] } : m) }) };
    case "replace-workspace": return { ...state, ws: touch(a.ws) };
    case "remote": return { ...state, ws: a.ws };
    case "patch": return { ...state, ws: touch({ ...ws, ...a.patch }) };
    case "set-transactions": return { ...state, ws: touch({ ...ws, transactions: a.transactions }) };
    case "import-legacy": {
      const ids = new Set(ws.presence.map((p) => p.id));
      return { ...state, ws: touch({ ...ws,
        rules: [...ws.rules, ...a.preview.rules.filter((r) => !ws.rules.some((x) => x.id === r.id))],
        trips: [...ws.trips, ...a.preview.trips.filter((t) => !ws.trips.some((x) => x.id === t.id))],
        presence: [...ws.presence, ...a.preview.presence.filter((p) => !p.id || !ids.has(p.id)).map((p, i) => ({ ...p, id: p.id ?? `v8:hist:${i}` }))],
      }) };
    }
    case "delete-module": return { ...state, ws: touch({ ...ws, modules: ws.modules.filter((m) => m.id !== a.id) }) };
  }
}

export type SafetyCopy = "before-r1" | "before-restore";
export const BEFORE_R1: SafetyCopy = "before-r1";
interface Ctx {
  ws: Workspace | null; loaded: boolean; dispatch: (a: Action) => void; phase: Phase;
  online: boolean; savedAt: string | null; saveError: string | null; queued: number;
  createVault: (passphrase: string, demo: boolean) => Promise<string | null>;
  unlock: (passphrase: string) => Promise<string | null>;
  lock: () => void;
  createModule: (d: ModuleDraft) => string[] | null;
  addModuleRecord: (m: CustomModule, input: Record<string, unknown>) => string[] | null;
  wipeLocal: () => Promise<void>;
  /** Slice 154: true when this is the passphrase that unlocks this device's vault (Kill The Data asks for it). */
  checkPassphrase: (passphrase: string) => Promise<boolean>;
  /** Slice 97–98: what the encrypted vault on this device holds, and one record as stored. */
  inspectVault: () => Promise<VaultInspect | null>;
  storedRecord: (id: string) => Promise<(EncryptedRecord & { ver?: number }) | null>;
  /** Slice 104: the copy of this device's data from before Release 1, and the copy taken just before a restore. */
  safety: {
    info: () => Promise<{ before: SnapshotInfo | null; undo: SnapshotInfo | null }>;
    restore: (label: SafetyCopy) => Promise<string | null>;
    /** Slice 153: copy today's data on this device before a switch, so it can be undone with restore("before-restore"). */
    keep: () => Promise<boolean>;
    drop: (label: SafetyCopy) => Promise<void>;
  };
  server: { link: Link | null; syncing: boolean; error: string | null; count: number };
  signInServer: (token: string) => Promise<string | null>;
  serverHasData: () => Promise<boolean>;
  linkThisDevice: (choice: "server" | "merge") => Promise<string | null>;
  syncNow: () => Promise<void>;
  resolve: (recordId: string, keep: "mine" | "theirs") => Promise<void>;
  eraseAll: (token: string) => Promise<string | null>;
  receipt: Receipt | null; clearReceipt: () => void; notice: string | null;
  /** Whether a NORTH API answers at this address (false on static hosting such as Vercel today). */
  serverAvailable: boolean;
  /**
   * Slice 109: the walkthrough. While a sample workspace is shown, `ws` and `dispatch` are the sample's, held in memory
   * only: the encrypted vault, device sync and the server keep the owner's own data, untouched.
   */
  tour: { active: boolean; start: (ws: Workspace) => void; stop: () => void };
}
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { ws: null, loaded: false });
  const [sample, sampleDispatch] = useReducer(reducer, { ws: null, loaded: false });
  const touring = sample.ws !== null;
  const touringRef = useRef(false);
  touringRef.current = touring;
  const [phase, setPhase] = useState<Phase>("loading");
  const vault = useRef<Vault | null>(null);
  const fresh = useRef(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [queued, setQueued] = useState(0);
  const remoteSkip = useRef<string[] | "all" | null>(null);
  const wsRef = useRef<Workspace | null>(null);
  wsRef.current = state.ws;
  const [link, setLinkState] = useState<Link | null>(null);
  const linkRef = useRef<Link | null>(null);
  const setLink = (l: Link | null) => { linkRef.current = l; setLinkState(l); };
  const [syncing, setSyncing] = useState(false);
  const [syncCount, setSyncCount] = useState(0);
  const syncingRef = useRef(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The NORTH API marks the page it serves; static hosting (Vercel) does not. No request is made to find out.
  const serverAvailable = typeof document !== "undefined" && document.querySelector('meta[name="north-server"]') !== null;

  useEffect(() => {
    // Slice 4 kept an unencrypted store named "north"; remove it so no plaintext copy lingers.
    try { indexedDB.deleteDatabase("north"); } catch { /* not present */ }
    vaultExists().then((exists) => setPhase(exists ? "locked" : "setup")).catch(() => setPhase("setup"));
  }, []);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener("online", on); addEventListener("offline", off);
    return () => { removeEventListener("online", on); removeEventListener("offline", off); };
  }, []);
  useEffect(() => {
    const v = vault.current;
    if (phase !== "ready" || !state.ws || !v) return;
    const first = fresh.current; fresh.current = false;
    const skip = remoteSkip.current; remoteSkip.current = null;
    const doc = state.ws as unknown as Record<string, unknown>;
    (first || skip === "all" ? v.save(doc, { queue: false }) : v.save(doc, { skip: new Set(skip ?? []) }))
      .then(() => v.outboxCount()).then((n) => { setQueued(n); setSavedAt(nowISO()); setSaveError(null); })
      .catch((e: unknown) => setSaveError(e instanceof Error ? e.message : "could not save locally"));
  }, [state.ws, phase]);

  const createVault = useCallback(async (passphrase: string, demo: boolean) => {
    try {
      vault.current = await Vault.create(passphrase);
      fresh.current = true;
      dispatch({ type: "load", ws: null }); dispatch({ type: "init", demo }); setPhase("ready");
      return null;
    } catch (e) { return e instanceof Error ? e.message : "Could not create the local vault"; }
  }, []);
  const unlock = useCallback(async (passphrase: string) => {
    const v = await Vault.unlock(passphrase);
    if (!v) return "That passphrase did not unlock this device's workspace.";
    const doc = await v.load(ARRAYS);
    // Slice 104: keep this device's data exactly as it was before Release 1 (taken once, never overwritten).
    await v.takeSnapshot(BEFORE_R1, "keep").catch(() => null);
    vault.current = v;
    dispatch({ type: "load", ws: doc && (doc as unknown as Workspace).schemaVersion === 1 ? (doc as unknown as Workspace) : null });
    setQueued(await v.outboxCount());
    setLink(await v.loadLink<Link>().catch(() => null));
    setPhase("ready");
    return null;
  }, []);
  const lock = useCallback(() => { sampleDispatch({ type: "tour-set", ws: null }); vault.current = null; setLink(null); dispatch({ type: "reset" }); setPhase("locked"); }, []);

  const createModule = useCallback((d: ModuleDraft) => {
    const v = validateModule(d);
    if (!v.ok) return v.errors;
    dispatch({ type: "add-module", module: { ...v.value, id: crypto.randomUUID(), records: [], createdAt: nowISO() } });
    return null;
  }, []);
  const addModuleRecord = useCallback((m: CustomModule, input: Record<string, unknown>) => {
    const v = validateRecord(m, input);
    if (!v.ok) return v.errors;
    dispatch({ type: "add-module-record", moduleId: m.id, record: v.value });
    return null;
  }, []);
  const wipeLocal = useCallback(async () => { if (touringRef.current) return; vault.current = null; setLink(null); await destroyVault(); dispatch({ type: "reset" }); setQueued(0); setPhase("setup"); }, []);

  // ---- Private server
  const checkPassphrase = useCallback(async (p: string) => !!p && !!(await Vault.unlock(p).catch(() => null)), []);
  const inspectVault = useCallback(async () => (vault.current ? vault.current.inspect() : null), []);
  const storedRecord = useCallback(async (id: string) => (vault.current ? vault.current.stored(id) : null), []);
  const safety = useMemo<Ctx["safety"]>(() => ({
    info: async () => { const v = vault.current; return v ? { before: await v.snapshotInfo(BEFORE_R1), undo: await v.snapshotInfo("before-restore") } : { before: null, undo: null }; },
    restore: async (label) => {
      if (touringRef.current) return "Not during the walkthrough.";
      const v = vault.current;
      if (!v) return "NORTH is locked.";
      const doc = await v.loadSnapshot(label, ARRAYS);
      if (!doc || (doc as unknown as Workspace).schemaVersion !== 1) return "That copy could not be read.";
      // Restoring is itself undoable: today's data is copied first.
      await v.takeSnapshot("before-restore", "replace");
      dispatch({ type: "replace-workspace", ws: doc as unknown as Workspace });
      return null;
    },
    drop: async (label) => { await vault.current?.dropSnapshot(label); },
    keep: async () => { const v = vault.current; if (!v || touringRef.current) return false; return !!(await v.takeSnapshot("before-restore", "replace").catch(() => null)); },
  }), []);
  const saveLink = useCallback(async (l: Link) => { await vault.current?.saveLink(l); setLink(l); }, []);
  const applyRemote = useCallback((ws: Workspace, records: string[] | "all") => { remoteSkip.current = records; dispatch({ type: "remote", ws }); }, []);
  const handleError = useCallback(async (e: unknown) => {
    const err = e instanceof ApiError ? e : new ApiError(0, "OFFLINE");
    if (err.code === "STALE_EPOCH") {
      setNotice("Your NORTH workspace was erased on the server, so this device's copy has been cleared too.");
      await wipeLocal();
      return;
    }
    setServerError(err.status === 401 ? "Signed out of the server — sign in again." : err.status === 0 ? "Server not reachable — changes wait on this device." : `Sync failed (${err.code}).`);
  }, [wipeLocal]);
  const syncNow = useCallback(async () => {
    const v = vault.current, l = linkRef.current;
    if (!v || !l?.linked || syncingRef.current) return;
    syncingRef.current = true; setSyncing(true);
    try {
      await syncOnce({ vault: v, getWs: () => wsRef.current, applyRemote, link: l, saveLink });
      setServerError(null);
    } catch (e) { await handleError(e); }
    finally {
      if (vault.current) setQueued(await vault.current.outboxCount());
      syncingRef.current = false; setSyncing(false); setSyncCount((n) => n + 1);
    }
  }, [applyRemote, saveLink, handleError]);
  const signInServer = useCallback(async (token: string) => {
    try {
      const csrf = await signIn(token);
      const l: Link = linkRef.current ? { ...linkRef.current, csrf } : { origin: location.origin, csrf, linked: false, epoch: 0, cursor: "0", versions: {}, conflicts: [] };
      await saveLink(l); setServerError(null);
      return null;
    } catch (e) {
      const err = e as ApiError;
      return err.status === 401 ? "That token was not accepted." : err.status === 429 ? "Too many attempts — wait a minute and try again." : "The server could not be reached.";
    }
  }, [saveLink]);
  const serverHasData = useCallback(async () => {
    const l = linkRef.current;
    if (!l) return false;
    const b = await api<{ records: number }>(l.csrf, "GET", "/v1/bootstrap");
    return b.records > 0;
  }, []);
  const linkThisDevice = useCallback(async (choice: "server" | "merge") => {
    const v = vault.current, l = linkRef.current;
    if (!v || !l) return "Sign in first.";
    try {
      const linked = await linkDevice({ vault: v, getWs: () => wsRef.current, applyRemote, saveLink, csrf: l.csrf }, choice);
      setLink(linked);
      await new Promise((r) => setTimeout(r, 50));
      await syncNow();
      return null;
    } catch (e) { await handleError(e); return "Linking failed."; }
  }, [applyRemote, saveLink, syncNow, handleError]);
  const resolve = useCallback(async (recordId: string, keep: "mine" | "theirs") => {
    const l = linkRef.current, v = vault.current, ws = wsRef.current;
    if (!l || !v || !ws) return;
    const r = resolveConflict(l, recordId, keep);
    if (r.theirs) {
      applyRemote(applyRecord(ws, recordId, r.theirs.data as Record<string, unknown> | null), [recordId]);
      const ops = (await v.pendingOps()).filter((o) => o.entityId === recordId).map((o) => o.opId);
      await v.removeOps(ops);
    }
    await saveLink(r.link);
    setQueued(await v.outboxCount());
  }, [applyRemote, saveLink]);
  const eraseAll = useCallback(async (token: string) => {
    if (touringRef.current) return "Not during the walkthrough.";
    const l = linkRef.current;
    if (!l) return "Sign in first.";
    try {
      const r = await eraseEverything(l.csrf, token);
      setReceipt(r);
      await wipeLocal();
      return null;
    } catch (e) {
      const err = e as ApiError;
      return err.status === 401 ? "That token was not accepted, so nothing was erased." : err.status === 400 ? "Type DELETE NORTH exactly." : "The server could not be reached; nothing was erased.";
    }
  }, [wipeLocal]);

  // Sync automatically: shortly after local changes, when the network returns, and every minute.
  useEffect(() => {
    if (!link?.linked || !online || phase !== "ready") return;
    const t = setTimeout(() => void syncNow(), 1500);
    return () => clearTimeout(t);
  }, [queued, online, link?.linked, phase, syncNow]);
  useEffect(() => {
    if (!link?.linked || phase !== "ready") return;
    const t = setInterval(() => { if (navigator.onLine) void syncNow(); }, 60_000);
    return () => clearInterval(t);
  }, [link?.linked, phase, syncNow]);

  const tour = useMemo<Ctx["tour"]>(() => ({ active: touring, start: (ws) => sampleDispatch({ type: "tour-set", ws }), stop: () => sampleDispatch({ type: "tour-set", ws: null }) }), [touring]);
  const value = useMemo<Ctx>(() => ({ ...(touring ? sample : state), dispatch: touring ? sampleDispatch : dispatch, tour, phase, online, savedAt, saveError, queued, createVault, unlock, lock, createModule, addModuleRecord, wipeLocal, checkPassphrase, inspectVault, storedRecord, safety,
    server: { link, syncing, error: serverError, count: syncCount }, signInServer, serverHasData, linkThisDevice, syncNow, resolve, eraseAll,
    receipt, clearReceipt: () => setReceipt(null), notice, serverAvailable }),
    [state, sample, touring, tour, phase, online, savedAt, saveError, queued, createVault, unlock, lock, createModule, addModuleRecord, wipeLocal, checkPassphrase, inspectVault, storedRecord, safety,
      link, syncing, syncCount, serverError, signInServer, serverHasData, linkThisDevice, syncNow, resolve, eraseAll, receipt, notice]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("StoreProvider missing");
  return c;
}
