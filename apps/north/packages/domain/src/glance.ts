/**
 * Slice 125 (PBI 6): the glance row at the top of Today: Time left · Money left · 1% today · Next.
 * Every figure is worked out from what is already stored; nothing new is saved.
 */
import type { Goal } from "./goals.ts";
import type { PlanItem } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import type { Ledger } from "./currency.ts";
import type { BudgetStatus } from "./daybudget.ts";
import { todayGoals } from "./onepercent.ts";
import { leftToday } from "./goalnow.ts";

export interface GlanceTime { left: number; planned: number; done: number }
export type GlanceMoney =
  | { state: "none" }
  | { state: "within" | "close" | "warn"; left: number; limit: number }
  | { state: "over"; over: number; limit: number };
export interface GlanceOne { goals: number; met: number; toGo: number; pct: number }
export type GlanceNext = { windowId: string; title: string; start: string } | { free: true; until: string | null };
export interface Glance { time: GlanceTime; money: GlanceMoney; one: GlanceOne | null; next: GlanceNext }

/** Time left: what today's plans still need (planned minus done), as Today at a glance has it. */
export function glanceTime(book: Pick<Ledger, "scheduled" | "done" | "left">): GlanceTime {
  return { left: Math.max(0, book.left), planned: book.scheduled, done: book.done };
}

/** Money left: the daily limit less what is spent. No limit is unknown, never $0. */
export function glanceMoney(s: Pick<BudgetStatus, "state" | "limit" | "left">): GlanceMoney {
  if (s.state === "none" || s.limit === null || s.left === null) return { state: "none" };
  if (s.state === "over") return { state: "over", over: -s.left, limit: s.limit };
  return { state: s.state, left: s.left, limit: s.limit };
}

/** 1% today: how many open goals with a target met today's 1%, the minutes still to go, and the ring's fill. */
export function glanceOne(goals: readonly Goal[], items: readonly PlanItem[], today: string): GlanceOne | null {
  const { due, rest } = todayGoals(goals, items, today);
  const all = [...due, ...rest].filter((x) => x.report.floor !== null && x.report.floor > 0);
  if (!all.length) return null;
  const need = all.reduce((s, x) => s + x.report.floor!, 0);
  const got = all.reduce((s, x) => s + Math.min(x.report.day.min, x.report.floor!), 0);
  return { goals: all.length, met: all.filter((x) => x.report.day.met).length, toGo: all.reduce((s, x) => s + (leftToday(x.report) ?? 0), 0), pct: need ? Math.min(1, got / need) : 0 };
}

/** Next: the next window to start today; while a window runs, the one after it. None left: free until the day ends. */
export function glanceNext(windows: readonly TimeWindow[], today: string, now: string, dayEnd: string | null): GlanceNext {
  const n = now.slice(0, 16);
  const next = windows.filter((w) => !w.level && !w.closed && w.date === today && w.start.slice(0, 16) > n)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  if (next) return { windowId: next.id, title: next.title, start: next.start.slice(11, 16) };
  return { free: true, until: dayEnd && `${today}T${dayEnd}` > n ? dayEnd : null };
}
