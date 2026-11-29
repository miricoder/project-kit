/**
 * Local persistence. Slice 4 stores the workspace document in IndexedDB; slice 5 replaces
 * this module with the encrypted record store and outbox (ADR-0009). Synthetic data only
 * exists before slice 5 ships.
 */
import type { Workspace } from "@north/test-fixtures";

const DB = "north", STORE = "kv", KEY = "workspace";

function db(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, fail) => {
    const t = d.transaction(STORE, mode);
    const r = f(t.objectStore(STORE));
    t.oncomplete = () => { d.close(); ok(r.result); };
    t.onerror = () => { d.close(); fail(t.error); };
  });
}
export async function loadWorkspace(): Promise<Workspace | null> {
  const v = await tx<unknown>("readonly", (s) => s.get(KEY));
  return v && typeof v === "object" && (v as Workspace).schemaVersion === 1 ? (v as Workspace) : null;
}
export const saveWorkspace = (ws: Workspace): Promise<IDBValidKey> => tx("readwrite", (s) => s.put(ws, KEY));
export const clearWorkspace = (): Promise<undefined> => tx("readwrite", (s) => s.delete(KEY));
