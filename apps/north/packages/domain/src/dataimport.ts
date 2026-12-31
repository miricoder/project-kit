/**
 * Slice 155 (FEAT-DS-001 PBI-5): bring a NORTH data package into this workspace.
 * Pure. `planImport` says what would change (new records, same records, conflicts by id);
 * `applyImport` merges (each collection keeps mine or takes the package on a conflict) or replaces.
 * Fields that belong to this device (sync link, assistant, name, demo flag) are never taken from a package.
 */
import { collectionLabel, titleOf } from "./dataexport.ts";

type Rec = Record<string, unknown>;
type Doc = Rec;

/** Never read from a package: this device's own settings and secrets. */
const DEVICE_ONLY = new Set(["cloud", "assistant", "updatedAt", "createdAt", "schemaVersion", "demo", "name"]);
const MAX_LIST = 5;

export type ImportMode = "merge" | "replace";
export type ConflictChoice = "mine" | "package";
export interface ImportCollection {
  key: string; label: string;
  incoming: number; added: number; same: number; conflicts: number; current: number;
  /** A few conflicting records, so the owner sees what differs. */
  examples: Array<{ id: string; mine: string; package: string }>;
}
export interface ImportPlan {
  collections: ImportCollection[];
  totals: { incoming: number; added: number; same: number; conflicts: number; current: number };
  /** True when this workspace already holds data, so the owner chooses merge or replace. */
  hasData: boolean;
}

const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter((x): x is Rec => !!x && typeof x === "object" && !Array.isArray(x)) : []);
const idOf = (r: Rec): string | null => (typeof r.id === "string" && r.id ? r.id : typeof r.id === "number" ? String(r.id) : null);
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Rec)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}
const keysOf = (current: Doc, incoming: Doc) =>
  [...new Set([...Object.keys(incoming)])].filter((k) => !DEVICE_ONLY.has(k) && Array.isArray(incoming[k]) && (current[k] === undefined || Array.isArray(current[k])));

/** Checks that a package's data can go into this workspace. Returns a reason, or null when it can. */
export function checkImport(incoming: unknown): string | null {
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return "The data inside is not in NORTH's format.";
  const d = incoming as Doc;
  if (d.schemaVersion !== 1) return "This package is from a version of NORTH that this one can't read.";
  const lists = Object.entries(d).filter(([k, v]) => !DEVICE_ONLY.has(k) && Array.isArray(v));
  if (!lists.length) return "This package holds no records.";
  for (const [k, v] of lists) if ((v as unknown[]).some((x) => !x || typeof x !== "object" || Array.isArray(x))) return `The ${collectionLabel(k).toLowerCase()} in this package are damaged.`;
  return null;
}

export function planImport(current: Doc, incoming: Doc): ImportPlan {
  const out: ImportCollection[] = [];
  for (const key of keysOf(current, incoming)) {
    const mine = recs(current[key]), theirs = recs(incoming[key]);
    const byId = new Map<string, Rec>();
    for (const r of mine) { const id = idOf(r); if (id) byId.set(id, r); }
    let added = 0, same = 0, conflicts = 0;
    const examples: ImportCollection["examples"] = [];
    for (const r of theirs) {
      const id = idOf(r), m = id ? byId.get(id) : undefined;
      if (!m) added++;
      else if (canon(m) === canon(r)) same++;
      else { conflicts++; if (examples.length < MAX_LIST) examples.push({ id: id!, mine: titleOf(m), package: titleOf(r) }); }
    }
    if (theirs.length) out.push({ key, label: collectionLabel(key), incoming: theirs.length, added, same, conflicts, current: mine.length, examples });
  }
  const sum = (f: keyof ImportPlan["totals"]) => out.reduce((n, c) => n + c[f], 0);
  // A brand-new workspace only holds its starter accounts: that is not data the owner would want to merge with.
  const hasData = Object.entries(current).some(([k, v]) => !DEVICE_ONLY.has(k) && k !== "accounts" && Array.isArray(v) && v.length > 0);
  return { collections: out, totals: { incoming: sum("incoming"), added: sum("added"), same: sum("same"), conflicts: sum("conflicts"), current: sum("current") }, hasData };
}

/**
 * Merge: records only in the package are added; on a conflict each collection keeps mine (default) or takes the package.
 * Replace: every collection the package holds is replaced by the package's; collections it lacks are emptied.
 * Either way this device's own fields stay as they are.
 */
export function applyImport<T extends Doc>(current: T, incoming: Doc, mode: ImportMode, choices: Record<string, ConflictChoice> = {}): T {
  const next: Doc = { ...current };
  if (mode === "replace") {
    for (const [k, v] of Object.entries(current)) if (!DEVICE_ONLY.has(k) && Array.isArray(v)) next[k] = [];
    for (const k of keysOf(current, incoming)) next[k] = recs(incoming[k]).map((r) => ({ ...r }));
    return next as T;
  }
  for (const key of keysOf(current, incoming)) {
    const mine = recs(current[key]), theirs = recs(incoming[key]);
    const take = choices[key] === "package";
    const fromPkg = new Map<string, Rec>();
    for (const r of theirs) { const id = idOf(r); if (id) fromPkg.set(id, r); }
    const seen = new Set<string>();
    const merged = mine.map((m) => { const id = idOf(m); if (!id) return m; seen.add(id); const p = fromPkg.get(id); return p && take ? { ...p } : m; });
    for (const r of theirs) { const id = idOf(r); if (id && seen.has(id)) continue; if (id) seen.add(id); merged.push({ ...r }); }
    next[key] = merged;
  }
  return next as T;
}

/**
 * After mapping, the result must still be a workspace NORTH can draw: every transaction has postings,
 * and every posting names an account that exists. Returns a reason, or null when it is sound.
 */
export function checkMapped(next: Doc): string | null {
  const accounts = new Set(recs(next.accounts).map(idOf).filter(Boolean) as string[]);
  for (const t of recs(next.transactions)) {
    const p = t.postings;
    if (!Array.isArray(p) || !p.length) return `Transaction “${titleOf(t)}” in the package has no amounts, so nothing was imported.`;
    for (const x of p) if (!x || typeof x !== "object" || !accounts.has(String((x as Rec).accountId)) || typeof (x as Rec).amountMinor !== "number") return `Transaction “${titleOf(t)}” in the package points at an account that is not there, so nothing was imported.`;
  }
  return null;
}

/** One line for the audit log and the success message. */
export function importSummary(plan: ImportPlan, mode: ImportMode): string {
  const t = plan.totals;
  return mode === "replace" ? `Replaced with ${t.incoming} records from the package` : `Added ${t.added} records, ${t.conflicts} conflicts, ${t.same} already here`;
}
