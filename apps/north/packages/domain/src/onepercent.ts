/**
 * Slice 92 (Task 4): goals and habits with the 1% rule, reminded in Plan mode.
 *
 * A goal (or a short-term label) has a target effort E in minutes, set by hand or pasted from Claude.
 * Progress counts only plans linked to it that are Done: their clocked minutes when they were clocked,
 * otherwise their planned minutes. A day is "met" when that day's done effort reaches the 1% floor
 * (1% of E); 7% over the last 7 days and 30% over the last 30 days are the weekly and monthly bars.
 * Pace needed (what is left ÷ days left) is shown beside it but never decides "met" (owner, 2026-12-19).
 * Habits are measured 1% better than the week before. Pure, so it is tested without a browser.
 */
import { addDays, diffDays } from "./plaindate.ts";
import type { Goal } from "./goals.ts";
import type { PlanItem } from "./plan.ts";

export interface Milestone { date: string; text: string; minutes: number; done?: boolean }
export interface GoalEffort {
  /** A goal, or a short-term label that plans carry (matched on the plan's label/category too). */
  kind: "goal" | "label";
  /** Target effort E in minutes; unset until set by hand or from Claude. */
  totalMin?: number;
  /** Time the owner can give per week, in minutes. */
  weeklyMin?: number;
  /** The date it should be finished by. */
  deadline?: string;
  /** The day it was set (the pace line starts here). */
  start: string;
  milestones?: Milestone[];
  source?: "owner" | "claude";
  /** Closed on this day (finished or stopped). */
  closed?: string;
  /**
   * Slice 122 (PBI 36): how the goal is done. Hours: `amount` hours of work (by `deadline` if set). Days, weeks, months,
   * years or a date: keep at it that long, `dailyMin` a day; the day is met by those minutes, not by 1% (owner, 2026-12-28).
   * Unset on goals saved before: they read as hours.
   */
  doneWhen?: DoneWhen;
  /** Slice 122: the goal's own action items, with no day or window yet. */
  actions?: import("./actions.ts").ActionItem[];
}
export type DoneWhenUnit = "hours" | "days" | "weeks" | "months" | "years" | "date";
export interface DoneWhen { unit: DoneWhenUnit; amount?: number; dailyMin?: number }
/** A goal kept at for a span (days to years, or to a date) is met each day by its minutes a day. */
export const dailyGoal = (e: GoalEffort | undefined): boolean => !!e?.doneWhen && e.doneWhen.unit !== "hours" && (e.doneWhen.dailyMin ?? 0) > 0;

export const isEffort = (g: Pick<Goal, "effort">): boolean => !!g.effort;
/** Money goals only (trips, races): what the forecast and money views show. */
export const moneyGoals = <T extends Pick<Goal, "effort">>(goals: readonly T[]): T[] => goals.filter((g) => !g.effort);

const stampMin = (a: string, b: string) => {
  const ms = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13) || 0, +s.slice(14, 16) || 0);
  return Math.max(0, Math.round((ms(b) - ms(a)) / 60000));
};
const hm = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
/** The minutes a plan counts for: clocked time when it was clocked, else its planned length. */
export function planEffortMin(i: PlanItem): number {
  const clocked = (i.sessions ?? []).reduce((s, x) => s + stampMin(x.in, x.out), 0) + (i.clock?.out ? stampMin(i.clock.in, i.clock.out) : 0);
  if (clocked > 0) return clocked;
  if (i.durationMin && i.durationMin > 0) return i.durationMin;
  if (i.start && i.time && hm(i.time) > hm(i.start)) return hm(i.time) - hm(i.start);
  return 0;
}
const isDone = (i: PlanItem) => i.status === "done" || (!i.status && !!i.done);
/** The day a done plan counts on. */
export const doneDay = (i: PlanItem): string | undefined => (i.doneAt ?? "").slice(0, 10) || i.due;

/** Plans that count for this goal: linked to it, or (for a label) carrying its name as their label. */
export function linkedPlans(g: Pick<Goal, "id" | "name" | "effort">, items: readonly PlanItem[]): PlanItem[] {
  const label = g.effort?.kind === "label" ? g.name.trim().toLowerCase() : null;
  return items.filter((i) => !i.dropped && (i.goalId === g.id || (!!label && !i.goalId && (i.category ?? "").trim().toLowerCase() === label)));
}
/** The target E: set, or the sum of the milestones' minutes for a goal measured in steps. */
export function targetMin(e: GoalEffort | undefined): number | null {
  if (!e) return null;
  if (e.totalMin && e.totalMin > 0) return e.totalMin;
  const m = (e.milestones ?? []).reduce((s, x) => s + x.minutes, 0);
  return m > 0 ? m : null;
}

export type EffortStatus = "no-target" | "done" | "closed" | "overdue" | "behind" | "on-pace" | "ahead";
export interface PeriodLine { min: number; target: number | null; met: boolean | null }
export interface EffortReport {
  total: number | null; doneMin: number; pct: number | null;
  /** The 1% floor in minutes a day. */
  floor: number | null;
  day: PeriodLine; week: PeriodLine; month: PeriodLine;
  year: { min: number; pct: number | null };
  /** Minutes a day needed to finish by the deadline, and as a share of E. */
  paceMin: number | null; pacePct: number | null; daysLeft: number | null;
  /** Today's done effort as a share of E, and minutes over the floor today. */
  todayPct: number | null; surplusMin: number;
  status: EffortStatus; streak: number;
  /** Slice 124: pause days kept in the streak (the first day missed in a week), newest first. */
  pauses: string[];
}

/** Monday of the week a day falls in. */
export function weekStart(day: string): string {
  const wd = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))).getUTCDay();
  return addDays(day, -((wd + 6) % 7));
}
/**
 * The streak with one pause day a week: counted back from today (or yesterday, while today is not met yet), a day
 * not met keeps the streak when it is the first day missed in its week (Monday to Sunday) since the goal started;
 * any other miss ends it. Pause days are not counted as streak days.
 */
export function streakWithPause(minByDay: (d: string) => number, floor: number, start: string, today: string): { streak: number; pauses: string[] } {
  const met = (d: string) => minByDay(d) >= floor - 1e-9;
  const firstMiss = (d: string) => { for (let x = (weekStart(d) > start ? weekStart(d) : start); x < d; x = addDays(x, 1)) if (!met(x)) return false; return true; };
  let streak = 0; const pauses: string[] = [], pending: string[] = [];
  for (let d = met(today) ? today : addDays(today, -1), k = 0; d >= start && k < 4000; d = addDays(d, -1), k++) {
    if (met(d)) { streak++; pauses.push(...pending); pending.length = 0; }
    else if (firstMiss(d)) pending.push(d);
    else break;
  }
  // A pause with no met day before it keeps nothing, so it is not shown.
  return { streak, pauses };
}

export function effortReport(g: Pick<Goal, "id" | "name" | "effort">, items: readonly PlanItem[], today: string): EffortReport {
  const e = g.effort;
  const total = targetMin(e);
  const done = linkedPlans(g, items).filter(isDone).map((i) => ({ day: doneDay(i), min: planEffortMin(i) })).filter((x) => x.day && x.day <= today) as Array<{ day: string; min: number }>;
  const sumFrom = (from: string) => done.filter((x) => x.day >= from && x.day <= today).reduce((s, x) => s + x.min, 0);
  const on = (d: string) => done.filter((x) => x.day === d).reduce((s, x) => s + x.min, 0);
  const doneMin = done.reduce((s, x) => s + x.min, 0);
  const floor = total ? (dailyGoal(e) ? e!.doneWhen!.dailyMin! : total / 100) : null;
  const line = (min: number, days: number): PeriodLine => ({ min, target: floor ? floor * days : null, met: floor ? min >= floor * days - 1e-9 : null });
  const day = line(on(today), 1), week = line(sumFrom(addDays(today, -6)), 7), month = line(sumFrom(addDays(today, -29)), 30);
  const year = { min: sumFrom(`${today.slice(0, 4)}-01-01`), pct: total ? sumFrom(`${today.slice(0, 4)}-01-01`) / total : null };
  const left = total ? Math.max(0, total - doneMin) : null;
  const daysLeft = e?.deadline ? diffDays(e.deadline, today) + 1 : null;
  const paceMin = left !== null && daysLeft !== null && daysLeft > 0 ? left / daysLeft : null;
  const first = done.reduce((m, x) => (x.day < m ? x.day : m), e?.start ?? today);
  const { streak, pauses } = floor ? streakWithPause(on, floor, first, today) : { streak: 0, pauses: [] as string[] };
  const todayPct = total ? day.min / total : null;
  let status: EffortStatus;
  if (e?.closed) status = "closed";
  else if (!total) status = "no-target";
  else if (doneMin >= total && !(dailyGoal(e) && e!.deadline && today < e!.deadline)) status = "done";
  else if (daysLeft !== null && daysLeft <= 0) status = "overdue";
  else if (e?.deadline) {
    const span = Math.max(1, diffDays(e.deadline, e.start) + 1), gone = Math.min(span, Math.max(0, diffDays(today, e.start)));
    const expected = (total * gone) / span;
    status = doneMin + 1e-9 < expected ? "behind" : day.min > floor! + 1e-9 ? "ahead" : "on-pace";
  } else status = week.met ? (day.min > floor! + 1e-9 ? "ahead" : "on-pace") : "behind";
  return {
    total, doneMin, pct: total ? Math.min(1, doneMin / total) : null, floor, day, week, month, year,
    paceMin, pacePct: paceMin !== null && total ? paceMin / total : null, daysLeft,
    todayPct, surplusMin: floor ? Math.max(0, day.min - floor) : 0, status, streak, pauses,
  };
}

/** "1.8 h", "45 min", "1 h 30 min". */
export function effortText(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r === 0 ? `${h} h` : m >= 600 ? `${(m / 60).toFixed(1).replace(/\.0$/, "")} h` : `${h} h ${r} min`;
}
export const pctText = (p: number | null) => (p === null ? "—" : `${(Math.round(p * 1000) / 10).toString()}%`);

/**
 * Plan mode's strip (owner, 2026-12-20): goals and labels still open, those due or behind today first
 * (today's 1% not met, behind pace, or past the deadline), the rest folded under "more".
 */
export function todayGoals(goals: readonly Goal[], items: readonly PlanItem[], today: string): { due: Array<{ goal: Goal; report: EffortReport }>; rest: Array<{ goal: Goal; report: EffortReport }> } {
  const open = goals.filter((g) => g.effort && !g.effort.closed && g.decision !== "dropped").map((goal) => ({ goal, report: effortReport(goal, items, today) }))
    .filter((x) => x.report.status !== "done");
  const rank: Record<EffortStatus, number> = { overdue: 0, behind: 1, "no-target": 2, "on-pace": 3, ahead: 4, done: 5, closed: 6 };
  const isDue = (x: { report: EffortReport }) => x.report.status === "overdue" || x.report.status === "behind" || x.report.status === "no-target" || x.report.day.met === false;
  const sorted = open.sort((a, b) => rank[a.report.status] - rank[b.report.status] || (a.goal.effort!.deadline ?? "9999").localeCompare(b.goal.effort!.deadline ?? "9999"));
  return { due: sorted.filter(isDue), rest: sorted.filter((x) => !isDue(x)) };
}

/** A habit (a repeating plan linked to a goal): this week against last week, aiming 1% better. */
export interface HabitWeek { text: string; goalId?: string; thisWeek: number; lastWeek: number; target: number; met: boolean; showUps: number }
export function habitWeeks(items: readonly PlanItem[], today: string): HabitWeek[] {
  const groups = new Map<string, PlanItem[]>();
  for (const i of items) if (!i.dropped && (i.habit || i.repeat)) { const k = `${i.goalId ?? ""}|${i.text.trim().toLowerCase()}`; groups.set(k, [...(groups.get(k) ?? []), i]); }
  return [...groups.values()].map((list) => {
    const sum = (from: string, to: string) => list.filter(isDone).filter((i) => { const d = doneDay(i); return !!d && d >= from && d <= to; }).reduce((s, i) => s + planEffortMin(i), 0);
    const thisWeek = sum(addDays(today, -6), today), lastWeek = sum(addDays(today, -13), addDays(today, -7));
    const target = lastWeek * 1.01;
    const showUps = list.filter(isDone).filter((i) => { const d = doneDay(i); return !!d && d >= addDays(today, -6) && d <= today; }).length;
    const first = list[0]!;
    return { text: first.text, ...(first.goalId ? { goalId: first.goalId } : {}), thisWeek, lastWeek, target, met: thisWeek > 0 && thisWeek + 1e-9 >= target, showUps };
  }).sort((a, b) => a.text.localeCompare(b.text));
}

// ---------------------------------------------------------------- Claude round trip
/** The goal's kind as told to Claude. */
export function effortKind(e: GoalEffort, today: string): "long term" | "short deadline" | "steps" | "label" {
  if (e.kind === "label") return "label";
  if (e.deadline && diffDays(e.deadline, today) <= 14) return "short deadline";
  if (!e.totalMin && (e.milestones ?? []).length) return "steps";
  return e.deadline ? "long term" : "steps";
}
/** The copy-ready message to Claude: goal name, dates and hours only (never money or other plans). */
export function targetMessage(g: Pick<Goal, "id" | "name" | "effort">, items: readonly PlanItem[], today: string): string {
  const e = g.effort!;
  const r = effortReport(g, items, today);
  const h = (m: number) => `${Math.round((m / 60) * 10) / 10}`;
  return [
    `NORTH asks: plan the effort for this ${e.kind === "label" ? "short-term label" : "goal"}.`,
    `Goal: ${g.name} · Kind: ${effortKind(e, today)} · Deadline: ${e.deadline ?? "none"} · Today: ${today}`,
    `Done so far: ${h(r.doneMin)} h of ${r.total ? `${h(r.total)} h` : "no target yet"}`,
    `Time I can give: ${e.weeklyMin ? `${h(e.weeklyMin)} h per week` : "not set, please suggest it"}`,
    "I aim to move at least 1% of the total effort forward every day.",
    "Reply ONLY in this block:",
    "NORTH-TARGET v1",
    "total_hours: <number>",
    "weekly_hours: <number>",
    "milestones:",
    "- <YYYY-MM-DD> | <milestone> | <hours>",
    "first_plans:",
    "- <plan title> | <minutes>",
    "notes: <one line>",
  ].join("\n");
}

export interface TargetReply { totalMin: number; weeklyMin?: number; milestones: Milestone[]; firstPlans: Array<{ text: string; minutes: number }>; notes?: string }
const num = (s: string) => { const n = Number(s.trim().replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
/** Read Claude's reply; anything broken or edited is refused with the reason, and nothing changes. */
export function parseTarget(text: string): { ok: true; reply: TargetReply } | { ok: false; error: string } {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.replace(/^\s*(?:```\w*)?\s*/, "").trimEnd());
  const at = lines.findIndex((l) => l.trim() === "NORTH-TARGET v1");
  if (at < 0) return { ok: false, error: "No NORTH-TARGET v1 block found. Paste Claude's whole reply." };
  let total: number | undefined, weekly: number | undefined, notes: string | undefined, section: "milestones" | "first_plans" | null = null;
  const milestones: Milestone[] = [], firstPlans: Array<{ text: string; minutes: number }> = [];
  for (let n = at + 1; n < lines.length; n++) {
    const l = lines[n]!.trim();
    if (!l || l === "```") continue;
    const kv = /^([a-z_]+):\s*(.*)$/.exec(l);
    if (kv) {
      const [, k, v] = kv as unknown as [string, string, string];
      if (k === "total_hours") { total = num(v); if (!(total > 0 && total <= 10000)) return { ok: false, error: `total_hours must be a number of hours above 0 (line ${n + 1}).` }; section = null; }
      else if (k === "weekly_hours") { if (v.trim() && !v.includes("<")) { weekly = num(v); if (!(weekly > 0 && weekly <= 168)) return { ok: false, error: `weekly_hours must be between 0 and 168 (line ${n + 1}).` }; } section = null; }
      else if (k === "milestones" || k === "first_plans") section = k;
      else if (k === "notes") { notes = v.trim() && !v.includes("<one line>") ? v.trim().slice(0, 300) : undefined; section = null; }
      else return { ok: false, error: `Unknown line "${k}" (line ${n + 1}). The block may have been edited.` };
      continue;
    }
    if (l.startsWith("-") && section) {
      const parts = l.slice(1).split("|").map((x) => x.trim());
      if (parts.some((p) => p.startsWith("<"))) continue; // an unfilled template line
      if (section === "milestones") {
        const [date, what, hours] = parts;
        if (parts.length !== 3 || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") || !what || !(num(hours ?? "") > 0)) return { ok: false, error: `Milestone line ${n + 1} should read "- YYYY-MM-DD | milestone | hours".` };
        milestones.push({ date: date!, text: what.slice(0, 120), minutes: Math.round(num(hours!) * 60) });
      } else {
        const [what, minutes] = parts;
        const m = num(minutes ?? "");
        if (parts.length !== 2 || !what || !(m >= 1 && m <= 600)) return { ok: false, error: `First plan line ${n + 1} should read "- plan title | minutes" (1–600).` };
        firstPlans.push({ text: what.slice(0, 200), minutes: Math.round(m) });
      }
      continue;
    }
    return { ok: false, error: `Line ${n + 1} is not part of the NORTH-TARGET block.` };
  }
  if (total === undefined) return { ok: false, error: "total_hours is missing." };
  return { ok: true, reply: { totalMin: Math.round(total * 60), ...(weekly ? { weeklyMin: Math.round(weekly * 60) } : {}), milestones, firstPlans, ...(notes ? { notes } : {}) } };
}

/** Apply an approved reply: the target and milestones on the goal, the first plans as linked plans for today. */
export function applyTarget(goal: Goal, reply: TargetReply, today: string, ids: () => string, at: string): { goal: Goal; plans: PlanItem[] } {
  const effort: GoalEffort = { ...goal.effort!, totalMin: reply.totalMin, ...(reply.weeklyMin ? { weeklyMin: reply.weeklyMin } : {}), milestones: reply.milestones.length ? reply.milestones : goal.effort!.milestones, source: "claude" };
  const plans: PlanItem[] = reply.firstPlans.map((p) => ({ id: ids(), kind: "task", text: p.text, due: today, durationMin: p.minutes, goalId: goal.id, status: "committed", createdAt: at }));
  return { goal: { ...goal, effort, updatedAt: at, history: [{ at, text: `Target ${effortText(reply.totalMin)} from Claude` }, ...(goal.history ?? [])].slice(0, 30) }, plans };
}

/** A new effort goal or label. */
export function newEffortGoal(id: string, name: string, kind: "goal" | "label", today: string, at: string, opts: { deadline?: string; totalMin?: number; weeklyMin?: number } = {}): Goal {
  return {
    id, name: name.trim().slice(0, 120), decision: "decided", costs: {}, inPlan: false, order: 0, createdAt: at, updatedAt: at,
    effort: { kind, start: today, ...(opts.deadline ? { deadline: opts.deadline } : {}), ...(opts.totalMin ? { totalMin: opts.totalMin, source: "owner" as const } : {}), ...(opts.weeklyMin ? { weeklyMin: opts.weeklyMin } : {}) },
  };
}
/** Turn a label into a goal; plans that carried the label are linked so their done minutes stay. */
export function promoteLabel(goal: Goal, items: readonly PlanItem[], at: string): { goal: Goal; items: PlanItem[] } {
  const ids = new Set(linkedPlans(goal, items).map((i) => i.id));
  return { goal: { ...goal, effort: { ...goal.effort!, kind: "goal" }, updatedAt: at }, items: items.map((i) => (ids.has(i.id) ? { ...i, goalId: goal.id } : i)) };
}
/** Past the deadline: give it more days, or close it. */
export const extendGoal = (g: Goal, deadline: string, at: string): Goal => ({ ...g, effort: { ...g.effort!, deadline }, updatedAt: at, history: [{ at, text: `Deadline moved to ${deadline}` }, ...(g.history ?? [])].slice(0, 30) });
export const closeGoal = (g: Goal, today: string, at: string): Goal => ({ ...g, effort: { ...g.effort!, closed: today }, updatedAt: at, history: [{ at, text: "Closed" }, ...(g.history ?? [])].slice(0, 30) });
