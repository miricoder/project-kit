import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { validateModule, validateRecord, type CustomModule, type LegacyPreview, type ModuleDraft, type Transaction, type Trip } from "@north/domain";
import { demoWorkspace, emptyWorkspace, type Workspace } from "@north/test-fixtures";
import { Vault, vaultExists, destroyVault } from "@north/storage";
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
  | { type: "patch"; patch: Partial<Pick<Workspace, "accounts" | "transactions" | "rules" | "trips" | "presence">> }
  | { type: "reset" };

interface State { ws: Workspace | null; loaded: boolean }
export type Phase = "loading" | "setup" | "locked" | "ready";
const ARRAYS = ["accounts", "transactions", "rules", "trips", "presence", "modules"] as const;

function touch(ws: Workspace): Workspace { return { ...ws, updatedAt: nowISO() }; }
function mapTrip(ws: Workspace, id: string, f: (t: Trip) => Trip): Workspace {
  return touch({ ...ws, trips: ws.trips.map((t) => (t.id === id ? f(t) : t)) });
}

function reducer(state: State, a: Action): State {
  if (a.type === "load") return { ws: a.ws, loaded: true };
  if (a.type === "init") return { ...state, ws: a.demo ? demoWorkspace(todayISO(), nowISO()) : emptyWorkspace(nowISO()) };
  if (a.type === "reset") return { ws: null, loaded: false };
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

interface Ctx {
  ws: Workspace | null; loaded: boolean; dispatch: (a: Action) => void; phase: Phase;
  online: boolean; savedAt: string | null; saveError: string | null; queued: number;
  createVault: (passphrase: string, demo: boolean) => Promise<string | null>;
  unlock: (passphrase: string) => Promise<string | null>;
  lock: () => void;
  createModule: (d: ModuleDraft) => string[] | null;
  addModuleRecord: (m: CustomModule, input: Record<string, unknown>) => string[] | null;
  wipeLocal: () => Promise<void>;
}
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { ws: null, loaded: false });
  const [phase, setPhase] = useState<Phase>("loading");
  const vault = useRef<Vault | null>(null);
  const fresh = useRef(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [queued, setQueued] = useState(0);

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
    (first ? v.baseline(state.ws as unknown as Record<string, unknown>) : v.save(state.ws as unknown as Record<string, unknown>))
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
    vault.current = v;
    dispatch({ type: "load", ws: doc && (doc as unknown as Workspace).schemaVersion === 1 ? (doc as unknown as Workspace) : null });
    setQueued(await v.outboxCount());
    setPhase("ready");
    return null;
  }, []);
  const lock = useCallback(() => { vault.current = null; dispatch({ type: "reset" }); setPhase("locked"); }, []);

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
  const wipeLocal = useCallback(async () => { vault.current = null; await destroyVault(); dispatch({ type: "reset" }); setQueued(0); setPhase("setup"); }, []);

  const value = useMemo<Ctx>(() => ({ ...state, dispatch, phase, online, savedAt, saveError, queued, createVault, unlock, lock, createModule, addModuleRecord, wipeLocal }),
    [state, phase, online, savedAt, saveError, queued, createVault, unlock, lock, createModule, addModuleRecord, wipeLocal]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("StoreProvider missing");
  return c;
}
