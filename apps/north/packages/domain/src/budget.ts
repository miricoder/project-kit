/**
 * Slice 66: a window's days and budget. A window over several days lists each day with its own tasks
 * (plans in the window due that day) and, when the window has a budget, its own cost lines. Lines with
 * no day belong to the whole window (a race ticket, gear). Amounts are in the currency as typed.
 */
import { addDays } from "./plaindate.ts";
import type { PlanItem } from "./plan.ts";
import type { Rule } from "./recurrence.ts";
import type { TimeWindow } from "./windows.ts";

export type CostKind = "event" | "flights" | "stay" | "living" | "travel" | "other";
export const COST_KINDS: ReadonlyArray<{ id: CostKind; label: string }> = [
  { id: "event", label: "Event" }, { id: "flights", label: "Flights" }, { id: "stay", label: "Stay" },
  { id: "living", label: "Food & living" }, { id: "travel", label: "Local travel" }, { id: "other", label: "Other" },
];
export interface CostLine {
  id: string; kind: CostKind; text: string; amount: number;
  /** The day it belongs to; none = the whole window. */
  day?: string;
  /** Planned by the owner, an estimate (Claude's price) waiting for approval, or money already spent (slice 70). */
  source: "you" | "estimate" | "spent";
  at: string;
  /** Where an estimate came from (a link or a short note). */
  note?: string;
  /** The date it was paid, for spent lines from an upload (slice 71). */
  paidOn?: string;
}
export interface WindowBudget { on: boolean; lines: CostLine[];
  /** Slice 70: when the owner approved the plan; what is left then counts in the Forecast. */
  approvedAt?: string }

const lastDay = (w: Pick<TimeWindow, "end">) => (w.end.slice(11, 16) === "00:00" ? addDays(w.end.slice(0, 10), -1) : w.end.slice(0, 10));
/** Every day a window covers, first to last. */
export function windowDays(w: Pick<TimeWindow, "start" | "end">): string[] {
  const out: string[] = [], last = lastDay(w);
  for (let d = w.start.slice(0, 10); d <= last && out.length < 3700; d = addDays(d, 1)) out.push(d);
  return out;
}
const live = (i: PlanItem) => !i.dropped && i.kind !== "north";
/** A day's tasks: the window's plans due that day. */
export function dayTasks(w: Pick<TimeWindow, "id">, items: readonly PlanItem[], day: string): PlanItem[] {
  return items.filter((i) => live(i) && i.windowId === w.id && i.due === day);
}
/** The window's plans with no day inside it. */
export function wholeTasks(w: Pick<TimeWindow, "id" | "start" | "end">, items: readonly PlanItem[]): PlanItem[] {
  const first = w.start.slice(0, 10), last = lastDay(w);
  return items.filter((i) => live(i) && i.windowId === w.id && (!i.due || i.due < first || i.due > last));
}
export const dayCosts = (w: Pick<TimeWindow, "budget">, day?: string): CostLine[] => (w.budget?.lines ?? []).filter((l) => (day ? l.day === day : !l.day));
/** The planned amount of some lines (money already spent is not part of the plan). */
export const costSum = (lines: readonly CostLine[]) => lines.reduce((s, l) => s + (l.source === "spent" ? 0 : l.amount), 0);
export const spentSum = (lines: readonly CostLine[]) => lines.reduce((s, l) => s + (l.source === "spent" ? l.amount : 0), 0);
export const budgetTotal = (w: Pick<TimeWindow, "budget">) => costSum(w.budget?.lines ?? []);
/** A cost line from what was typed, or null when the text is empty or the amount is not a number above 0. */
export function costLine(id: string, at: string, text: string, amount: string | number, kind: CostKind, day?: string, source: CostLine["source"] = "you"): CostLine | null {
  const n = typeof amount === "number" ? amount : Number(String(amount).replace(/[^0-9.]/g, ""));
  if (!text.trim() || !String(amount).trim() || String(amount).includes("-") || !Number.isFinite(n) || n <= 0) return null;
  return { id, kind, text: text.trim().slice(0, 120), amount: Math.round(n * 100) / 100, ...(day ? { day } : {}), source, at };
}
export function addCost<W extends Pick<TimeWindow, "budget">>(w: W, line: CostLine): W {
  return { ...w, budget: { on: true, lines: [...(w.budget?.lines ?? []), line] } };
}
export function removeCost<W extends Pick<TimeWindow, "budget">>(w: W, id: string): W {
  return { ...w, budget: { on: w.budget?.on ?? true, lines: (w.budget?.lines ?? []).filter((l) => l.id !== id) } };
}
/** Slice 68: put an edited line (same id) back where it was. */
export function replaceCost<W extends Pick<TimeWindow, "budget">>(w: W, line: CostLine): W {
  return { ...w, budget: { on: w.budget?.on ?? true, lines: (w.budget?.lines ?? []).map((l) => (l.id === line.id ? line : l)) } };
}
export const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 })}`;

// ---------------------------------------------------------------- slice 70: the Budget tab
const r2 = (n: number) => Math.round(n * 100) / 100;
export interface BudgetRow { kind: CostKind; label: string; plan: number; spent: number; left: number; estimate: boolean; first?: string }
/** Plan, spent and left for each kind that has a line, in the order of COST_KINDS, plus the totals. */
export function budgetRows(w: Pick<TimeWindow, "budget">): { rows: BudgetRow[]; total: { plan: number; spent: number; left: number }; estimates: number } {
  const lines = w.budget?.lines ?? [];
  const rows = COST_KINDS.flatMap((k) => {
    const ls = lines.filter((l) => l.kind === k.id);
    if (!ls.length) return [];
    const plan = r2(costSum(ls)), spent = r2(spentSum(ls));
    const days = ls.filter((l) => l.source !== "spent" && l.day).map((l) => l.day!).sort();
    return [{ kind: k.id, label: k.label, plan, spent, left: r2(Math.max(0, plan - spent)), estimate: ls.some((l) => l.source === "estimate"), ...(days[0] ? { first: days[0] } : {}) }];
  });
  const total = rows.reduce((t, x) => ({ plan: r2(t.plan + x.plan), spent: r2(t.spent + x.spent), left: r2(t.left + x.left) }), { plan: 0, spent: 0, left: 0 });
  return { rows, total, estimates: lines.filter((l) => l.source === "estimate").length };
}
/** Approve the plan: estimates become the owner's numbers and what is left counts in the Forecast. */
export function approveBudget<W extends Pick<TimeWindow, "budget">>(w: W, at: string): W {
  const b = w.budget ?? { on: true, lines: [] };
  return { ...w, budget: { ...b, on: true, approvedAt: at, lines: b.lines.map((l) => (l.source === "estimate" ? { ...l, source: "you" as const } : l)) } };
}
export function unapproveBudget<W extends Pick<TimeWindow, "budget">>(w: W): W {
  if (!w.budget) return w;
  const { approvedAt: _a, ...b } = w.budget;
  return { ...w, budget: b };
}
/**
 * Forecast entries for an approved window budget: what is left of each kind, once, on the first day a line
 * of that kind is planned (else the window's first day). In whole cents converted to minor units.
 */
export function windowRules(w: TimeWindow, accountId: string, currency = "USD"): Rule[] {
  if (!w.budget?.on || !w.budget.approvedAt || w.closed) return [];
  return budgetRows(w).rows.filter((x) => x.left > 0).map((x) => ({
    id: `window:${w.id}:${x.kind}`, kind: "expense" as const, amountMinor: Math.round(x.left * 100), currency, accountId,
    schedule: { type: "once" as const, date: x.first ?? w.start.slice(0, 10) }, certainty: "committed" as const,
    category: x.kind === "flights" ? "fare" : x.kind === "stay" ? "lodging" : x.kind === "travel" ? "transport" : x.kind,
    name: `${w.title} · ${x.label}`,
  }));
}
