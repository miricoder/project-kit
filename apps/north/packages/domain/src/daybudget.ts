/**
 * Slice 95/96: a daily spending limit for plan costs. The owner sets a limit that holds
 * every day from a date on, and can change one day on its own. Spending is the plan costs
 * that fall on a day (`costDay`): "spent" lines count against the limit, "planned" lines
 * show what is still to come. Kept as one optional field on the workspace, so a workspace
 * without it is unchanged (nothing to migrate, nothing lost).
 */
import { costDay, type PlanCostKind } from "./plancosts.ts";
import { addDays } from "./plaindate.ts";
import type { PlanItem } from "./plan.ts";

export interface SpendLimit {
  /** A limit that holds every day from `from` on (the latest one that started wins). 0 = no limit. */
  limits: { from: string; minor: number }[];
  /** One day's own limit, in place of the everyday one. 0 = no limit that day. */
  days?: { day: string; minor: number }[];
}

/** The limit on `day` in minor units, or null when there is none. */
export function limitFor(b: SpendLimit | undefined, day: string): number | null {
  if (!b) return null;
  const own = b.days?.find((d) => d.day === day);
  if (own) return own.minor > 0 ? own.minor : null;
  const l = [...b.limits].filter((x) => x.from <= day).sort((a, c) => c.from.localeCompare(a.from))[0];
  return l && l.minor > 0 ? l.minor : null;
}

/** Set the limit for every day from `day` on, or for `day` only. */
export function setDayLimit(b: SpendLimit | undefined, day: string, minor: number, scope: "from" | "day"): SpendLimit {
  const cur: SpendLimit = b ?? { limits: [] };
  const m = Math.max(0, Math.round(minor));
  if (scope === "day") return { ...cur, days: [...(cur.days ?? []).filter((d) => d.day !== day), { day, minor: m }].sort((a, c) => a.day.localeCompare(c.day)) };
  // From this day on: later everyday limits and later one-day changes give way to it.
  return { limits: [...cur.limits.filter((x) => x.from < day), { from: day, minor: m }], days: (cur.days ?? []).filter((d) => d.day < day) };
}

export interface DaySpend { spent: number; planned: number; total: number; count: number }
/** Plan costs that fall on `day`, line by line. */
export function daySpend(items: readonly PlanItem[], day: string): DaySpend {
  let spent = 0, planned = 0, count = 0;
  for (const i of items) {
    if (i.dropped) continue;
    for (const c of i.costs ?? []) {
      if (costDay(i, c) !== day) continue;
      count++;
      if (c.status === "spent") spent += c.amountMinor; else planned += c.amountMinor;
    }
  }
  return { spent, planned, total: spent + planned, count };
}

/**
 * Slice 137 (owner bug 2026-12-29): what the day's money went on, line by line. Each cost on the day with
 * where it came from (a plan and its window, a window, or the day itself) and when it was added, earliest first.
 */
export interface SpendLine {
  id: string; text: string; amountMinor: number; status: "spent" | "planned";
  /** When it was added (ISO time, UTC), if known. */
  at?: string;
  from: "plan" | "window" | "day";
  /** The plan's name, for a plan cost. */
  plan?: string;
  /** The window's name, for a plan in a window or a window cost. */
  window?: string;
  /** Slice 138: bought (or to buy) on a store run. */
  storeRun?: true;
  /** Slice 138: the cost's kind (Food, Shopping…), for the breakdown by kind. */
  kind: PlanCostKind;
}
/** Slice 138: what was spent, by kind, largest first (Shopping $11.24, Food $5.25). */
export function spentByKind(lines: readonly SpendLine[]): { kind: PlanCostKind; minor: number }[] {
  const m = new Map<PlanCostKind, number>();
  for (const l of lines) if (l.status === "spent") m.set(l.kind, (m.get(l.kind) ?? 0) + l.amountMinor);
  return [...m].map(([kind, minor]) => ({ kind, minor })).sort((a, b) => b.minor - a.minor || a.kind.localeCompare(b.kind));
}
export function daySpendLines(items: readonly PlanItem[], day: string, windows: readonly { id: string; title: string }[] = []): SpendLine[] {
  const out: SpendLine[] = [];
  for (const i of items) {
    if (i.dropped) continue;
    const from: SpendLine["from"] = i.id.startsWith("day-cost:") ? "day" : i.id.startsWith("win-cost:") ? "window" : "plan";
    const win = from === "window" ? i.text : i.windowId ? windows.find((w) => w.id === i.windowId)?.title : undefined;
    for (const c of i.costs ?? []) {
      if (costDay(i, c) !== day) continue;
      out.push({ id: c.id, text: c.text, amountMinor: c.amountMinor, status: c.status, kind: c.kind ?? "other", ...(c.at ? { at: c.at } : {}), from,
        ...(from === "plan" ? { plan: i.text } : {}), ...(win ? { window: win } : {}), ...(c.id.startsWith("buy:") ? { storeRun: true as const } : {}) });
    }
  }
  // Plain string order on the time (localeCompare would put a missing time first); no time goes last.
  const key = (l: SpendLine) => l.at ? l.at.slice(0, 16) : "\uffff";
  return out.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}

export type BudgetState = "none" | "within" | "close" | "warn" | "over";
export interface BudgetStatus extends DaySpend {
  limit: number | null;
  /** Limit minus spent (negative when over). */
  left: number | null;
  /** Spent as a share of the limit (0–1+). */
  pct: number | null;
  /** within: under 80%; close: 80% or more; warn: spent + planned goes over; over: spent is over. */
  state: BudgetState;
}
export function budgetStatus(b: SpendLimit | undefined, items: readonly PlanItem[], day: string): BudgetStatus {
  const s = daySpend(items, day);
  const limit = limitFor(b, day);
  if (limit === null) return { ...s, limit, left: null, pct: null, state: "none" };
  const left = limit - s.spent;
  const pct = s.spent / limit;
  const state: BudgetState = s.spent > limit ? "over" : s.total > limit ? "warn" : pct >= 0.8 ? "close" : "within";
  return { ...s, limit, left, pct, state };
}

export interface BudgetDay { day: string; limit: number; spent: number; kept: boolean }
export interface BudgetStats {
  /** Days from `from` to the last day counted (never after `today`) that had a limit. */
  days: BudgetDay[];
  within: number; over: number;
  /** Days kept in a row, up to the last day counted. */
  streak: number;
  /** Limits minus spending over those days: above 0 saved, below 0 overspent. */
  saved: number;
  spent: number; limitTotal: number;
}
/** How well the daily limit held from `from` to `to` (plain dates). Days after `today` are not counted yet. */
export function budgetStats(b: SpendLimit | undefined, items: readonly PlanItem[], from: string, to: string, today: string): BudgetStats {
  const end = to < today ? to : today;
  const days: BudgetDay[] = [];
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const limit = limitFor(b, d);
    if (limit === null) continue;
    const spent = daySpend(items, d).spent;
    days.push({ day: d, limit, spent, kept: spent <= limit });
  }
  let streak = 0;
  for (let k = days.length - 1; k >= 0 && days[k]!.kept; k--) streak++;
  const spent = days.reduce((s, d) => s + d.spent, 0);
  const limitTotal = days.reduce((s, d) => s + d.limit, 0);
  return { days, within: days.filter((d) => d.kept).length, over: days.filter((d) => !d.kept).length, streak, saved: limitTotal - spent, spent, limitTotal };
}
