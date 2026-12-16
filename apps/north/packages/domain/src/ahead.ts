/**
 * Plan ahead (slice 62): pick tomorrow, a day this week or any date ahead, and set its windows and plans.
 * The windows and plans are ordinary ones on a later day; nothing new is stored.
 */
import { addDays, daysInMonth, epochDay, parts } from "./plaindate.ts";
import { statusOf, type PlanItem } from "./plan.ts";
import { parseQuickAdd } from "./quickadd.ts";
import { assignToWindow, type TimeWindow } from "./windows.ts";
import { isRest, membersOf } from "./daywindows.ts";
import { spanDays, spanLastDay } from "./focus.ts";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const weekday = (d: string) => WD[new Date(`${d}T12:00:00`).getDay()]!;

/** The same day n months on (the 31st becomes the month's last day). */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = parts(date);
  const k = y * 12 + (m - 1) + n, ny = Math.floor(k / 12), nm = (k % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, daysInMonth(ny, nm))).padStart(2, "0")}`;
}

export interface AheadDay { date: string; label: string; day: number }
/** The next seven days, tomorrow first. */
export function aheadDays(today: string): AheadDay[] {
  return Array.from({ length: 7 }, (_, k) => {
    const date = addDays(today, k + 1);
    return { date, label: k === 0 ? "Tomorrow" : weekday(date), day: +date.slice(8) };
  });
}

/** Quick jumps further ahead. */
export function aheadJumps(today: string): Array<{ label: string; date: string }> {
  return [
    { label: "Next week", date: addDays(today, 7) },
    { label: "Next month", date: addMonths(today, 1) },
    { label: "In 3 months", date: addMonths(today, 3) },
    { label: "Next year", date: addMonths(today, 12) },
  ];
}

/** How far ahead a day is, in words: "Tomorrow", "In 3 days", "Next week", "In 5 weeks", "In 4 months", "In 2028". */
export function aheadWhen(date: string, today: string): string {
  const d = epochDay(date) - epochDay(today);
  if (d <= 0) return d === 0 ? "Today" : "Past";
  if (d === 1) return "Tomorrow";
  if (d < 7) return `In ${d} days`;
  if (d < 14) return "Next week";
  if (d < 60) return `In ${Math.round(d / 7)} weeks`;
  if (date.slice(0, 4) !== today.slice(0, 4) && d > 180) return `In ${date.slice(0, 4)}`;
  return `In ${Math.round(d / 30.44)} months`;
}

/** "Fri, Mar 5" (with the year when it is not this year's). */
export function aheadDate(date: string, today: string): string {
  const [y, m, d] = parts(date);
  return `${weekday(date)}, ${MON[m - 1]} ${d}${String(y) === today.slice(0, 4) ? "" : `, ${y}`}`;
}

export interface ComingDay { date: string; when: string; label: string; windows: number; plans: number; summary: string }
/**
 * Days after today that have windows (not rest, not week/month/year) or plans still to do, nearest first.
 * Days with nothing planned are left out.
 */
export function comingUp(windows: readonly TimeWindow[], items: readonly PlanItem[], today: string, limit = 30): ComingDay[] {
  const days = new Map<string, { windows: TimeWindow[]; plans: number }>();
  const at = (d: string) => { let e = days.get(d); if (!e) { e = { windows: [], plans: 0 }; days.set(d, e); } return e; };
  // Slice 64: a window over several days is listed on its first day.
  for (const w of windows) if (w.date > today && (!w.level || w.level === "span") && !isRest(w) && !w.closed) at(w.date).windows.push(w);
  for (const i of items) if (i.due && i.due > today && !i.dropped && i.kind !== "north" && statusOf(i) !== "done") at(i.due).plans++;
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(0, limit).map(([date, e]) => {
    const ws = e.windows.sort((a, b) => a.start.localeCompare(b.start));
    const plans = `${e.plans} plan${e.plans === 1 ? "" : "s"}`;
    const days = (w: TimeWindow) => (w.level === "span" ? ` · ${spanDays(w)} days` : "");
    const summary = ws.length === 1 ? `${ws[0]!.title}${days(ws[0]!)} · ${plans}` : ws.length ? `${ws.length} windows · ${plans}` : plans;
    return { date, when: aheadWhen(date, today), label: aheadDate(date, today), windows: ws.length, plans: e.plans, summary };
  });
}

/**
 * Add a plan typed for a day ahead. Times and words are read from that day ("10:30", "30m", "!high");
 * a plan whose start falls in one of that day's windows goes into it.
 */
export function addAhead(windows: readonly TimeWindow[], items: readonly PlanItem[], text: string, day: string, id: string, createdAt: string):
  { windows: TimeWindow[]; items: PlanItem[]; window?: TimeWindow; due?: string } | null {
  const p = parseQuickAdd(text, day);
  if (!p.text) return null;
  const due = p.due === null ? undefined : p.due ?? day;
  const it: PlanItem = { id, kind: "task", text: p.text, ...(due ? { due } : {}), ...(p.start ? { start: p.start } : {}), ...(p.time ? { time: p.time } : {}),
    ...(p.durationMin ? { durationMin: p.durationMin } : {}), ...(p.priority ? { priority: p.priority } : {}), ...(p.category ? { category: p.category } : {}),
    ...(p.repeat ? { repeat: p.repeat } : {}), status: "committed", createdAt };
  const stamp = due && p.start ? `${due}T${p.start}` : null;
  const into = stamp ? windows.find((w) => !w.closed && !isRest(w) && !w.level && w.date === due && w.start <= stamp && stamp < w.end) : undefined;
  const next = [...items, it];
  if (!into) return { windows: [...windows], items: next, ...(due ? { due } : {}) };
  return { ...assignToWindow(windows, next, id, into.id), window: into, ...(due ? { due } : {}) };
}

/** A day's plans that are in no window yet. */
export function looseOn(windows: readonly TimeWindow[], items: readonly PlanItem[], day: string): PlanItem[] {
  const held = new Set(windows.filter((w) => w.date === day).flatMap((w) => membersOf(w, items).map((i) => i.id)));
  return items.filter((i) => i.due === day && !i.dropped && i.kind !== "north" && statusOf(i) !== "done" && !held.has(i.id));
}

/**
 * Slice 68: every window still ahead, for Upcoming — several-day windows not yet ended (today included)
 * and one-day windows on a later day; rest and closed windows are left out. Soonest first.
 */
export function windowsAhead(windows: readonly TimeWindow[], today: string): TimeWindow[] {
  return windows.filter((w) => !w.closed && !isRest(w) && (w.level === "span" ? spanLastDay(w) >= today : !w.level && w.date > today))
    .sort((a, b) => a.start.localeCompare(b.start));
}
