/**
 * Slice 121 (PBI 35, owner-approved design 2026-12-27): the Goals list.
 *
 * Each goal (an effort goal, slice 92) as one card: how far it is, its target, its status by the 1% rule,
 * the last time worked on it (from Today and Plan: done plans linked to it), and the last 14 days.
 * Goals with no plan in a window yet are listed apart; finished or closed goals are under Done.
 * Pure: it reads plans and windows and stores nothing.
 */
import { addDays, diffDays } from "./plaindate.ts";
import type { Goal } from "./goals.ts";
import type { PlanItem } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import { effortReport, linkedPlans, planEffortMin, doneDay, type EffortReport } from "./onepercent.ts";

export type GoalGroup = "active" | "nowindow" | "done";
export interface GoalSession { day: string; from?: string; to?: string; min: number; windowTitle?: string; planMin?: number; planText: string }
export interface GoalCard {
  goal: Goal; report: EffortReport; group: GoalGroup;
  /** Plans linked to it in a window, any day. */
  inWindow: boolean;
  /** The latest done session first. */
  sessions: GoalSession[];
  /** Done minutes on each of the last 14 days, oldest first (today last). */
  days14: number[];
  /** Action items on its plans: done and all. */
  actions: { done: number; all: number };
}

const isDone = (i: PlanItem) => i.status === "done" || (!i.status && !!i.done);

function windowOf(i: PlanItem, windows: readonly TimeWindow[]): TimeWindow | undefined {
  return windows.find((w) => w.id === i.windowId) ?? windows.find((w) => w.itemIds?.includes(i.id));
}

/** Each done linked plan as a session: its first start and last end when clocked, the window it was in. */
export function goalSessions(g: Goal, items: readonly PlanItem[], windows: readonly TimeWindow[]): GoalSession[] {
  return linkedPlans(g, items).filter(isDone).map((i) => {
    const runs = [...(i.sessions ?? []), ...(i.clock?.out ? [{ in: i.clock.in, out: i.clock.out }] : [])].sort((a, b) => a.in.localeCompare(b.in));
    const w = windowOf(i, windows);
    const s: GoalSession = { day: doneDay(i) ?? "", min: planEffortMin(i), planText: i.text };
    if (runs.length) { s.from = runs[0]!.in.slice(11, 16); s.to = runs[runs.length - 1]!.out.slice(11, 16); }
    if (w) s.windowTitle = w.title;
    if (i.durationMin) s.planMin = i.durationMin;
    return s;
  }).filter((s) => s.day).sort((a, b) => (b.day + (b.to ?? "")).localeCompare(a.day + (a.to ?? "")));
}

export function goalCard(g: Goal, items: readonly PlanItem[], windows: readonly TimeWindow[], today: string): GoalCard {
  const report = effortReport(g, items, today);
  const plans = linkedPlans(g, items);
  const inWindow = plans.some((i) => !!windowOf(i, windows));
  const sessions = goalSessions(g, items, windows).filter((s) => s.day <= today);
  const days14 = Array.from({ length: 14 }, (_, k) => addDays(today, k - 13)).map((d) => sessions.filter((s) => s.day === d).reduce((n, s) => n + s.min, 0));
  const acts = plans.flatMap((i) => i.actions ?? []);
  const group: GoalGroup = report.status === "done" || report.status === "closed" ? "done" : inWindow || sessions.length ? "active" : "nowindow";
  return { goal: g, report, group, inWindow, sessions, days14, actions: { done: acts.filter((a) => a.done).length, all: acts.length } };
}

export interface GoalsWeek {
  /** Minutes worked toward goals Monday to today. */
  weekMin: number;
  /** Of the last 7 days, those where every open goal with a target met its 1%. */
  daysMet: number;
  /** Open goals with a target, and those on pace or ahead. */
  onPace: number; withTarget: number;
}

/** The three figures at the top of the Goals list. */
export function goalsWeek(cards: readonly GoalCard[], items: readonly PlanItem[], today: string): GoalsWeek {
  const monday = addDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
  const open = cards.filter((c) => c.group !== "done");
  const weekMin = cards.reduce((n, c) => n + c.sessions.filter((s) => s.day >= monday && s.day <= today).reduce((m, s) => m + s.min, 0), 0);
  const targeted = open.filter((c) => c.report.floor);
  let daysMet = 0;
  if (targeted.length) for (let k = 0; k < 7; k++) {
    const d = addDays(today, -k);
    if (targeted.every((c) => (c.goal.effort!.start <= d) && effortReport(c.goal, items, d).day.met)) daysMet++;
  }
  const onPace = targeted.filter((c) => c.report.status === "on-pace" || c.report.status === "ahead").length;
  return { weekMin, daysMet, onPace, withTarget: targeted.length };
}

/** Open goals first by status (behind before on pace), then by deadline; done goals newest first. */
export function goalList(goals: readonly Goal[], items: readonly PlanItem[], windows: readonly TimeWindow[], today: string): GoalCard[] {
  const rank: Record<EffortReport["status"], number> = { overdue: 0, behind: 1, "on-pace": 2, ahead: 3, "no-target": 4, done: 5, closed: 6 };
  return goals.filter((g) => g.effort?.kind === "goal" && g.decision !== "dropped").map((g) => goalCard(g, items, windows, today))
    .sort((a, b) => rank[a.report.status] - rank[b.report.status] || (a.goal.effort!.deadline ?? "9999").localeCompare(b.goal.effort!.deadline ?? "9999") || a.goal.name.localeCompare(b.goal.name));
}

/** "Today", "Yesterday", "Tue" (this week) or "Thu 24 Dec". */
export function dayWord(day: string, today: string): string {
  const n = diffDays(today, day);
  const d = new Date(`${day}T12:00:00Z`);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]!;
  if (n === 0) return "Today";
  if (n === 1) return "Yesterday";
  if (n > 1 && n < 7) return wd;
  return `${wd} ${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}`;
}

/** "Sun 27 Jun 2027". */
export function fullDate(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
