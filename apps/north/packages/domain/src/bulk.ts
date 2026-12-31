/**
 * Slice 151 (FEAT-PLAN-002 PBI-1, PBI-2, PBI-7): act on many plans at once, split what is left of a plan, make a plan
 * repeat, and move focus with the keyboard. Pure: each returns the next windows and plans; the view keeps the
 * previous ones for Undo.
 */
import type { PlanItem, PlanStatus, Repeat } from "./plan.ts";
import { movePlans, statusOf, windowOrder, withStatus } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import { assignToWindow } from "./windows.ts";
import { guessCostKind, PLAN_COSTS_MAX, type PlanCost } from "./plancosts.ts";
import { workedMin } from "./focus.ts";

export interface BulkChange {
  status?: PlanStatus;
  /** A planned cost added to each: a fixed amount, or an amount per hour of the plan's planned length. */
  cost?: { amountMinor: number; per: "each" | "hour" };
  /** Reschedule: a new day, and optionally a start and end ("HH:MM"). The plan leaves its window. */
  date?: string; start?: string; end?: string;
  /** Move into this window (its day comes with it). */
  windowId?: string;
}

const toMin = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const STATUS_WORD: Record<PlanStatus, string> = { committed: "planned", in_progress: "in progress", waiting: "waiting", done: "done", tbd: "to be decided" };

/** What is wrong with a change, or null. Nothing to change is wrong too. */
export function bulkProblem(c: BulkChange, count: number): string | null {
  if (count === 0) return "Select at least one plan.";
  if ((c.start || c.end) && !c.date) return "Pick a day for the new time.";
  if (!c.status && !c.cost && !c.date && !c.windowId) return "Choose what to change.";
  if (c.cost && !(Number.isFinite(c.cost.amountMinor) && c.cost.amountMinor > 0)) return "A cost is more than $0.";
  if (c.date && c.windowId) return "Reschedule to a day or move to a window, not both.";
  if (c.date && !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return "Pick a day.";
  if ((c.start && !HHMM.test(c.start)) || (c.end && !HHMM.test(c.end))) return "Times are HH:MM.";
  if (c.end && !c.start) return "Give a start time with the end time.";
  if (c.start && c.end && toMin(c.end) <= toMin(c.start)) return "The end is after the start.";
  return null;
}

/** The cost one plan gets: per hour uses its planned length (none planned: no cost for it). */
export function costFor(i: Pick<PlanItem, "durationMin">, c: NonNullable<BulkChange["cost"]>): number {
  if (c.per === "each") return Math.round(c.amountMinor);
  return i.durationMin ? Math.round((c.amountMinor * i.durationMin) / 60) : 0;
}

/** Apply one change to the selected plans. Returns the next state and a line saying what happened. */
export function bulkApply(windows: readonly TimeWindow[], items: readonly PlanItem[], ids: readonly string[], c: BulkChange, at: string, newId: () => string): { windows: TimeWindow[]; items: PlanItem[]; text: string } {
  const set = new Set(ids);
  let ws = [...windows], its = [...items];
  const parts: string[] = [];
  const n = ids.length, plans = `${n} plan${n === 1 ? "" : "s"}`;
  if (c.status) {
    its = its.map((i) => (set.has(i.id) && statusOf(i) !== c.status ? withStatus(i, c.status!, at) : i));
    parts.push(c.status === "done" ? "done" : `set to ${STATUS_WORD[c.status]}`);
  }
  if (c.cost) {
    let added = 0;
    const cost = c.cost;
    its = its.map((i) => {
      if (!set.has(i.id)) return i;
      const amt = costFor(i, cost);
      if (amt <= 0 || (i.costs?.length ?? 0) >= PLAN_COSTS_MAX) return i;
      added++;
      const pc: PlanCost = { id: newId(), text: i.text.slice(0, 80), amountMinor: amt, kind: guessCostKind(i.text), status: "planned", at: at.slice(0, 16),
        ...(cost.per === "hour" ? { note: `$${(cost.amountMinor / 100).toFixed(2)} an hour × ${i.durationMin} min` } : {}) };
      return { ...i, costs: [...(i.costs ?? []), pc] };
    });
    parts.push(added === n ? "cost added" : `cost added to ${added}${cost.per === "hour" ? " (the others have no planned length)" : ""}`);
  }
  if (c.windowId) {
    for (const id of ids) { const r = assignToWindow(ws, its, id, c.windowId); ws = r.windows; its = r.items; }
    const w = ws.find((x) => x.id === c.windowId);
    parts.push(`moved to ${w?.title ?? "the window"}`);
  }
  if (c.date) {
    const date = c.date;
    ws = ws.map((w) => ({ ...w, itemIds: w.itemIds.filter((x) => !set.has(x)) }));
    its = movePlans(its, ids, date).map((i) => {
      if (!set.has(i.id)) return i;
      const { windowId: _w, ...rest } = i;
      if (!c.start) return rest;
      const len = c.end ? toMin(c.end) - toMin(c.start) : rest.durationMin;
      const { time: _t, ...noTime } = rest;
      return { ...noTime, start: c.start, ...(c.end ? { time: c.end } : {}), ...(len ? { durationMin: len } : {}) };
    });
    parts.push(`rescheduled to ${date}${c.start ? ` ${c.start}${c.end ? `–${c.end}` : ""}` : ""}`);
  }
  return { windows: ws, items: its, text: `${plans} ${parts.join(", ")}.` };
}

/** Delete the selected plans: out of their windows and gone. */
export function bulkDelete(windows: readonly TimeWindow[], items: readonly PlanItem[], ids: readonly string[]): { windows: TimeWindow[]; items: PlanItem[]; text: string } {
  const set = new Set(ids);
  return { windows: windows.map((w) => ({ ...w, itemIds: w.itemIds.filter((x) => !set.has(x)) })), items: items.filter((i) => !set.has(i.id)),
    text: `${ids.length} plan${ids.length === 1 ? "" : "s"} deleted.` };
}

/**
 * Split remaining time: the plan keeps the time worked (its planned length becomes that) and a new plan right after
 * it in the same window holds the rest. Only for an open plan with a planned length, time worked and time left.
 */
export function canSplit(i: PlanItem, now: string): boolean {
  if (statusOf(i) === "done" || !i.durationMin) return false;
  const w = workedMin(i, now);
  return w > 0 && w < i.durationMin;
}
export function splitRemaining(windows: readonly TimeWindow[], items: readonly PlanItem[], id: string, now: string, newId: string): { windows: TimeWindow[]; items: PlanItem[]; text: string } | null {
  const i = items.find((x) => x.id === id);
  if (!i || !canSplit(i, now)) return null;
  const worked = workedMin(i, now), left = i.durationMin! - worked;
  const nextText = /\(rest\)$/.test(i.text) ? i.text : `${i.text.slice(0, 1190)} (rest)`;
  const next: PlanItem = {
    id: newId, kind: i.kind, text: nextText, durationMin: left, status: "committed", done: false, createdAt: now.slice(0, 16),
    ...(i.due ? { due: i.due } : {}), ...(i.windowId ? { windowId: i.windowId } : {}), ...(i.priority ? { priority: i.priority } : {}),
    ...(i.category ? { category: i.category } : {}), ...(i.timeKind ? { timeKind: i.timeKind } : {}), ...(i.mult !== undefined ? { mult: i.mult } : {}),
    ...(i.goalId ? { goalId: i.goalId } : {}),
  };
  // Keep the order the window shows now and put the rest right after the plan: rank that window's plans in order.
  const win = i.windowId ? windows.find((w) => w.id === i.windowId) : undefined;
  const order = win ? windowOrder(items.filter((x) => x.windowId === win.id && !x.dropped)).map((x) => x.id) : [];
  const rankOf = new Map<string, number>(); order.forEach((x, k) => rankOf.set(x, (k + 1) * 10));
  const myRank = rankOf.get(id) ?? (i.rank ?? 0);
  if (win) next.rank = myRank + 5;
  const its = items.flatMap((x) => {
    const r = rankOf.has(x.id) ? { rank: rankOf.get(x.id)! } : {};
    return x.id === id ? [{ ...x, ...r, durationMin: worked }, next] : [rankOf.has(x.id) ? { ...x, ...r } : x];
  });
  const ws = windows.map((w) => (w.itemIds.includes(id) ? { ...w, itemIds: w.itemIds.flatMap((x) => (x === id ? [x, newId] : [x])) } : w));
  return { windows: ws, items: its, text: `${i.text.length > 30 ? `${i.text.slice(0, 29)}…` : i.text}: ${worked} min kept, ${left} min in a new plan.` };
}

/** Convert to recurring: the plan repeats; when it is done the next one is added by itself. */
export function makeRecurring(items: readonly PlanItem[], id: string, repeat: Repeat): PlanItem[] {
  return items.map((i) => {
    if (i.id !== id) return i;
    const { repeatNext: _n, ...rest } = i;
    return { ...rest, repeat };
  });
}

/** J/K (or arrows) move focus down/up a list of plan ids; the ends stay put. */
export function nextFocus(ids: readonly string[], current: string | null, dir: 1 | -1): string | null {
  if (!ids.length) return null;
  const k = current ? ids.indexOf(current) : -1;
  if (k < 0) return dir === 1 ? ids[0]! : ids[ids.length - 1]!;
  return ids[Math.min(ids.length - 1, Math.max(0, k + dir))]!;
}
