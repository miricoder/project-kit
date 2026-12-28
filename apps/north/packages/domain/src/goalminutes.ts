/**
 * Slice 123 (PBI 36, owner-approved design 2026-12-27): "How many minutes for this goal?" when a goal is added to a
 * window. The choice shows its share of today's 1% (or of the day's minutes, for a goal kept at day by day), when the
 * goal would finish at that many minutes a day, and whether it fits in the window after the other plans. After ✓ the
 * real worked minutes count, past the plan and past the 1% too.
 */
import { addDays, diffDays } from "./plaindate.ts";
import type { Goal } from "./goals.ts";
import type { PlanItem } from "./plan.ts";
import { minutesBetween, type TimeWindow } from "./windows.ts";
import { windowLoad } from "./daywindows.ts";
import { dailyGoal, effortReport, effortText, planEffortMin, type EffortReport } from "./onepercent.ts";
import { fullDate } from "./goallist.ts";

const statusDone = (i: PlanItem) => i.status === "done" || (!i.status && !!i.done);
/** "Thu 10 Jun", with the year only when it is not this year's. */
export function dayText(day: string, today: string): string {
  const f = fullDate(day);
  return day.slice(0, 4) === today.slice(0, 4) ? f.slice(0, -5) : f;
}

export interface GoalNeed { goal: Goal; report: EffortReport; line: string }
/** Goals that need time today: open goals, the ones not met today first. */
export function goalsNeedingTime(goals: readonly Goal[], items: readonly PlanItem[], today: string): GoalNeed[] {
  const rank: Record<string, number> = { overdue: 0, behind: 1, "on-pace": 2, ahead: 3, "no-target": 4 };
  return goals
    .filter((g) => g.effort?.kind === "goal" && !g.effort.closed)
    .map((g) => ({ goal: g, report: effortReport(g, items, today) }))
    .filter((x) => x.report.status !== "done" && x.report.status !== "closed")
    .sort((a, b) => Number(!!a.report.day.met) - Number(!!b.report.day.met) || (rank[a.report.status] ?? 9) - (rank[b.report.status] ?? 9) || a.goal.name.localeCompare(b.goal.name))
    .map((x) => {
      const f = x.report.floor, daily = dailyGoal(x.goal.effort);
      const line = f ? `${daily ? "Today" : "1% today"}: ${effortText(f)} · ${effortText(x.report.day.min)} so far` : "No target yet";
      return { ...x, line };
    });
}

/** The quick choices: 15, the day's 1% (or minutes a day), 30, 45, 60. */
export function minuteChoices(r: EffortReport, daily: boolean): Array<{ min: number; label: string }> {
  const out: Array<{ min: number; label: string }> = [{ min: 15, label: "15" }];
  const f = r.floor ? Math.round(r.floor) : null;
  if (f && f > 0 && f <= 1440) out.push({ min: f, label: `${f} · ${daily ? "a day" : "your 1%"}` });
  for (const m of [30, 45, 60]) if (m !== f) out.push({ min: m, label: String(m) });
  return out.filter((c, k) => !(c.min === 15 && f === 15 && k === 0));
}

export interface GoalMinutesPreview { share: string | null; finish: string | null; fit: string; fits: boolean; freeMin: number }
/** What "Add N min to <window>" would mean, in the owner's words. */
export function goalMinutesPreview(goal: Goal, items: readonly PlanItem[], w: TimeWindow, min: number, today: string, now: string): GoalMinutesPreview {
  const r = effortReport(goal, items, today), e = goal.effort!, daily = dailyGoal(e);
  const f = r.floor;
  const share = f ? `${effortText(min)} is ${Math.round((min / f) * 100)}% of ${daily ? `today’s ${effortText(f)}` : `today’s 1% (${effortText(f)})`}.` : null;
  let finish: string | null = null;
  if (!daily && r.total && min > 0) {
    const left = Math.max(0, r.total - r.doneMin);
    const end = addDays(today, Math.max(0, Math.ceil(left / min) - 1));
    const by = e.deadline ? diffDays(e.deadline, end) : null;
    finish = `At ${effortText(min)} a day you finish ${dayText(end, today)}${by === null ? "" : by === 0 ? `, on ${dayText(e.deadline!, today)}` : by > 0 ? `, ${by} day${by === 1 ? "" : "s"} before ${dayText(e.deadline!, today)}` : `, ${-by} day${by === -1 ? "" : "s"} after ${dayText(e.deadline!, today)}`}.`;
  }
  const open = items.filter((i) => (i.windowId === w.id || w.itemIds.includes(i.id)) && !statusDone(i) && !i.dropped);
  const cap = Math.max(0, minutesBetween(w.start > now ? w.start : now, w.end));
  const freeMin = Math.max(0, cap - windowLoad(w, open).minutes);
  const fits = min <= freeMin;
  const fit = fits ? `Fits in ${w.title}: ${effortText(freeMin)} free after your other plans.` : `${w.title} has ${effortText(freeMin)} free after your other plans: this runs ${effortText(min - freeMin)} over.`;
  return { share, finish, fit, fits, freeMin };
}

/** After ✓ on a plan for a goal: "Worked 31 min (planned 30). All 31 count. 43% of today’s 1% · goal now 2 h 6 min of 120 h (2%)". */
export function goalDoneLine(goals: readonly Goal[], items: readonly PlanItem[], planId: string, today: string): string | null {
  const it = items.find((i) => i.id === planId);
  if (!it?.goalId || !statusDone(it)) return null;
  const g = goals.find((x) => x.id === it.goalId);
  if (!g?.effort) return null;
  const worked = Math.round(planEffortMin(it)), r = effortReport(g, items, today), daily = dailyGoal(g.effort);
  const planned = it.durationMin ? ` (planned ${effortText(it.durationMin)})` : "";
  const share = r.floor ? ` ${Math.round((worked / r.floor) * 100)}% of ${daily ? "today’s minutes" : "today’s 1%"} ·` : "";
  const now = r.total ? ` goal now ${effortText(r.doneMin)} of ${effortText(r.total)} (${Math.floor((r.doneMin / r.total) * 100)}%)` : ` goal now ${effortText(r.doneMin)}`;
  return `${g.name}: worked ${effortText(worked)}${planned}. All ${worked} count.${share}${now}.`;
}
