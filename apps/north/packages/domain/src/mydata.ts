/**
 * Slices 97–99: the owner's data on this device, explained. Names each kind of stored record,
 * gives each record a title and a day, and works out what a keep-or-remove by date would take
 * out, with everything needed to put it back (undo). Pure: the app applies the result.
 */
import { costDay } from "./plancosts.ts";
import type { PlanItem } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import type { Goal } from "./goals.ts";
import type { Transaction } from "./ledger.ts";
import type { Presence } from "./schengen.ts";
import type { AssistantEntry, AssistantKeep } from "./assistantlog.ts";

/** Human names for the vault's collections (record ids are "<collection>/<id>"; single values are "doc/<key>"). */
export const DATA_KIND_LABEL: Record<string, string> = {
  planItems: "Plans", windows: "Windows", goals: "Goals and habits", transactions: "Transactions", accounts: "Accounts",
  rules: "Recurring income and bills", trips: "Trips", presence: "Schengen stays", modules: "Custom modules", planPages: "Plan pages",
  routines: "Day routine", incomeStreams: "Income types", dayCosts: "Expenses outside windows", stayReplies: "Schengen stay answers", cardPayments: "Card payments", borderCounts: "Border counts",
  "doc/assistant": "Assistant notes", "doc/dayBudget": "Daily spending limit", "doc/moneyAsk": "Money answers (cards, found income)", "doc/timeMoney": "Time as money (hourly value, budgets)", "doc/cloud": "Sync and email link (this device only)",
  "doc/lastImport": "Last file import", "doc/name": "Workspace name", "doc/currency": "Currency", "doc/livingPerDayMinor": "Daily living cost",
  "doc/updatedAt": "Last saved time", "doc/schemaVersion": "Data format version", "doc/demo": "Demo flag",
};
/** The kind a record id belongs to: its collection, or "doc/<key>" for a single value. */
export const kindOf = (recordId: string): string => (recordId.startsWith("doc/") ? recordId : recordId.slice(0, recordId.indexOf("/")));
export const kindLabel = (kind: string): string => DATA_KIND_LABEL[kind] ?? (kind.startsWith("doc/") ? `Setting: ${kind.slice(4)}` : kind);

export interface KindSize { kind: string; label: string; count: number; bytes: number }
/** Records and stored bytes per kind, biggest first. */
export function sizeByKind(records: readonly { id: string; bytes: number }[]): KindSize[] {
  const m = new Map<string, KindSize>();
  for (const r of records) {
    const k = kindOf(r.id);
    const cur = m.get(k) ?? { kind: k, label: kindLabel(k), count: 0, bytes: 0 };
    cur.count++; cur.bytes += r.bytes; m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => b.bytes - a.bytes || a.label.localeCompare(b.label));
}
/** "812 B", "4.2 KB", "1.3 MB". */
export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

/** Secrets never shown on screen, even to the owner (the key is used, not displayed). */
const SECRET = new Set(["key", "emailPass", "token", "csrf", "password", "passphrase"]);
export function redact(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, SECRET.has(k) && typeof x === "string" ? "•••• (hidden)" : redact(x)]));
  return v;
}

// ------------------------------------------------------------------ keep or remove by date (slice 99)
export type CleanKind = "plans" | "windows" | "costs" | "transactions" | "goals" | "presence" | "assistant";
export const CLEAN_KINDS: Array<{ kind: CleanKind; label: string; dated: string }> = [
  { kind: "plans", label: "Plans", dated: "the plan's day (or the day it was added)" },
  { kind: "windows", label: "Windows", dated: "the window's day" },
  { kind: "costs", label: "Plan costs", dated: "the cost's day; the plan stays" },
  { kind: "transactions", label: "Transactions", dated: "the transaction date" },
  { kind: "goals", label: "Goals and habits", dated: "the goal's last day (or the day it was added)" },
  { kind: "presence", label: "Schengen stays", dated: "the stay's last day" },
  { kind: "assistant", label: "Assistant notes", dated: "when the note was made" },
];
export const planDay = (i: Pick<PlanItem, "due" | "createdAt">) => i.due ?? i.createdAt.slice(0, 10);
export const goalDay = (g: Pick<Goal, "to" | "from" | "createdAt">) => g.to ?? g.from ?? g.createdAt.slice(0, 10);

export interface CleanData {
  planItems?: PlanItem[]; windows?: TimeWindow[]; goals?: Goal[]; transactions: Transaction[]; presence: Presence[];
  assistant?: { keep: AssistantKeep; log: AssistantEntry[] };
}
export interface CleanRequest {
  kinds: readonly CleanKind[];
  /** Inclusive plain dates; an empty `from` means from the very start, an empty `to` means with no end. */
  from: string; to: string;
  /** "remove": take out what falls in the period. "keep": keep only that, take out the rest. */
  mode: "remove" | "keep";
  /** Records dated today or later are only taken out when this is true. */
  includeToday: boolean;
  today: string;
}
export interface CleanResult {
  counts: Partial<Record<CleanKind, number>>;
  total: number;
  /** Records left alone only because they are dated today or later. */
  heldToday: number;
  /** The new values for the parts that change (apply as one patch; the old values are the undo). */
  patch: Partial<CleanData>;
  /** A short line per kind, for the preview. */
  samples: Partial<Record<CleanKind, string[]>>;
}

/** Work out what a keep-or-remove takes out. Links stay whole: a removed plan leaves its windows, a removed window frees its plans, a removed goal unlinks its plans. */
export function planClean(d: CleanData, r: CleanRequest): CleanResult {
  const inside = (day: string) => (!r.from || day >= r.from) && (!r.to || day <= r.to);
  let heldToday = 0;
  const out = (day: string) => {
    const hit = r.mode === "remove" ? inside(day) : !inside(day);
    if (!hit) return false;
    if (!r.includeToday && day >= r.today) { heldToday++; return false; }
    return true;
  };
  const on = new Set(r.kinds);
  const counts: Partial<Record<CleanKind, number>> = {};
  const samples: Partial<Record<CleanKind, string[]>> = {};
  const note = (k: CleanKind, line: string) => { counts[k] = (counts[k] ?? 0) + 1; const s = (samples[k] ??= []); if (s.length < 3) s.push(line); };
  const patch: Partial<CleanData> = {};

  let plans = d.planItems ?? [];
  let windows = d.windows ?? [];
  const goneGoals = new Set<string>();
  if (on.has("goals") && d.goals) {
    const keep = d.goals.filter((g) => { const x = out(goalDay(g)); if (x) { goneGoals.add(g.id); note("goals", `${goalDay(g)} · ${g.name}`); } return !x; });
    if (goneGoals.size) patch.goals = keep;
  }
  const gonePlans = new Set<string>();
  if (on.has("plans")) plans = plans.filter((i) => { const x = out(planDay(i)); if (x) { gonePlans.add(i.id); note("plans", `${planDay(i)} · ${i.text.slice(0, 60)}`); } return !x; });
  const goneWindows = new Set<string>();
  if (on.has("windows")) windows = windows.filter((w) => { const x = out(w.date); if (x) { goneWindows.add(w.id); note("windows", `${w.date} · ${w.title}`); } return !x; });
  let costsCut = false;
  if (on.has("costs")) plans = plans.map((i) => {
    if (!i.costs?.length) return i;
    const keep = i.costs.filter((c) => { const x = out(costDay(i, c)); if (x) note("costs", `${costDay(i, c)} · ${c.text} (${i.text.slice(0, 30)})`); return !x; });
    if (keep.length === i.costs.length) return i;
    costsCut = true;
    return { ...i, costs: keep };
  });
  // Fix 2026-12-24: costs kept on rest windows go by the same period.
  let winCostsCut = false;
  if (on.has("costs")) windows = windows.map((w) => {
    if (!w.costs?.length) return w;
    const day = w.start.slice(0, 10), x = out(day);
    if (!x) return w;
    for (const c of w.costs) note("costs", `${day} · ${c.text} (${w.title.slice(0, 30)})`);
    costsCut = true; winCostsCut = true;
    const { costs: _c, ...rest } = w; return rest as typeof w;
  });
  if (gonePlans.size || goneWindows.size || goneGoals.size || costsCut) {
    plans = plans.map((i) => {
      let n = i;
      if (n.windowId && goneWindows.has(n.windowId)) { const { windowId: _w, ...rest } = n; n = rest as PlanItem; }
      if (n.goalId && goneGoals.has(n.goalId)) { const { goalId: _g, ...rest } = n; n = rest as PlanItem; }
      return n;
    });
    if (gonePlans.size) windows = windows.map((w) => (w.itemIds.some((id) => gonePlans.has(id)) ? { ...w, itemIds: w.itemIds.filter((id) => !gonePlans.has(id)) } : w));
    patch.planItems = plans;
    if (gonePlans.size || goneWindows.size || winCostsCut) patch.windows = windows;
  }
  if (on.has("transactions")) {
    const keep = d.transactions.filter((t) => { const x = out(t.date); if (x) note("transactions", `${t.date} · ${t.payee ?? t.category ?? t.type}`); return !x; });
    if (keep.length !== d.transactions.length) patch.transactions = keep;
  }
  if (on.has("presence")) {
    const keep = d.presence.filter((p) => { const x = out(p.to); if (x) note("presence", `${p.from} to ${p.to} · ${p.zone}`); return !x; });
    if (keep.length !== d.presence.length) patch.presence = keep;
  }
  if (on.has("assistant") && d.assistant) {
    const keep = d.assistant.log.filter((e) => { const x = out(e.at.slice(0, 10)); if (x) note("assistant", `${e.at.slice(0, 10)} · ${e.job}`); return !x; });
    if (keep.length !== d.assistant.log.length) patch.assistant = { ...d.assistant, log: keep };
  }
  const total = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  return { counts, total, heldToday, patch, samples };
}
