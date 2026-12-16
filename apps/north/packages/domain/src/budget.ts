/**
 * Slice 66: a window's days and budget. A window over several days lists each day with its own tasks
 * (plans in the window due that day) and, when the window has a budget, its own cost lines. Lines with
 * no day belong to the whole window (a race ticket, gear). Amounts are in the currency as typed.
 */
import { addDays } from "./plaindate.ts";
import type { PlanItem } from "./plan.ts";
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
  /** Typed by the owner, or an estimate waiting for approval (a later slice). */
  source: "you" | "estimate";
  at: string;
}
export interface WindowBudget { on: boolean; lines: CostLine[] }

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
export const costSum = (lines: readonly CostLine[]) => lines.reduce((s, l) => s + l.amount, 0);
export const budgetTotal = (w: Pick<TimeWindow, "budget">) => costSum(w.budget?.lines ?? []);
/** A cost line from what was typed, or null when the text is empty or the amount is not a number above 0. */
export function costLine(id: string, at: string, text: string, amount: string | number, kind: CostKind, day?: string): CostLine | null {
  const n = typeof amount === "number" ? amount : Number(String(amount).replace(/[^0-9.]/g, ""));
  if (!text.trim() || !String(amount).trim() || String(amount).includes("-") || !Number.isFinite(n) || n <= 0) return null;
  return { id, kind, text: text.trim().slice(0, 120), amount: Math.round(n * 100) / 100, ...(day ? { day } : {}), source: "you", at };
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
