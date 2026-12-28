/**
 * What NORTH sends to its own server on Vercel (slice 33, ADR-0020): reminder texts for push
 * notifications and a plan snapshot for the Claude connector. Plans, windows and goal names only —
 * never amounts, accounts, transactions or trips.
 */
import { shiftStamp, upcomingNudges, type AlertTarget } from "./alerts.ts";
import type { Goal } from "./goals.ts";
import { addDays } from "./plaindate.ts";
import { statusOf, type PlanItem } from "./plan.ts";
import { STYLES, stats, windowTarget, type Routine, type Stats, type TimeWindow } from "./windows.ts";
import { clockTarget } from "./focus.ts";

export interface PushNudge { id: string; at: string; title: string; body: string; route: string }

/** Reminders for the next `days` days as the server stores them. Goal reminders carry no costs. */
export function pushNudges(items: readonly PlanItem[], goals: readonly Goal[], windows: readonly TimeWindow[], now: string, days = 30, more: readonly AlertTarget[] = []): PushNudge[] {
  const until = shiftStamp(now.slice(0, 16), days * 1440);
  // Close alerts, and clock-in reminders for windows set for later (slice 44).
  const extra = [...windows.map((w) => windowTarget(w, items)), ...windows.map((w) => clockTarget(w)), ...more].filter((t): t is AlertTarget => !!t);
  return upcomingNudges(items, goals, now, extra).filter((n) => n.at <= until).map((n) => ({
    id: `${n.key}.${n.at.replace(/\D/g, "")}`.replace(/[^\w:.-]/g, "_").slice(0, 160),
    at: n.at,
    title: n.title,
    // A goal's detail line holds its cost; the server only gets the motivation.
    body: n.key.startsWith("goal:") || n.key.startsWith("decide:") ? n.motivation : `${n.body}\n${n.motivation}`,
    route: n.route,
  }));
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const round1 = (x: number) => Math.round(x * 10) / 10;

function summary(s: Stats) {
  return {
    score: s.score === null ? null : Math.round(s.score * 100) / 100, target: 0.85, criteriaMet: round1(s.met), criteriaPlanned: s.planned,
    windowsClosed: s.windowsClosed, windowsTotal: s.windowsTotal, focus: s.focus, sleepHoursPerNight: s.sleepMinPerNight === null ? null : round1(s.sleepMinPerNight / 60),
    carryRate: s.carryRate, byKind: s.byCategory.filter((c) => c.plannedMin).map((c) => ({ kind: c.id, plannedMin: c.plannedMin, doneMin: c.doneMin })),
    bestHours: s.byHour.filter((h) => h.score !== null).sort((a, b) => b.score! - a.score!).slice(0, 3).map((h) => ({ from: `${String(h.hour).padStart(2, "0")}:00`, score: h.score })),
  };
}

/** The planning picture Claude reads through the connector: 14 days back to 14 days ahead. */
export function planSnapshot(r: Routine, windows: readonly TimeWindow[], items: readonly PlanItem[], today: string, syncedAt: string) {
  const from = addDays(today, -14), to = addDays(today, 14);
  const text = (id: string) => items.find((i) => i.id === id)?.text;
  const week = stats(windows, items, addDays(today, -6), today);
  return {
    version: 1 as const, today, weekday: DAY_NAMES[new Date(`${today}T12:00:00Z`).getUTCDay()], syncedAt,
    routine: {
      style: r.style, styleLabel: STYLES.find((s) => s.id === r.style)?.label, growthWindowMin: r.windowMin, wakingDay: `${r.dayStart}–${r.dayEnd}`, closeAlertsMin: r.alerts,
      mustHaves: r.mustHaves.map((m) => ({ title: m.title, kind: m.category, start: m.start, end: m.end, days: m.days.map((d) => DAY_NAMES[d]) })),
    },
    windows: windows.filter((w) => w.date >= from && w.date <= to).sort((a, b) => a.start.localeCompare(b.start)).map((w) => ({
      date: w.date, start: w.start.slice(11, 16), end: w.end.slice(11, 16), ...(w.end.slice(0, 10) !== w.date ? { endsNextDay: true } : {}),
      title: w.title, kind: w.category, must: w.must, source: w.source ?? "owner",
      criteria: w.criteria.map((c) => ({ text: c.text, ...(c.target ? { target: c.target, count: c.count ?? 0 } : {}), ...(c.outcome ? { outcome: c.outcome } : {}) })),
      plans: w.itemIds.map(text).filter((t): t is string => !!t),
      closed: w.closed ? { score: w.closed.score, focus: w.closed.focus ?? null } : null,
    })),
    last7Days: summary(week),
    todayStats: summary(stats(windows, items, today, today)),
    openPlans: items.filter((i) => statusOf(i) !== "done" && !i.dropped).slice(0, 100).map((i) => ({
      text: i.text, ...(i.due ? { due: i.due } : {}), ...(i.time ? { time: i.time } : {}), ...(i.priority ? { priority: i.priority } : {}),
      ...(i.carried ? { carried: i.carried } : {}), inWindow: !!i.windowId,
    })),
    stuck: week.stuck.map((i) => ({ text: i.text, carried: i.carried ?? 0 })),
  };
}
export type PlanSnapshot = ReturnType<typeof planSnapshot>;

/** A proposal Claude sent through the connector, as the server keeps it until the owner decides. */
export interface Proposal {
  id: string; at: string; note: string;
  windows: Array<{ date: string; start: string; end: string; title: string; category: string; must: boolean; criteria: Array<{ text: string; target?: number }> }>;
  plans: Array<{ text: string; due?: string; priority?: "high" | "medium" | "low" }>;
}
