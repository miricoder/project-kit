/**
 * Slice 124 (PBI 36, tasks 36.7 to 36.10, owner-approved design 2026-12-28): the last pieces of the 1% rule.
 *
 * "Do it now" starts what is left of today's 1% at once: in the window that is running, else in a new window of
 * that many minutes. "Plan it" puts it in the next free slot: room left in a window, else a gap between windows,
 * today or else tomorrow. The streak keeps one pause day a week: the first day missed in a week (Monday to Sunday)
 * keeps it; a second miss that week ends it. "Met 12 of 14 days" says what those days really moved: the minutes
 * worked, out of the goal's target. Pure, so it is tested without a browser.
 */
import { addDays } from "./plaindate.ts";
import type { Goal } from "./goals.ts";
import type { PlanItem } from "./plan.ts";
import { minutesBetween, stamps, type Routine, type TimeWindow } from "./windows.ts";
import { blockAt, isRest, membersOf, windowForSlot, windowLoad } from "./daywindows.ts";
import { dailyGoal, doneDay, effortReport, effortText, linkedPlans, planEffortMin, pctText, type EffortReport } from "./onepercent.ts";
import { fullDate } from "./goallist.ts";

/** "Thu 24 Dec". */
const dayName = (d: string) => fullDate(d).slice(0, -5);

const statusDone = (i: PlanItem) => i.status === "done" || (!i.status && !!i.done);

/** Minutes still to go for today's 1% (or the day's minutes); null when there is no target, 0 when met. */
export function leftToday(r: EffortReport): number | null {
  if (!r.floor) return null;
  return Math.max(0, Math.ceil(r.floor - r.day.min - 1e-9));
}
/** The minutes Do it now and Plan it use: what is left today, else (met, or no target) the strip's usual size. */
export function goalNowMinutes(r: EffortReport): number {
  const left = leftToday(r);
  if (left && left > 0) return left;
  return Math.max(15, Math.min(120, Math.ceil((r.paceMin && r.pacePct! > 0.01 ? r.paceMin : r.floor ?? 30) / 5) * 5));
}

/** Windows NORTH made from the routine and never used are not shown (slice 39), so they leave the time free. */
const shown = (w: TimeWindow, items: readonly PlanItem[]) => !w.level && !w.reward
  && !(w.source === "routine" && !w.must && w.category === "growth" && !w.closed && w.itemIds.length === 0 && w.criteria.length === 0 && !membersOf(w, items).length);
const roundUp5 = (stamp: string) => {
  const m = +stamp.slice(11, 13) * 60 + +stamp.slice(14, 16), up = Math.ceil(m / 5) * 5;
  const day = up >= 1440 ? addDays(stamp.slice(0, 10), 1) : stamp.slice(0, 10), r = up % 1440;
  return `${day}T${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`;
};
const plus = (stamp: string, min: number) => {
  const d = new Date(Date.UTC(+stamp.slice(0, 4), +stamp.slice(5, 7) - 1, +stamp.slice(8, 10), +stamp.slice(11, 13), +stamp.slice(14, 16)) + min * 60000);
  return d.toISOString().slice(0, 16);
};
const max = (a: string, b: string) => (a > b ? a : b);

export interface FreeSlot {
  date: string; start: string;
  /** The end of the free time found (the window's end, or the gap's). */
  freeEnd: string;
  /** Set when the plan goes into this window, which has room after its other plans. */
  windowId?: string; title?: string;
}
/** The first free slot from now that holds `min` minutes, today or else tomorrow, inside the waking day. */
export function nextFreeSlot(windows: readonly TimeWindow[], items: readonly PlanItem[], routine: Routine, now: string, min: number): FreeSlot | null {
  const today = now.slice(0, 10), n = now.slice(0, 16);
  const vis = windows.filter((w) => shown(w, items));
  for (const date of [today, addDays(today, 1)]) {
    const day = stamps(date, routine.dayStart, routine.dayEnd);
    const from = date === today ? max(day.start, roundUp5(n)) : day.start;
    if (minutesBetween(from, day.end) < min) continue;
    const found: FreeSlot[] = [];
    for (const w of vis) {
      if (w.date !== date || w.closed || w.clockOut || w.must || isRest(w) || w.end <= from) continue;
      const open = items.filter((i) => (i.windowId === w.id || w.itemIds.includes(i.id)) && !statusDone(i) && !i.dropped);
      const free = minutesBetween(max(w.start, n), w.end) - windowLoad(w, open).minutes;
      if (free >= min) found.push({ date, start: max(w.start, from), freeEnd: w.end, windowId: w.id, title: w.title });
    }
    const busy = vis.filter((w) => w.start < day.end && w.end > from).map((w) => [w.start, w.end] as const).sort((a, b) => a[0].localeCompare(b[0]));
    let at = from;
    for (const [s, e] of [...busy, [day.end, day.end] as const]) {
      if (s > at && minutesBetween(at, s) >= min) { found.push({ date, start: at, freeEnd: s }); break; }
      if (e > at) at = e;
      if (at >= day.end) break;
    }
    found.sort((a, b) => a.start.localeCompare(b.start) || Number(!!b.windowId) - Number(!!a.windowId));
    if (found[0]) return found[0];
  }
  return null;
}

export interface GoalPlaced { windows: TimeWindow[]; items: PlanItem[]; planId: string; windowId: string; slot: FreeSlot; message: string }
/** Plan it: the goal's minutes as a plan in the next free slot; a new window named after the goal when it is a gap. */
export function planGoalNext(goal: Goal, windows: readonly TimeWindow[], items: readonly PlanItem[], routine: Routine, now: string, min: number, ids: () => string, at: string): GoalPlaced | null {
  const slot = nextFreeSlot(windows, items, routine, now, min);
  if (!slot) return null;
  const today = now.slice(0, 10);
  let ws = [...windows], windowId = slot.windowId;
  if (!windowId) {
    const end = plus(slot.start, min);
    const w = windowForSlot(routine, { start: slot.start, end, blockId: blockAt(routine, slot.start)?.id ?? "", blockName: "", rest: false }, ids(), at, goal.name);
    const { blockId, ...rest } = w;
    const nw: TimeWindow = { ...rest, ...(blockId ? { blockId } : {}), ...(slot.start > now.slice(0, 16) ? { scheduled: true } : {}) };
    ws = [...ws, nw]; windowId = nw.id;
  }
  const plan: PlanItem = { id: ids(), kind: "task", text: goal.name, due: slot.date, durationMin: min, goalId: goal.id, status: "committed", createdAt: at, windowId };
  ws = ws.map((w) => (w.id === windowId ? { ...w, itemIds: [...w.itemIds, plan.id] } : w));
  const day = slot.date === today ? "today" : "tomorrow";
  const t = slot.start.slice(11, 16);
  const message = slot.windowId
    ? `Planned: ${effortText(min)} at ${t} in ${slot.title}, ${day}.`
    : `Planned: ${effortText(min)} at ${t} ${day}. Your next free slot is ${t}–${slot.freeEnd.slice(11, 16)}, so a window “${goal.name}” ${t}–${plus(slot.start, min).slice(11, 16)} is in your day.`;
  return { windows: ws, items: [...items, plan], planId: plan.id, windowId, slot, message };
}

/**
 * Do it now: the goal's minutes as a plan in the window that is running (`live`), or in a new window of that many
 * minutes from now named after the goal. The caller clocks in to the plan.
 */
export function goalNowPlan(goal: Goal, windows: readonly TimeWindow[], items: readonly PlanItem[], routine: Routine, live: TimeWindow | null, now: string, min: number, ids: () => string, at: string): { windows: TimeWindow[]; items: PlanItem[]; planId: string; windowId: string; made: boolean } {
  const n = now.slice(0, 16), today = now.slice(0, 10);
  let ws = [...windows], windowId = live && !live.closed && !live.level && !isRest(live) ? live.id : undefined, made = false;
  if (!windowId) {
    const w = windowForSlot(routine, { start: n, end: plus(n, Math.max(15, min)), blockId: blockAt(routine, n)?.id ?? "", blockName: "", rest: false }, ids(), at, goal.name);
    const { blockId, ...rest } = w;
    const nw: TimeWindow = { ...rest, ...(blockId ? { blockId } : {}), clockIn: n };
    ws = [...ws, nw]; windowId = nw.id; made = true;
  }
  const plan: PlanItem = { id: ids(), kind: "task", text: goal.name, due: today, durationMin: min, goalId: goal.id, status: "committed", createdAt: at, windowId };
  ws = ws.map((w) => (w.id === windowId ? { ...w, itemIds: [...w.itemIds, plan.id] } : w));
  return { windows: ws, items: [...items, plan], planId: plan.id, windowId, made };
}

// ---------------------------------------------------------------- the pause day
// The streak rule (one pause day a week) is in onepercent.ts, so every streak NORTH shows follows it.

/** Done minutes for a goal by day. */
export function goalMinByDay(goal: Pick<Goal, "id" | "name" | "effort">, items: readonly PlanItem[], today: string): (d: string) => number {
  const per = new Map<string, number>();
  for (const i of linkedPlans(goal, items)) {
    if (!statusDone(i)) continue;
    const d = doneDay(i); if (!d || d > today) continue;
    per.set(d, (per.get(d) ?? 0) + planEffortMin(i));
  }
  return (d) => per.get(d) ?? 0;
}

/** The streak line for a goal: "12-day streak · Thu 24 Dec was your pause day". */
export function goalStreak(goal: Pick<Goal, "id" | "name" | "effort">, items: readonly PlanItem[], today: string): { streak: number; pauses: string[]; line: string | null } {
  const r = effortReport(goal, items, today);
  const last = r.pauses[0];
  const line = r.streak > 0 ? `${r.streak}-day streak${last ? ` · ${dayName(last)} was your pause day` : ""}` : null;
  return { streak: r.streak, pauses: r.pauses, line };
}

// ---------------------------------------------------------------- what the days moved
export interface DaysMoved { met: number; days: number; min: number; pct: number | null; line: string; detail: string }
/**
 * "Met 12 of 14 days" over the last 14 days (from the goal's start, if later). Today counts as a day (and its minutes) once it is met.
 * What they moved is the minutes really worked on those days, out of the goal's target.
 */
export function daysMoved(goal: Pick<Goal, "id" | "name" | "effort">, items: readonly PlanItem[], today: string): DaysMoved | null {
  const r = effortReport(goal, items, today), e = goal.effort;
  if (!r.floor || !r.total || !e) return null;
  const on = goalMinByDay(goal, items, today);
  const from = max(addDays(today, -13), e.start);
  let met = 0, days = 0, min = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const m = on(d), ok = m >= r.floor - 1e-9;
    if (d < today || ok) { days++; min += m; if (ok) met++; }
  }
  if (days === 0) return null;
  const daily = dailyGoal(e);
  const pct = daily ? null : min / r.total;
  const line = `Met ${met} of ${days} day${days === 1 ? "" : "s"}`;
  const detail = daily
    ? `${effortText(min)} worked`
    : `${days === 1 ? "that day" : `those ${days} days`} moved you ${pctText(pct)} of the way: ${effortText(min)} of ${effortText(r.total)}`;
  return { met, days, min, pct, line, detail };
}

/** Undo Do it now or Plan it: only the plan it added goes, and the window it made when nothing else is in it. */
export function undoGoalPlan(windows: readonly TimeWindow[], items: readonly PlanItem[], planId: string, madeWindowId: string | null): { windows: TimeWindow[]; items: PlanItem[] } {
  const left = items.filter((i) => i.id !== planId);
  const keep = (w: TimeWindow) => w.id !== madeWindowId || left.some((i) => i.windowId === w.id) || w.itemIds.some((id) => id !== planId);
  return { items: left, windows: windows.filter(keep).map((w) => (w.itemIds.includes(planId) ? { ...w, itemIds: w.itemIds.filter((id) => id !== planId) } : w)) };
}
