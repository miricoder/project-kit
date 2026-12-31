/**
 * Slice 150 (FEAT-PLAN-002, PBI-4/5/6): time as a currency. One Effective Hour (EH) is an hour worked at 1.0×.
 * A plan's kind of time gives its multiplier (Deep work 1.4×, Admin 1.0×, Shallow 0.7× …); you can set your own
 * on a plan (0.5–1.5×). Recovery is counted apart and never burns productive time. Everything here is derived
 * from plans, windows and the routine: nothing is stored but your hourly value, your daily budgets and, on a
 * plan, its kind, multiplier and what it is worth to you.
 */
import type { PlanItem } from "./plan.ts";
import { statusOf } from "./plan.ts";
import type { Routine, TimeWindow, WindowCategory } from "./windows.ts";
import { minutesBetween } from "./windows.ts";
import { planSessions } from "./focus.ts";
import { planCostSum } from "./plancosts.ts";
import { addDays, diffDays, eachDay } from "./plaindate.ts";

export type TimeKind = "deep" | "admin" | "learning" | "shallow" | "recovery" | "buffer";
export interface KindInfo { id: TimeKind; label: string; short: string; mult: number; min: number; max: number; color: string; budgetMin: number }
export const TIME_KINDS: readonly KindInfo[] = [
  { id: "deep", label: "Deep work", short: "Deep", mult: 1.4, min: 1.3, max: 1.5, color: "#a77bff", budgetMin: 120 },
  { id: "admin", label: "Focused admin", short: "Admin", mult: 1.0, min: 0.9, max: 1.1, color: "#e4a93a", budgetMin: 90 },
  { id: "learning", label: "Learning", short: "Learning", mult: 1.2, min: 1.1, max: 1.3, color: "#45bfff", budgetMin: 60 },
  { id: "shallow", label: "Shallow work", short: "Shallow", mult: 0.7, min: 0.6, max: 0.8, color: "#ff7a6e", budgetMin: 30 },
  { id: "recovery", label: "Recovery", short: "Recovery", mult: 0, min: 0, max: 0, color: "#27b07d", budgetMin: 60 },
  { id: "buffer", label: "Buffer", short: "Buffer", mult: 0.8, min: 0.6, max: 1.0, color: "#9aa8b8", budgetMin: 30 },
];
export const kindInfo = (k: TimeKind): KindInfo => TIME_KINDS.find((x) => x.id === k) ?? TIME_KINDS[1]!;
export const MULT_MIN = 0.5, MULT_MAX = 1.5;

/** What you keep about time as money: your hourly value and minutes a day per kind. Optional; synced as a doc. */
export interface TimeMoney { hourMinor?: number; budgets?: Partial<Record<TimeKind, number>> }

const WIN_KIND: Partial<Record<WindowCategory, TimeKind>> = { work: "admin", growth: "deep", chores: "shallow", self: "recovery", training: "recovery", meals: "recovery", sleep: "recovery" };
const WORDS: Array<[RegExp, TimeKind]> = [
  [/\b(deep|strategy|strategic|design|write|writing|draft|analysis|analy[sz]e|research|build|code|coding|plan(ning)? the)\b/i, "deep"],
  [/\b(learn|learning|course|study|lesson|read(ing)?|practice)\b/i, "learning"],
  [/\b(rest|nap|walk|break|meditat\w*|stretch|recover\w*|lunch|dinner|breakfast)\b/i, "recovery"],
  [/\b(inbox|email|emails|slack|messages|scroll\w*|tidy|errand\w*)\b/i, "shallow"],
  [/\b(admin|call|calls|pay|bill|bills|invoice|book|booking|forms?|meeting|review|notes)\b/i, "admin"],
];
/** A plan's kind: yours if set, else a simple rule from its words, else from its window's category (Admin if none). */
export function timeKindOf(i: Pick<PlanItem, "text"> & { timeKind?: TimeKind }, w?: Pick<TimeWindow, "category" | "rest"> | null): { kind: TimeKind; guessed: boolean } {
  if (i.timeKind) return { kind: i.timeKind, guessed: false };
  for (const [re, k] of WORDS) if (re.test(i.text)) return { kind: k, guessed: true };
  if (w?.rest) return { kind: "recovery", guessed: true };
  return { kind: (w && WIN_KIND[w.category]) ?? "admin", guessed: true };
}
export const multOf = (i: { mult?: number }, kind: TimeKind): number =>
  kind === "recovery" ? 0 : i.mult !== undefined ? Math.min(MULT_MAX, Math.max(MULT_MIN, i.mult)) : kindInfo(kind).mult;

/** Real minutes worked on a plan by the day each session started; a plan ticked done with no clock counts its planned length on its day. */
export function minutesByDay(i: PlanItem, now: string): Map<string, number> {
  const m = new Map<string, number>();
  const ss = planSessions(i);
  for (const s of ss) { const d = s.in.slice(0, 10); m.set(d, (m.get(d) ?? 0) + Math.max(0, minutesBetween(s.in, s.out ?? now.slice(0, 16)))); }
  if (!ss.length && statusOf(i) === "done" && i.durationMin) { const d = i.doneAt?.slice(0, 10) ?? i.due; if (d) m.set(d, (m.get(d) ?? 0) + i.durationMin); }
  return m;
}

export interface TimeLedger { kind: TimeKind; guessed: boolean; mult: number; plannedMin: number; actualMin: number; effMin: number; recoveryMin: number; moneyMinor: number; valueMinor: number | null; worthMinor?: number; roi: number | null }
/** The dual ledger of one plan (PBI-6): money it costs, time it takes, the effective time and what that time is worth. */
export function planLedger(i: PlanItem, w: Pick<TimeWindow, "category" | "rest"> | null | undefined, now: string, hourMinor: number | null, from?: string, to?: string): TimeLedger {
  const { kind, guessed } = timeKindOf(i, w), mult = multOf(i, kind);
  let actualMin = 0;
  for (const [d, n] of minutesByDay(i, now)) if ((!from || d >= from) && (!to || d <= to)) actualMin += n;
  const effMin = Math.round(actualMin * mult), recoveryMin = kind === "recovery" ? actualMin : 0;
  const valueMinor = hourMinor === null ? null : Math.round((effMin / 60) * hourMinor);
  const roi = i.worthMinor && effMin > 0 && hourMinor ? Math.round((i.worthMinor / ((effMin / 60) * hourMinor)) * 10) / 10 : null;
  return { kind, guessed, mult, plannedMin: i.durationMin ?? 0, actualMin, effMin, recoveryMin, moneyMinor: planCostSum(i).total, valueMinor, ...(i.worthMinor ? { worthMinor: i.worthMinor } : {}), roi };
}

export const fmtDur = (m: number): string => { const r = Math.max(0, Math.round(m)); return r >= 60 ? `${Math.floor(r / 60)}h${r % 60 ? ` ${String(r % 60).padStart(2, "0")}m` : ""}` : `${r}m`; };
export const fmtMult = (x: number): string => `${(Math.round(x * 10) / 10).toFixed(1)}×`;
/** The chip on a plan, money and time side by side: "$5.80 · 25m · Deep 1.4×". The time is what was worked, else what is planned. */
export function ledgerChip(l: TimeLedger, money: (minor: number) => string): string {
  const t = l.actualMin || l.plannedMin;
  return [l.moneyMinor ? money(l.moneyMinor) : "", t ? fmtDur(t) : "", l.kind === "recovery" ? "Recovery" : `${kindInfo(l.kind).short} ${fmtMult(l.mult)}`].filter(Boolean).join(" · ");
}

// ---------------------------------------------------------------- the day and its horizons
const toMin = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
/** Fixed commitments on a day: the routine's must-haves (not sleep) inside the waking day, as [start, end) minutes. */
function fixedOn(r: Routine, date: string): Array<[number, number]> {
  const a = toMin(r.dayStart), b = toMin(r.dayEnd) || 1440, wd = weekday(date);
  return r.mustHaves.filter((m) => m.category !== "sleep" && m.days.includes(wd)).map((m) => {
    const s = toMin(m.start), e = toMin(m.end) <= s ? 1440 : toMin(m.end);
    return [Math.max(a, s), Math.min(b, e)] as [number, number];
  }).filter(([s, e]) => e > s);
}
/** Free (not fixed) waking minutes on a day from minute `fromMin` on. */
export function freeMinutes(r: Routine, date: string, fromMin = 0): number {
  const a = Math.max(toMin(r.dayStart), fromMin), b = toMin(r.dayEnd) || 1440;
  if (b <= a) return 0;
  let busy = 0;
  const parts = fixedOn(r, date).map(([s, e]) => [Math.max(s, a), Math.min(e, b)] as [number, number]).filter(([s, e]) => e > s).sort((x, y) => x[0] - y[0]);
  let end = a;
  for (const [s, e] of parts) { const s2 = Math.max(s, end); if (e > s2) { busy += e - s2; end = e; } }
  return b - a - busy;
}

/** Your average multiplier over productive time worked in the 30 days to `today`; 1.0× when there is none yet. */
export function usualMult(items: readonly PlanItem[], windows: readonly TimeWindow[], today: string, now: string): number {
  const from = addDays(today, -29); let a = 0, e = 0;
  const win = new Map(windows.map((w) => [w.id, w]));
  for (const i of items) {
    if (i.dropped) continue;
    const l = planLedger(i, i.windowId ? win.get(i.windowId) : null, now, null, from, today);
    if (l.kind === "recovery" || !l.actualMin) continue;
    a += l.actualMin; e += l.effMin;
  }
  return a ? Math.round((e / a) * 100) / 100 : 1;
}

export interface HourValue { minor: number | null; from: "you" | "income" | "none" }
/** Your productive hour's worth: yours if set, else what your running income pays an hour (suggested), else none. */
export function hourValue(tm: TimeMoney | undefined, incomeHourMinor: number | null): HourValue {
  if (tm?.hourMinor && tm.hourMinor > 0) return { minor: tm.hourMinor, from: "you" };
  if (incomeHourMinor && incomeHourMinor > 0) return { minor: incomeHourMinor, from: "income" };
  return { minor: null, from: "none" };
}

export interface KindRow { kind: TimeKind; actualMin: number; effMin: number; budgetMin: number; plans: string[] }
export interface TimeSpan {
  from: string; to: string; days: number;
  spentMin: number; effMin: number; recoveryMin: number; moneyMinor: number; valueMinor: number | null;
  /** 0–100: the multiplier of time worked, where 1.5× all along is 100 (recovery not counted). Null with nothing worked. */
  score: number | null;
  kinds: KindRow[];
  /** By day, minutes per kind (for the heatmap). */
  byDay: Array<{ date: string; min: Record<TimeKind, number> }>;
  alerts: string[];
}
const zero = (): Record<TimeKind, number> => ({ deep: 0, admin: 0, learning: 0, shallow: 0, recovery: 0, buffer: 0 });
export const budgetOfKind = (tm: TimeMoney | undefined, k: TimeKind): number => tm?.budgets?.[k] ?? kindInfo(k).budgetMin;

/** Time spent from `from` to `to` (dates, both in): by kind against your budget, effective hours, value and score. */
export function timeSpan(items: readonly PlanItem[], windows: readonly TimeWindow[], from: string, to: string, now: string, tm: TimeMoney | undefined, hourMinor: number | null): TimeSpan {
  const win = new Map(windows.map((w) => [w.id, w]));
  const days = diffDays(to, from) + 1;
  const kinds = new Map<TimeKind, KindRow>(TIME_KINDS.map((k) => [k.id, { kind: k.id, actualMin: 0, effMin: 0, budgetMin: budgetOfKind(tm, k.id) * days, plans: [] }]));
  const dayMap = new Map<string, Record<TimeKind, number>>(eachDay(from, to).map((d) => [d, zero()]));
  let spent = 0, eff = 0, rec = 0, money = 0, prodMin = 0;
  for (const i of items) {
    if (i.dropped) continue;
    const w = i.windowId ? win.get(i.windowId) : null;
    const { kind } = timeKindOf(i, w), mult = multOf(i, kind);
    let a = 0;
    for (const [d, n] of minutesByDay(i, now)) if (d >= from && d <= to) { a += n; const row = dayMap.get(d); if (row) row[kind] += n; }
    const c = planCostSum(i).total, day = i.due ?? i.doneAt?.slice(0, 10);
    if (c && day && day >= from && day <= to) money += c;
    if (!a) continue;
    const k = kinds.get(kind)!; k.actualMin += a; k.effMin += Math.round(a * mult); k.plans.push(i.id);
    spent += a; eff += Math.round(a * mult);
    if (kind === "recovery") rec += a; else prodMin += a;
  }
  const rows = [...kinds.values()];
  const alerts: string[] = [];
  for (const r of rows) {
    if ((r.kind === "shallow" || r.kind === "buffer") && r.actualMin > r.budgetMin) alerts.push(`${kindInfo(r.kind).label} is ${fmtDur(r.actualMin - r.budgetMin)} over its budget.`);
    if (r.kind === "deep" && to < now.slice(0, 10) && r.actualMin < r.budgetMin) alerts.push(`Deep work was ${fmtDur(r.budgetMin - r.actualMin)} under its budget.`);
  }
  return {
    from, to, days, spentMin: spent, effMin: eff, recoveryMin: rec, moneyMinor: money,
    valueMinor: hourMinor === null ? null : Math.round((eff / 60) * hourMinor),
    score: prodMin ? Math.min(100, Math.round((eff / (prodMin * 1.5)) * 100)) : null,
    kinds: rows, byDay: [...dayMap.entries()].map(([date, min]) => ({ date, min })), alerts,
  };
}

export interface TimeToday { leftMin: number; wealthEh: number; valueLeftMinor: number | null; spentMin: number; effMin: number; score: number | null; wakeMin: number; mult: number }
/** Today: free waking minutes left, the effective hours they hold at your usual multiplier and their value, and what was spent. */
export function timeToday(items: readonly PlanItem[], windows: readonly TimeWindow[], r: Routine, today: string, now: string, tm: TimeMoney | undefined, hourMinor: number | null): TimeToday {
  const nowMin = now.slice(0, 10) === today ? toMin(now.slice(11, 16)) : now.slice(0, 10) < today ? 0 : 1440;
  const leftMin = freeMinutes(r, today, nowMin), mult = usualMult(items, windows, today, now);
  const wealthEh = Math.round((leftMin / 60) * mult * 10) / 10;
  const s = timeSpan(items, windows, today, today, now, tm, hourMinor);
  return { leftMin, wealthEh, valueLeftMinor: hourMinor === null ? null : Math.round(wealthEh * hourMinor), spentMin: s.spentMin, effMin: s.effMin, score: s.score,
    wakeMin: (toMin(r.dayEnd) || 1440) - toMin(r.dayStart), mult };
}

/** Projected effective hours free each day ahead (PBI-5): free waking time less what is already planned that day, at your usual multiplier. */
export function wealthAhead(items: readonly PlanItem[], windows: readonly TimeWindow[], r: Routine, today: string, now: string, days = 30): Array<{ date: string; eh: number }> {
  const mult = usualMult(items, windows, today, now), out: Array<{ date: string; eh: number }> = [];
  for (let k = 0; k < days; k++) {
    const d = addDays(today, k);
    const free = freeMinutes(r, d, k === 0 ? toMin(now.slice(11, 16)) : 0);
    const planned = items.filter((i) => !i.dropped && i.due === d && statusOf(i) !== "done").reduce((t, i) => t + (i.durationMin ?? 0), 0);
    out.push({ date: d, eh: Math.round((Math.max(0, free - planned) / 60) * mult * 10) / 10 });
  }
  return out;
}

/** Plans with what they were worth to you, best return on their effective hours first (PBI-5 "highest-ROI plans"). */
export function topRoi(items: readonly PlanItem[], windows: readonly TimeWindow[], now: string, hourMinor: number | null, n = 3): Array<{ item: PlanItem; ledger: TimeLedger }> {
  const win = new Map(windows.map((w) => [w.id, w]));
  return items.filter((i) => !i.dropped && i.worthMinor).map((i) => ({ item: i, ledger: planLedger(i, i.windowId ? win.get(i.windowId) : null, now, hourMinor) }))
    .filter((x) => x.ledger.roi !== null).sort((a, b) => b.ledger.roi! - a.ledger.roi!).slice(0, n);
}
/** Time sinks: plans that took the most hours at under 1.0× in the span. */
export function timeSinks(items: readonly PlanItem[], windows: readonly TimeWindow[], from: string, to: string, now: string, n = 3): Array<{ item: PlanItem; ledger: TimeLedger }> {
  const win = new Map(windows.map((w) => [w.id, w]));
  return items.filter((i) => !i.dropped).map((i) => ({ item: i, ledger: planLedger(i, i.windowId ? win.get(i.windowId) : null, now, null, from, to) }))
    .filter((x) => x.ledger.actualMin > 0 && x.ledger.kind !== "recovery" && x.ledger.mult < 1).sort((a, b) => (b.ledger.actualMin - b.ledger.effMin) - (a.ledger.actualMin - a.ledger.effMin)).slice(0, n);
}

/** Validates a plan's time fields from the plan sheet. */
export function timeFieldsProblem(o: { mult?: number; worthMinor?: number }): string | null {
  if (o.mult !== undefined && (!Number.isFinite(o.mult) || o.mult < MULT_MIN || o.mult > MULT_MAX)) return `The multiplier is from ${MULT_MIN}× to ${MULT_MAX}×.`;
  if (o.worthMinor !== undefined && (!Number.isFinite(o.worthMinor) || o.worthMinor < 0)) return "What it is worth is zero or more.";
  return null;
}
