/**
 * Slice 73: a window's velocity. For each day it covers: the plan (tasks due and money planned by then) and
 * what happened (tasks done and money spent by then, up to today), plus one sentence on what to do.
 */
import { windowDays, type CostLine } from "./budget.ts";
import { addDays, diffDays } from "./plaindate.ts";
import { statusOf, type PlanItem } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import { plannedMinutes } from "./daywindows.ts";
import { fmtMin, spanLastDay } from "./focus.ts";

export interface Velocity {
  days: string[];
  /** Index of today among the days: -1 before the window, days.length after it. */
  at: number;
  tasks: { plan: number[]; done: Array<number | null>; total: number; planNow: number; doneNow: number };
  money: { plan: number[]; spent: Array<number | null>; total: number; planNow: number; spentNow: number };
  /** Slice 79: the same plans as time as currency sees them, for the side-by-side summary. */
  minutes: { planned: number; earned: number };
  status: "not started" | "ahead" | "on track" | "behind" | "ended";
  advice: string;
  next?: PlanItem;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const cumulate = (days: string[], at: (d: string) => number) => { let t = 0; return days.map((d) => (t = r2(t + at(d)))); };

export function windowVelocity(w: TimeWindow, items: readonly PlanItem[], today: string): Velocity {
  const days = windowDays(w), first = days[0]!, last = days.at(-1)!;
  const at = today < first ? -1 : today > last ? days.length : diffDays(today, first);
  const mine = items.filter((i) => i.windowId === w.id && !i.dropped && i.kind !== "north");
  // A task with no day inside the window is due by its last day.
  const dueOn = (i: PlanItem) => (i.due && i.due >= first && i.due <= last ? i.due : last);
  const doneOn = (i: PlanItem) => { const d = (i.doneAt ?? "").slice(0, 10) || today; return d < first ? first : d; };
  const done = mine.filter((i) => statusOf(i) === "done");
  const taskPlan = cumulate(days, (d) => mine.filter((i) => dueOn(i) === d).length);
  const taskDone = cumulate(days, (d) => done.filter((i) => doneOn(i) === d).length).map((n, k) => (k <= at ? n : null));
  const lines = w.budget?.on ? w.budget.lines : [];
  const inWin = (d?: string) => (d && d >= first && d <= last ? d : undefined);
  const planDay = (l: CostLine) => inWin(l.day) ?? first;
  const spentDay = (l: CostLine) => inWin(l.day) ?? inWin(l.paidOn) ?? (l.paidOn && l.paidOn > last ? last : first);
  const planned = lines.filter((l) => l.source !== "spent"), spent = lines.filter((l) => l.source === "spent");
  const moneyPlan = cumulate(days, (d) => planned.filter((l) => planDay(l) === d).reduce((s, l) => s + l.amount, 0));
  const moneySpent = cumulate(days, (d) => spent.filter((l) => spentDay(l) === d).reduce((s, l) => s + l.amount, 0)).map((n, k) => (k <= at ? n : null));
  const k = Math.min(Math.max(at, 0), days.length - 1);
  const tasks = { plan: taskPlan, done: taskDone, total: mine.length, planNow: at < 0 ? 0 : taskPlan[k]!, doneNow: done.length };
  const money = { plan: moneyPlan, spent: moneySpent, total: r2(planned.reduce((s, l) => s + l.amount, 0)), planNow: at < 0 ? 0 : moneyPlan[k]!, spentNow: r2(spent.reduce((s, l) => s + l.amount, 0)) };
  const next = mine.filter((i) => statusOf(i) !== "done").sort((a, b) => dueOn(a).localeCompare(dueOn(b)))[0];
  const tDiff = tasks.doneNow - tasks.planNow, mDiff = r2(money.spentNow - money.planNow);
  const money$ = money.total > 0 || money.spentNow > 0;
  let status: Velocity["status"], advice: string;
  if (at < 0) {
    const n = diffDays(first, today);
    status = "not started";
    advice = `Starts in ${n} day${n === 1 ? "" : "s"}. ${tasks.doneNow} of ${tasks.total} tasks done${money$ ? `, ${$(money.spentNow)} of ${$(money.total)} paid` : ""} so far.${next ? ` Next: ${next.text}.` : ""}`;
  } else if (at >= days.length) {
    status = "ended";
    advice = `Ended. ${tasks.doneNow} of ${tasks.total} tasks done${money$ ? `; spent ${$(money.spentNow)} of ${$(money.total)} planned` : ""}.`;
  } else {
    status = tDiff > 0 ? "ahead" : tDiff < 0 ? "behind" : "on track";
    const t = tDiff > 0 ? `Ahead by ${tDiff} task${tDiff === 1 ? "" : "s"}` : tDiff < 0 ? `Behind by ${-tDiff} task${tDiff === -1 ? "" : "s"}` : "Tasks on plan";
    const left = days.length - at;
    const m = !money$ ? "" : mDiff > 0 ? `, ${$(mDiff)} over plan so far: keep the next ${left} day${left === 1 ? "" : "s"} to ${$(Math.max(0, money.total - money.spentNow) / left)} a day` : mDiff < 0 ? `, ${$(-mDiff)} under plan so far` : ", money on plan";
    advice = `${t}${m}.${tDiff < 0 && next ? ` Do "${next.text}" next.` : ""}`;
  }
  const minutes = { planned: mine.reduce((s, i) => s + plannedMinutes(i), 0), earned: done.reduce((s, i) => s + plannedMinutes(i), 0) };
  return { days, at, tasks, money, minutes, status, advice, ...(next ? { next } : {}) };
}

/** "in 7 days", "day 2 of 6", "ended". */
export function windowWhenLabel(w: Pick<TimeWindow, "start" | "end">, today: string): string {
  const days = windowDays(w), first = days[0]!, last = days.at(-1)!;
  if (today < first) { const n = diffDays(first, today); return n === 1 ? "tomorrow" : `in ${n} days`; }
  if (today > last) return addDays(last, 1) === today ? "ended yesterday" : "ended";
  return `day ${diffDays(today, first) + 1} of ${days.length}`;
}

/** Slice 79: one window in a sentence for each measure, to show side by side. */
export function measuresOfWindow(v: Velocity): { velocity: string; currency: string } {
  const money$ = v.money.total > 0 || v.money.spentNow > 0;
  const velocity = `${v.status[0]!.toUpperCase()}${v.status.slice(1)} · ${v.tasks.doneNow} of ${v.tasks.total} task${v.tasks.total === 1 ? "" : "s"}${money$ ? ` · ${$(v.money.spentNow)} of ${$(v.money.total)}` : ""}`;
  const currency = v.minutes.planned ? `${fmtMin(v.minutes.earned)} earned of ${fmtMin(v.minutes.planned)} planned (${Math.round((v.minutes.earned / v.minutes.planned) * 100)}%)` : "No planned minutes in this window yet";
  return { velocity, currency };
}

/** Slice 79: every window over days still ahead or running (as Compass lists them), counted by velocity status. */
export function velocitySummary(windows: readonly TimeWindow[], items: readonly PlanItem[], today: string): string {
  const spans = windows.filter((w) => w.level === "span" && !w.closed && spanLastDay(w) >= today);
  if (!spans.length) return "No trip or event windows ahead";
  const n: Record<string, number> = {};
  for (const w of spans) { const st = windowVelocity(w, items, today).status; n[st] = (n[st] ?? 0) + 1; }
  const parts = (["behind", "on track", "ahead", "not started"] as const).filter((k) => n[k]).map((k) => `${n[k]} ${k}`);
  return `${spans.length} window${spans.length === 1 ? "" : "s"}: ${parts.join(", ")}`;
}
