/**
 * Slice 81: costs on plans (ADR-0019 amendment 42). A plan such as "Eat" or "Work" can carry what it
 * cost (spent) or will cost (planned). Stored once, on the plan; a window's money is the sum of its
 * plans' costs, Timeline adds them up by day, week and month, and Compass counts them in the year.
 */
import type { PlanItem } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";

export const PLAN_COST_KINDS = ["food", "work", "transport", "health", "fun", "shopping", "bills", "other"] as const;
export type PlanCostKind = (typeof PLAN_COST_KINDS)[number];
export const PLAN_COST_LABEL: Record<PlanCostKind, string> = { food: "Food", work: "Work", transport: "Transport", health: "Health", fun: "Fun", shopping: "Shopping", bills: "Bills", other: "Other" };
export interface PlanCost { id: string; text: string; amountMinor: number; kind: PlanCostKind; status: "spent" | "planned"; at: string; note?: string;
  /** Slice 149: the card it was paid with (an account id, `<checking id>:debit`, or "cash"). */
  cardId?: string;
  /** Slice 161: it repeats; the bill it made in Money (a Rule id) and how often. */
  ruleId?: string; repeat?: "weekly" | "every-4-weeks" | "monthly" | "yearly"; payTo?: string }
export const PLAN_COSTS_MAX = 30;

/** The kind a plan's cost most likely is, from the plan's words (Eat → Food, Work → Work). */
export function guessCostKind(text: string): PlanCostKind {
  const t = text.toLowerCase();
  if (/\b(eat|lunch|dinner|breakfast|brunch|food|coffee|cafe|snack|grocer|meal|restaurant)/.test(t)) return "food";
  if (/\b(uber|lyft|taxi|train|bus|metro|flight|fly|drive|gas|fuel|parking|travel|commute)/.test(t)) return "transport";
  if (/\b(gym|run|workout|hyrox|yoga|class|doctor|dentist|health|physio|massage|sauna)/.test(t)) return "health";
  if (/\b(work|office|meeting|client|project|study|course)/.test(t)) return "work";
  if (/\b(shop|buy|order|amazon|store|mall|clothes)/.test(t)) return "shopping";
  if (/\b(bill|rent|pay|insurance|phone|subscription)/.test(t)) return "bills";
  if (/\b(movie|cinema|concert|bar|party|game|museum|show|date)/.test(t)) return "fun";
  return "other";
}

export function newPlanCost(o: { id: string; text: string; amountMinor: number; kind: PlanCostKind; status: "spent" | "planned"; at: string }): PlanCost {
  if (!Number.isSafeInteger(o.amountMinor) || o.amountMinor <= 0) throw new Error("Enter an amount above zero");
  const text = o.text.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80);
  return { id: o.id, text: text || PLAN_COST_LABEL[o.kind], amountMinor: o.amountMinor, kind: o.kind, status: o.status, at: o.at };
}
export function addPlanCost(list: readonly PlanCost[] | undefined, c: PlanCost): PlanCost[] {
  const l = [...(list ?? [])];
  if (l.length >= PLAN_COSTS_MAX) throw new Error(`A plan holds up to ${PLAN_COSTS_MAX} costs`);
  return [...l, c];
}
export const removePlanCost = (list: readonly PlanCost[], id: string) => list.filter((c) => c.id !== id);
/** Planned → spent (what it really cost), or back. */
export const setPlanCostStatus = (list: readonly PlanCost[], id: string, status: "spent" | "planned", amountMinor?: number) =>
  list.map((c) => (c.id === id ? { ...c, status, ...(amountMinor && amountMinor > 0 ? { amountMinor } : {}) } : c));
/** Fix one line: its amount and whether it is spent or still planned (slice 83). */
export function editPlanCost(list: readonly PlanCost[], id: string, o: { amountMinor: number; status: "spent" | "planned" }): PlanCost[] {
  if (!Number.isSafeInteger(o.amountMinor) || o.amountMinor <= 0) throw new Error("Enter an amount above zero");
  return list.map((c) => (c.id === id ? { ...c, amountMinor: o.amountMinor, status: o.status } : c));
}

/**
 * Slice 83 (owner bug 2026-12-18): every line is its own cost. Spent lines are paid; planned lines
 * are still to pay. A plan's cost is both together, so Breakfast $25 planned and Taxi $4.06 spent
 * is $4.06 spent + $25.00 planned = $29.06, never "$4.06 spent of $25.00".
 */
export interface CostSum { spent: number; planned: number; total: number; count: number }
export function planCostSum(i: Pick<PlanItem, "costs">): CostSum {
  const cs = i.costs ?? [];
  const spent = cs.filter((c) => c.status === "spent").reduce((s, c) => s + c.amountMinor, 0);
  const planned = cs.filter((c) => c.status === "planned").reduce((s, c) => s + c.amountMinor, 0);
  return { spent, planned, total: spent + planned, count: cs.length };
}
/** What counts as the plan's cost in totals: every line, spent or still planned. */
export const planCostCounted = (i: Pick<PlanItem, "costs">): number => planCostSum(i).total;

export function sumCosts(items: readonly Pick<PlanItem, "costs">[]): CostSum {
  return items.reduce((a, i) => { const s = planCostSum(i); return { spent: a.spent + s.spent, planned: a.planned + s.planned, total: a.total + s.total, count: a.count + s.count }; }, { spent: 0, planned: 0, total: 0, count: 0 });
}
/** The day a plan's cost belongs to: the plan's day, else the day the cost was logged. */
export const costDay = (i: Pick<PlanItem, "due">, c: Pick<PlanCost, "at">) => i.due ?? c.at.slice(0, 10);

/** Plans with costs from `from` to `to` (inclusive plain dates), for Timeline and Compass. */
export function costsBetween(items: readonly PlanItem[], from: string, to: string): CostSum & { plans: PlanItem[] } {
  const plans = items.filter((i) => !i.dropped && (i.costs?.length ?? 0) > 0 && (() => { const d = costDay(i, i.costs![0]!); return d >= from && d <= to; })());
  return { ...sumCosts(plans), plans };
}

/**
 * Fix 2026-12-24: a rest or time-bank window (a Trader Joe's run, a coffee) can carry its own costs, stored
 * on the window. They count like plan costs: in the daily limit, Timeline and Money. This turns each window
 * with costs into a read-only plan-shaped row so every total that adds up plan costs counts them too.
 */
export function windowCostItems(windows: readonly Pick<TimeWindow, "id" | "title" | "start" | "costs" | "createdAt">[]): PlanItem[] {
  return windows.filter((w) => (w.costs?.length ?? 0) > 0).map((w) => ({
    id: `win-cost:${w.id}`, kind: "task" as const, text: w.title, due: w.start.slice(0, 10), costs: w.costs, windowId: w.id, createdAt: w.createdAt,
  }));
}
/**
 * Slice 114 (owner 2026-12-26): an expense that belongs to a day but to no window or plan, such as a
 * $69 mobile data bill paid today. Kept in its own list and counted like a plan cost on its day.
 */
export interface DayCost extends PlanCost { day: string }
export function newDayCost(o: { id: string; day: string; text: string; amountMinor: number; status: "spent" | "planned"; at: string }): DayCost {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.day)) throw new Error("Pick a day");
  const c = newPlanCost({ ...o, kind: guessCostKind(o.text) });
  return { ...c, day: o.day };
}
export function dayCostItems(costs: readonly DayCost[]): PlanItem[] {
  return costs.map((c) => ({ id: `day-cost:${c.id}`, kind: "task" as const, text: c.text, due: c.day, costs: [c], createdAt: c.at }));
}
export const dayCostsOn = (costs: readonly DayCost[] | undefined, day: string) => (costs ?? []).filter((c) => c.day === day);
/** Plans plus the costs kept on windows (and, slice 114, on days), for every money total. */
export const withWindowCosts = (items: readonly PlanItem[], windows: readonly Pick<TimeWindow, "id" | "title" | "start" | "costs" | "createdAt">[] | undefined, dayCosts?: readonly DayCost[]): PlanItem[] =>
  [...items, ...(windows?.some((w) => (w.costs?.length ?? 0) > 0) ? windowCostItems(windows) : []), ...(dayCosts?.length ? dayCostItems(dayCosts) : [])];

/** "$4.06 spent + $25.00 planned = $29.06", "$14.50 spent" or "$16.00 planned". */
export function costLabel(s: CostSum, fmt: (minor: number) => string): string {
  if (!s.count) return "";
  if (s.spent && s.planned) return `${fmt(s.spent)} spent + ${fmt(s.planned)} planned = ${fmt(s.total)}`;
  return s.spent ? `${fmt(s.spent)} spent` : `${fmt(s.planned)} planned`;
}
