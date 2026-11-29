import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import { validateModule, validateRecord, type CustomModule, type ModuleDraft, type Transaction, type Trip } from "@north/domain";
import { demoWorkspace, emptyWorkspace, type Workspace } from "@north/test-fixtures";
import { loadWorkspace, saveWorkspace, clearWorkspace } from "./persist.ts";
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
  | { type: "reset" };

interface State { ws: Workspace | null; loaded: boolean }

function touch(ws: Workspace): Workspace { return { ...ws, updatedAt: nowISO() }; }
function mapTrip(ws: Workspace, id: string, f: (t: Trip) => Trip): Workspace {
  return touch({ ...ws, trips: ws.trips.map((t) => (t.id === id ? f(t) : t)) });
}

function reducer(state: State, a: Action): State {
  if (a.type === "load") return { ws: a.ws, loaded: true };
  if (a.type === "init") return { ...state, ws: a.demo ? demoWorkspace(todayISO(), nowISO()) : emptyWorkspace(nowISO()) };
  if (a.type === "reset") return { ...state, ws: null };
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
    case "delete-module": return { ...state, ws: touch({ ...ws, modules: ws.modules.filter((m) => m.id !== a.id) }) };
  }
}

interface Ctx {
  ws: Workspace | null; loaded: boolean; dispatch: (a: Action) => void;
  online: boolean; savedAt: string | null; saveError: string | null;
  createModule: (d: ModuleDraft) => string[] | null;
  addModuleRecord: (m: CustomModule, input: Record<string, unknown>) => string[] | null;
  wipeLocal: () => Promise<void>;
}
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { ws: null, loaded: false });
  const [online, setOnline] = useState(() => navigator.onLine);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => { loadWorkspace().then((ws) => dispatch({ type: "load", ws })).catch(() => dispatch({ type: "load", ws: null })); }, []);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener("online", on); addEventListener("offline", off);
    return () => { removeEventListener("online", on); removeEventListener("offline", off); };
  }, []);
  useEffect(() => {
    if (!state.loaded || !state.ws) return;
    saveWorkspace(state.ws).then(() => { setSavedAt(nowISO()); setSaveError(null); })
      .catch((e: unknown) => setSaveError(e instanceof Error ? e.message : "could not save locally"));
  }, [state.ws, state.loaded]);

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
  const wipeLocal = useCallback(async () => { await clearWorkspace(); dispatch({ type: "reset" }); }, []);

  const value = useMemo<Ctx>(() => ({ ...state, dispatch, online, savedAt, saveError, createModule, addModuleRecord, wipeLocal }),
    [state, online, savedAt, saveError, createModule, addModuleRecord, wipeLocal]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("StoreProvider missing");
  return c;
}
