/**
 * Slice 120 (owner 2026-12-27, PBI 37, design A "Pressure calendar"): how busy each day was and how much got done
 * under it, with what it cost and which goals moved. Nothing is stored: it is worked out from windows, plans and costs.
 *
 * - Busy: the minutes the day's timed windows cover (overlaps counted once; rest and day/week/month windows left
 *   out), or the planned minutes of the day's plans when those are more.
 * - Done: plans dated that day that are done, out of the plans dated that day (as the story river counts them).
 * - Spent: the day's costs, against the daily limit when one is set.
 * - Goals moved: real worked minutes of done plans linked to a goal, on the day they were done.
 * - Heat: 0 for a day with nothing planned, then 1 to 4 against the busiest day in view.
 */
import { addDays, daysInMonth } from "./plaindate.ts";
import { isRest, plannedMinutes } from "./daywindows.ts";
import { periodPlans } from "./focus.ts";
import { daySpend, limitFor, type SpendLimit } from "./daybudget.ts";
import { doneDay, planEffortMin } from "./onepercent.ts";
import { statusOf, type PlanItem } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";

export interface GoalMove { goalId: string; minutes: number }
export interface DayPressure {
  date: string;
  busyMin: number;
  windows: number;
  plans: number;
  done: number;
  /** done ÷ plans, or null with no plans. */
  donePct: number | null;
  /** In minor units (cents). */
  spent: number;
  limit: number | null;
  goals: GoalMove[];
  /** 0 to 4. */
  heat: number;
  future: boolean;
}

const stampMs = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13) || 0, +s.slice(14, 16) || 0);

/** Minutes of the day covered by these windows, overlaps counted once. */
function covered(ws: readonly TimeWindow[], date: string): number {
  const d0 = stampMs(`${date}T00:00`), d1 = d0 + 86_400_000;
  const segs = ws.map((w) => [Math.max(d0, stampMs(w.start)), Math.min(d1, stampMs(w.end))] as [number, number]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  let total = 0, end = -Infinity;
  for (const [a, b] of segs) { if (b <= end) continue; total += b - Math.max(a, end); end = b; }
  return Math.round(total / 60000);
}

export function dayPressure(windows: readonly TimeWindow[], items: readonly PlanItem[], costItems: readonly PlanItem[], limit: SpendLimit | undefined, date: string, today: string): Omit<DayPressure, "heat"> {
  const next = `${addDays(date, 1)}T00:00`;
  const timed = windows.filter((w) => !isRest(w) && !w.level && w.start < next && w.end > `${date}T00:00`);
  const plans = periodPlans(items, { from: date, to: date });
  const done = plans.filter((i) => statusOf(i) === "done").length;
  const busyMin = Math.max(covered(timed, date), plans.reduce((s, i) => s + plannedMinutes(i), 0));
  const moved = new Map<string, number>();
  for (const i of items) if (!i.dropped && i.goalId && statusOf(i) === "done" && doneDay(i) === date) moved.set(i.goalId, (moved.get(i.goalId) ?? 0) + planEffortMin(i));
  return {
    date, busyMin, windows: timed.length, plans: plans.length, done, donePct: plans.length ? done / plans.length : null,
    spent: daySpend(costItems, date).spent, limit: limitFor(limit, date),
    goals: [...moved].map(([goalId, minutes]) => ({ goalId, minutes })).filter((g) => g.minutes > 0).sort((a, b) => b.minutes - a.minutes),
    future: date > today,
  };
}

export type PressureScale = "day" | "week" | "month" | "year";
export interface PressureSummary {
  days: DayPressure[];
  busiest: DayPressure | null;
  /** Done share on the busiest days (the top fifth, at least one) and on the other days with plans. */
  underPressure: { days: number; done: number; plans: number } | null;
  otherDays: { days: number; done: number; plans: number } | null;
  within: number; limited: number; spent: number;
  goalMin: number;
}

export function pressure(windows: readonly TimeWindow[], items: readonly PlanItem[], costItems: readonly PlanItem[], limit: SpendLimit | undefined, from: string, to: string, today: string): PressureSummary {
  const raw: Array<Omit<DayPressure, "heat">> = [];
  for (let d = from; d <= to; d = addDays(d, 1)) raw.push(dayPressure(windows, items, costItems, limit, d, today));
  const max = Math.max(0, ...raw.map((d) => d.busyMin));
  const days: DayPressure[] = raw.map((d) => ({ ...d, heat: d.busyMin <= 0 || max <= 0 ? 0 : Math.max(1, Math.ceil((d.busyMin / max) * 4)) }));
  const past = days.filter((d) => !d.future);
  const withPlans = past.filter((d) => d.plans > 0).sort((a, b) => b.busyMin - a.busyMin || a.date.localeCompare(b.date));
  const busiest = past.filter((d) => d.busyMin > 0).sort((a, b) => b.busyMin - a.busyMin || a.date.localeCompare(b.date))[0] ?? null;
  const k = withPlans.length >= 2 ? Math.max(1, Math.round(withPlans.length / 5)) : 0;
  const sum = (ds: DayPressure[]) => (ds.length ? { days: ds.length, done: ds.reduce((s, d) => s + d.done, 0), plans: ds.reduce((s, d) => s + d.plans, 0) } : null);
  const limited = past.filter((d) => d.limit !== null);
  return {
    days, busiest,
    underPressure: k ? sum(withPlans.slice(0, k)) : null,
    otherDays: k ? sum(withPlans.slice(k)) : null,
    within: limited.filter((d) => d.spent <= d.limit!).length, limited: limited.length,
    spent: past.reduce((s, d) => s + d.spent, 0),
    goalMin: past.reduce((s, d) => s + d.goals.reduce((t, g) => t + g.minutes, 0), 0),
  };
}

/** The busy minutes of each hour of one day (0–60), from its timed windows. */
export function hourPressure(windows: readonly TimeWindow[], date: string): number[] {
  const timed = windows.filter((w) => !isRest(w) && !w.level);
  return Array.from({ length: 24 }, (_, h) => {
    const a = stampMs(`${date}T${String(h).padStart(2, "0")}:00`), b = a + 3_600_000;
    const segs = timed.map((w) => [Math.max(a, stampMs(w.start)), Math.min(b, stampMs(w.end))] as [number, number]).filter(([x, y]) => y > x).sort((p, q) => p[0] - q[0]);
    let total = 0, end = -Infinity;
    for (const [x, y] of segs) { if (y <= end) continue; total += y - Math.max(x, end); end = y; }
    return Math.round(total / 60000);
  });
}

/** The days a pressure view shows for a scale and a date in it. */
export function pressureRange(scale: PressureScale, date: string): { from: string; to: string } {
  if (scale === "day") return { from: date, to: date };
  if (scale === "week") { const wd = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; const from = addDays(date, -wd); return { from, to: addDays(from, 6) }; }
  const y = +date.slice(0, 4), m = +date.slice(5, 7);
  if (scale === "month") return { from: `${date.slice(0, 7)}-01`, to: `${date.slice(0, 7)}-${String(daysInMonth(y, m)).padStart(2, "0")}` };
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}
