/**
 * Focus windows (slice 44, owner design pick A + E, ADR-0019 amendment 6).
 *
 * Pace: done against a straight ideal line from a window's start (or clock-in) to its end. Green at or above
 * the line, yellow at half or more of what is due by now, red below half. The same rule applies to a day,
 * week, month or year, which are calendar periods computed here, and to windows spanning whole days.
 * Clock in and out for windows set for later, with reminders as ordinary alert targets. Give it a window is a
 * choice. The Timeline story turns a day, week or month into chapters with a caption each.
 * Pure: stamps are local wall-clock "YYYY-MM-DDTHH:MM".
 */
import { addDays, daysInMonth, diffDays } from "./plaindate.ts";
import { shiftStamp, type AlertTarget } from "./alerts.ts";
import { statusOf, windowOrder, withStatus, type PlanItem, type StopNote } from "./plan.ts";
import { showUp, showedUpOn } from "./habits.ts";
import { moveTo } from "./followup.ts";
import { assignToWindow, closeWindow, minutesBetween, openRoute, windowWhen, type Routine, type SpanLevel, type TimeWindow } from "./windows.ts";
import { daySlots, isRest, membersOf, plannedMinutes, refreshLabels } from "./daywindows.ts";
import { ledger } from "./currency.ts";

const hm = (s: string) => s.slice(11, 16);
const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Long spans read in days: "4.5 days", "1 day 6 h"; under a day as fmtMin. */
export const fmtSpan = (m: number) => (m >= 2880 ? `${Math.round((m / 1440) * 2) / 2} days` : m >= 1440 ? `1 day${Math.round((m - 1440) / 60) ? ` ${Math.round((m - 1440) / 60)} h` : ""}` : fmtMin(m));
export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.max(0, Math.round(m))} min`);

// ---------------------------------------------------------------- pace
export type Tone = "green" | "yellow" | "red" | "idle";
export const TONE_LABEL: Record<Tone, string> = { green: "On pace", yellow: "Behind", red: "Urgent", idle: "Not started" };
export interface Pace {
  done: number; total: number;
  /** Plans that should be done by now on the ideal line. */
  expected: number;
  /** Share of the time gone, 0–1. */
  elapsed: number;
  tone: Tone; label: string;
  leftMin: number;
  /** One sentence: where it stands and what it takes to land on time. */
  sentence: string;
}
/** Pace of `done` of `total` between two stamps at `now`. */
export function paceOf(done: number, total: number, from: string, to: string, now: string): Pace {
  const n = now.slice(0, 16), span = Math.max(1, minutesBetween(from, to));
  const elapsed = clamp01(minutesBetween(from, n) / span);
  const expected = total * elapsed;
  const leftMin = Math.max(0, minutesBetween(n, to));
  const remaining = Math.max(0, total - done);
  let tone: Tone;
  if (!total || n < from) tone = "idle";
  // Slice 45: nothing is late until one plan's share of the window has gone by (not red minutes after the start).
  else if (done >= total || done + 1e-9 >= expected || expected < 1) tone = "green";
  else if (done + 1e-9 >= expected / 2) tone = "yellow";
  else tone = "red";
  const label = total && done >= total ? "Done" : TONE_LABEL[tone];
  let sentence: string;
  if (!total) sentence = "Nothing planned yet.";
  else if (done >= total) sentence = `All ${total} done.`;
  else if (n < from) sentence = `${total} plan${total === 1 ? "" : "s"} planned.`;
  else if (n >= to) sentence = `${done} of ${total} done.`;
  else {
    const each = Math.max(1, Math.round(leftMin / remaining));
    sentence = `${tone === "green" ? "On pace" : tone === "yellow" ? "Behind" : "Urgent"}: ${done} of ${total} done, ${fmtSpan(leftMin)} left. `
      + (remaining === 1 ? `Finish the last one in ${fmtSpan(leftMin)}.` : `Finish one every ${fmtSpan(each)} to land on time.`);
  }
  return { done, total, expected, elapsed, tone, label, leftMin, sentence };
}

// ---------------------------------------------------------------- burndown
export interface Burn {
  total: number;
  /** Remaining plans over time; t is the share of the time gone (0–1). A step line up to now. */
  actual: Array<{ t: number; v: number }>;
  /** Where now is (0–1), or null before the start. */
  nowT: number | null;
}
/** When a done plan was done: its stamp, its window close, its planned finish that day, else now. */
function doneStamp(i: PlanItem, day: string, now: string): string {
  if (i.doneAt) return i.doneAt;
  const logged = i.log?.find((l) => l.outcome === "done")?.at;
  if (logged) return logged.slice(0, 16);
  if (i.time) return `${i.due ?? day}T${i.time}`;
  return now.slice(0, 16);
}
export function burndown(items: readonly PlanItem[], from: string, to: string, now: string): Burn {
  const n = now.slice(0, 16), span = Math.max(1, minutesBetween(from, to));
  const total = items.length;
  if (n < from) return { total, actual: [], nowT: null };
  const nowT = clamp01(minutesBetween(from, n) / span);
  const times = items.filter((i) => statusOf(i) === "done").map((i) => clamp01(minutesBetween(from, doneStamp(i, from.slice(0, 10), n)) / span))
    .map((t) => Math.min(t, nowT)).sort((a, b) => a - b);
  const actual = [{ t: 0, v: total }];
  let v = total;
  for (const t of times) { actual.push({ t, v }); v--; actual.push({ t, v }); }
  actual.push({ t: nowT, v });
  return { total, actual, nowT };
}

// ---------------------------------------------------------------- windows
/** Plans a window counts: a timed window's plans now; a span's every plan it has held (scheduled down or not). */
export function windowPlans(w: TimeWindow, items: readonly PlanItem[]): PlanItem[] {
  if (w.closed) return items.filter((i) => w.itemIds.includes(i.id) && !i.dropped);
  if (w.level) return items.filter((i) => !i.dropped && (i.windowId === w.id || w.itemIds.includes(i.id)));
  return membersOf(w, items);
}
/** When a window's line starts: when it was clocked in, else its start. */
export const lineStart = (w: Pick<TimeWindow, "start" | "clockIn">) => w.clockIn ?? w.start;
export function windowPace(w: TimeWindow, items: readonly PlanItem[], now: string): Pace {
  const mine = windowPlans(w, items);
  return paceOf(mine.filter((i) => statusOf(i) === "done").length, mine.length, lineStart(w), w.end, now);
}
export function windowBurn(w: TimeWindow, items: readonly PlanItem[], now: string): Burn {
  return burndown(windowPlans(w, items), lineStart(w), w.end, now);
}

// ---------------------------------------------------------------- levels (calendar periods)
export type Level = "day" | "week" | "month" | "year";
export interface Period { level: Level; key: string; from: string; to: string; label: string; short: string }
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekdayOf = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();
export const mondayOfDate = (d: string) => addDays(d, -((weekdayOf(d) + 6) % 7));
/** ISO week number. */
export function isoWeek(d: string): number {
  const thu = addDays(mondayOfDate(d), 3);
  const jan1 = `${thu.slice(0, 4)}-01-01`;
  return Math.floor((Date.UTC(+thu.slice(0, 4), +thu.slice(5, 7) - 1, +thu.slice(8, 10)) - Date.UTC(+jan1.slice(0, 4), 0, 1)) / 86400000 / 7) + 1;
}
export function periodOf(level: Level, date: string): Period {
  const y = +date.slice(0, 4), m = +date.slice(5, 7);
  if (level === "day") return { level, key: date, from: date, to: date, label: `${WD[weekdayOf(date)]} ${+date.slice(8, 10)}`, short: `${WD[weekdayOf(date)]} ${+date.slice(8, 10)}` };
  if (level === "week") { const from = mondayOfDate(date); return { level, key: from, from, to: addDays(from, 6), label: `Week ${isoWeek(date)}`, short: `W${isoWeek(date)}` }; }
  if (level === "month") { const from = `${date.slice(0, 7)}-01`; return { level, key: date.slice(0, 7), from, to: `${date.slice(0, 7)}-${String(daysInMonth(y, m)).padStart(2, "0")}`, label: MONTHS[m - 1]!, short: MONTHS[m - 1]!.slice(0, 3) }; }
  return { level, key: date.slice(0, 4), from: `${y}-01-01`, to: `${y}-12-31`, label: String(y), short: String(y) };
}
/** The periods one level down: a week's days, a month's weeks, a year's months. */
export function childPeriods(p: Period): Period[] {
  if (p.level === "week") return Array.from({ length: 7 }, (_, k) => periodOf("day", addDays(p.from, k)));
  if (p.level === "month") { const out: Period[] = []; for (let d = mondayOfDate(p.from); d <= p.to; d = addDays(d, 7)) out.push(periodOf("week", d)); return out; }
  if (p.level === "year") return Array.from({ length: 12 }, (_, k) => periodOf("month", `${p.key}-${String(k + 1).padStart(2, "0")}-01`));
  return [];
}
/** Plans that belong to a period: dated in it, not dropped, not NORTH's own reminders. */
export function periodPlans(items: readonly PlanItem[], p: Pick<Period, "from" | "to">): PlanItem[] {
  return items.filter((i) => i.due && i.due >= p.from && i.due <= p.to && !i.dropped && i.kind !== "north");
}
/** A period's start and end stamps; a day runs over the waking day when one is given. */
export function periodSpan(p: Period, day?: { start: string; end: string }): { from: string; to: string } {
  if (p.level === "day" && day) return { from: `${p.from}T${day.start}`, to: toMin(day.end) > toMin(day.start) ? `${p.from}T${day.end}` : `${addDays(p.from, 1)}T${day.end}` };
  return { from: `${p.from}T00:00`, to: `${addDays(p.to, 1)}T00:00` };
}
export interface LevelPace { period: Period; pace: Pace; burn: Burn; plans: PlanItem[] }
export function levelPace(p: Period, items: readonly PlanItem[], now: string, day?: { start: string; end: string }): LevelPace {
  const plans = periodPlans(items, p), s = periodSpan(p, day);
  return { period: p, plans, pace: paceOf(plans.filter((i) => statusOf(i) === "done").length, plans.length, s.from, s.to, now), burn: burndown(plans, s.from, s.to, now) };
}
/** A finished period is judged on what got done; one under way on pace; one ahead is idle. */
export function periodTone(p: Period, items: readonly PlanItem[], now: string, day?: { start: string; end: string }): Tone {
  const lp = levelPace(p, items, now, day);
  if (!lp.plans.length) return "idle";
  const s = periodSpan(p, day);
  if (now.slice(0, 16) >= s.to) { const r = lp.pace.done / lp.pace.total; return r >= 0.85 ? "green" : r >= 0.5 ? "yellow" : "red"; }
  return lp.pace.tone;
}

// ---------------------------------------------------------------- span windows
/**
 * A window over whole days: a day, week, month, year or custom range (inclusive dates). Slice 64: a range
 * can start and end at a time ("HH:MM") on its first and last day; an end of 00:00 means the end of the last day.
 */
export function spanWindow(level: SpanLevel, from: string, to: string, title: string, id: string, createdAt: string, at?: { start?: string; end?: string }): TimeWindow {
  const start = at?.start && /^\d\d:\d\d$/.test(at.start) ? at.start : "00:00";
  const end = at?.end && /^\d\d:\d\d$/.test(at.end) && at.end !== "00:00" ? `${to}T${at.end}` : `${addDays(to, 1)}T00:00`;
  return {
    id, date: from, start: `${from}T${start}`, end, level, title: title.trim() || "Window", category: "growth", must: false,
    criteria: [], itemIds: [], alerts: [], source: "owner", createdAt,
  };
}
/** The start and end times a span keeps (slice 64), or undefined for whole days. */
export function spanTimes(w: Pick<TimeWindow, "start" | "end">): { start: string; end: string } | undefined {
  const s = w.start.slice(11, 16), e = w.end.slice(11, 16);
  return s === "00:00" && e === "00:00" ? undefined : { start: s, end: e };
}
/** How many days a span covers, both ends included. */
export const spanDays = (w: Pick<TimeWindow, "start" | "end">) => diffDays(spanLastDay(w), w.start.slice(0, 10)) + 1;
/** Several-day windows (level "span") that cover a day, earliest first (slice 64). */
export function spansOn(windows: readonly TimeWindow[], date: string): TimeWindow[] {
  return windows.filter((w) => w.level === "span" && w.start.slice(0, 10) <= date && spanLastDay(w) >= date)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}
/** Which day of a span a date is: day 3 of 6. */
export const spanDayOf = (w: Pick<TimeWindow, "start" | "end">, date: string) => ({ n: diffDays(date, w.start.slice(0, 10)) + 1, of: spanDays(w) });
/** Span windows that overlap a period, longest first. */
export function spansIn(windows: readonly TimeWindow[], p: Pick<Period, "from" | "to">): TimeWindow[] {
  const from = `${p.from}T00:00`, to = `${addDays(p.to, 1)}T00:00`;
  return windows.filter((w) => w.level && w.start < to && from < w.end)
    .sort((a, b) => minutesBetween(b.start, b.end) - minutesBetween(a.start, a.end) || a.start.localeCompare(b.start));
}
/** The last day a span window covers. */
export const spanLastDay = (w: Pick<TimeWindow, "end">) => (w.end.slice(11, 16) === "00:00" ? addDays(w.end.slice(0, 10), -1) : w.end.slice(0, 10));

// ---------------------------------------------------------------- clock in and out
export type ClockState = "scheduled" | "soon" | "late" | "running" | "wrapup" | "over" | "closed" | "free";
/** Minutes before the start a window can be clocked in early. */
export const EARLY_MAX = 120;
export function clockState(w: TimeWindow, now: string): ClockState {
  const n = now.slice(0, 16);
  if (w.closed) return "closed";
  if (isRest(w) || w.level) return "free";
  const needs = !!w.scheduled && !w.clockIn;
  if (n < w.start) return needs && minutesBetween(n, w.start) <= EARLY_MAX ? "soon" : "scheduled";
  if (n >= w.end) return "over";
  if (needs) return "late";
  return minutesBetween(n, w.end) <= 15 ? "wrapup" : "running";
}
export interface ClockResult { windows: TimeWindow[]; items: PlanItem[]; window: TimeWindow; clash?: TimeWindow }
const clashOf = (windows: readonly TimeWindow[], w: TimeWindow) =>
  windows.filter((x) => x.id !== w.id && !x.closed && !isRest(x) && !x.level && x.start < w.end && w.start < x.end).sort((a, b) => a.start.localeCompare(b.start))[0];
/** Where a clock-in would put the window, without saving: keep the end, or shift the whole window to start now. */
export function clockInPreview(w: TimeWindow, now: string, mode: "keep" | "shift"): { start: string; end: string; delta: number } {
  const n = now.slice(0, 16), delta = minutesBetween(w.start, n);
  return mode === "keep" ? { start: n, end: w.end, delta } : { start: n, end: shiftStamp(w.end, delta), delta };
}
export function clockIn(windows: readonly TimeWindow[], items: readonly PlanItem[], id: string, now: string, mode: "keep" | "shift"): ClockResult {
  const w = windows.find((x) => x.id === id)!;
  const p = clockInPreview(w, now, mode);
  const next: TimeWindow = { ...w, start: p.start, end: p.end, clockIn: p.start, planned: w.planned ?? { start: w.start, end: w.end } };
  // Shifting moves its plans' planned times with it.
  const move = (t?: string) => { if (!t) return t; const m = toMin(t) + p.delta; return m >= 0 && m < 1440 ? `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` : t; };
  const nextItems = mode === "shift" && p.delta ? items.map((i) => (i.windowId === w.id && statusOf(i) !== "done" ? { ...i, ...(i.start ? { start: move(i.start) } : {}), ...(i.time ? { time: move(i.time) } : {}) } : i)) : [...items];
  const ws = windows.map((x) => (x.id === id ? next : x));
  return { windows: refreshLabels(ws, nextItems), items: nextItems, window: next, clash: clashOf(ws, next) };
}
/** What a window would clash with if it ran from `start` to `end`. */
export const clashAt = (windows: readonly TimeWindow[], w: TimeWindow, start: string, end: string) => clashOf(windows, { ...w, start, end });
/** Clock out now: the window ends at this minute (or keeps its end when that already passed). Close-out follows. */
export function clockOut(windows: readonly TimeWindow[], id: string, now: string): TimeWindow[] {
  const n = now.slice(0, 16);
  return windows.map((w) => (w.id === id ? { ...w, clockOut: n, ...(n > w.start && n < w.end ? { end: n } : {}), planned: w.planned ?? { start: w.start, end: w.end } } : w));
}
/** Extend by some minutes unless that runs into the next window. */
export function extendWindow(windows: readonly TimeWindow[], id: string, minutes: number): { windows: TimeWindow[]; clash?: TimeWindow } {
  const w = windows.find((x) => x.id === id)!;
  const end = shiftStamp(w.end, minutes);
  const clash = clashOf(windows, { ...w, end });
  if (clash) return { windows: [...windows], clash };
  return { windows: windows.map((x) => (x.id === id ? { ...x, end, planned: x.planned ?? { start: w.start, end: w.end } } : x)) };
}
/** Skip a window: it closes, and its open plans go back to the day's list. */
export function skipWindow(windows: readonly TimeWindow[], items: readonly PlanItem[], id: string, now: string): { windows: TimeWindow[]; items: PlanItem[] } {
  const w = windows.find((x) => x.id === id)!;
  const mine = membersOf(w, items);
  const carry = Object.fromEntries(mine.filter((i) => statusOf(i) !== "done").map((i) => [i.id, "later" as const]));
  // Its history may lag its members (plans set straight on the plan); the close-out walks the history.
  const ws = windows.map((x) => (x.id === id ? { ...x, itemIds: [...new Set([...x.itemIds, ...mine.map((i) => i.id)])] } : x));
  return closeWindow(ws, items, id, { criteria: {}, carry, note: "Skipped" }, now.slice(0, 16));
}
/** Reminders to clock in: 10 minutes before, then 5 and 15 minutes after the start while not clocked in. */
export function clockTarget(w: TimeWindow, on = true): AlertTarget | null {
  if (!on || !w.scheduled || w.clockIn || w.closed || isRest(w) || w.level) return null;
  return { key: `clock:${w.id}`, kind: "start", name: w.title, detail: `${windowWhen(w)} · clock in`, deadline: w.start, allDay: false, alerts: [10, -5, -15], route: openRoute("window", w.id) };
}
/** Windows saved with a start in the future are set for later, so they are clocked in. */
export function markScheduled(before: readonly TimeWindow[], after: readonly TimeWindow[], now: string): TimeWindow[] {
  const old = new Set(before.map((w) => w.id)), n = now.slice(0, 16);
  return after.map((w) => (!old.has(w.id) && !w.level && !isRest(w) && !w.clockIn && w.start > n && !w.scheduled ? { ...w, scheduled: true } : w));
}

// ---------------------------------------------------------------- give it a window (a choice)
export interface GiveChoice { kind: "now" | "next" | "day" | "new"; label: string; detail: string; windowId?: string; date: string; start?: string }
/** Where a plan could go: the window now, the next one, the day without a time, or a new window at a time. */
export function giveChoices(r: Routine, windows: readonly TimeWindow[], itemId: string, items: readonly PlanItem[], now: string): GiveChoice[] {
  const n = now.slice(0, 16), date = n.slice(0, 10);
  const item = items.find((i) => i.id === itemId);
  const usable = windows.filter((w) => !w.closed && !isRest(w) && !w.must && w.category !== "sleep" && !w.level && w.id !== item?.windowId);
  const out: GiveChoice[] = [];
  const running = usable.find((w) => w.start <= n && n < w.end && minutesBetween(n, w.end) >= 15);
  if (running) out.push({ kind: "now", label: `Now · ${running.title}`, detail: `${fmtMin(minutesBetween(n, running.end))} left`, windowId: running.id, date });
  const next = usable.filter((w) => w.start > n).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (next) out.push({ kind: "next", label: `Next · ${next.title}`, detail: `${next.date === date ? "today" : next.date} at ${hm(next.start)}`, windowId: next.id, date: next.date });
  out.push({ kind: "day", label: "Today · no window", detail: "on today's list; it goes into a window when one starts", date });
  const free = daySlots(r, date).find((s) => !s.rest && s.start > n && !windows.some((w) => !w.closed && !w.level && w.start < s.end && s.start < w.end));
  const m = Math.ceil(toMin(hm(n)) / 5) * 5;
  const start = free ? hm(free.start) : m < 1440 ? `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` : "09:00";
  out.push({ kind: "new", label: "New window at…", detail: `pick a time (suggested ${start})`, date: free || m < 1440 ? date : addDays(date, 1), start });
  return out;
}
/** A timed window at a chosen day and time. */
export function windowAt(r: Routine, date: string, start: string, minutes: number, id: string, createdAt: string, title?: string): TimeWindow {
  const s = `${date}T${start}`;
  return {
    id, date, start: s, end: shiftStamp(s, Math.max(15, minutes || r.windowMin || 120)), title: title?.trim() || "New window", category: "growth", must: false,
    criteria: [], itemIds: [], alerts: [...r.alerts], source: "owner", labelAuto: !title?.trim(), createdAt,
  };
}
/** Apply a choice: the plan moves there, its carry count starts again and the move is logged. */
export function giveTo(r: Routine, windows: readonly TimeWindow[], items: readonly PlanItem[], itemId: string, c: GiveChoice, now: string, newId: string, createdAt: string, minutes?: number):
  { windows: TimeWindow[]; items: PlanItem[]; window?: TimeWindow; created: boolean } {
  const n = now.slice(0, 16);
  let ws = [...windows], its = [...items], target: TimeWindow | undefined, created = false;
  if (c.kind === "now" || c.kind === "next") target = ws.find((w) => w.id === c.windowId);
  if (c.kind === "new") {
    target = windowAt(r, c.date, c.start ?? hm(n), minutes ?? r.windowMin, newId, createdAt);
    if (target.start > n) target = { ...target, scheduled: true };
    ws = [...ws, target]; created = true;
  }
  if (target) { const a = assignToWindow(ws, its, itemId, target.id); ws = a.windows; its = a.items; }
  else { const a = assignToWindow(ws, its, itemId, null); ws = a.windows; its = a.items.map((i) => (i.id === itemId ? { ...i, due: c.date } : i)); }
  its = its.map((i) => (i.id === itemId ? { ...i, carried: 0, log: [...(i.log ?? []), { at: n, windowId: target?.id ?? "", outcome: "moved" as const, to: target ? "window" : "day" }] } : i));
  ws = refreshLabels(ws, its);
  return { windows: ws, items: its, window: target ? ws.find((w) => w.id === target!.id) : undefined, created };
}

// ---------------------------------------------------------------- the story (Timeline, design E)
export interface Chapter {
  key: string; from: string; to: string; title: string; tone: Tone; when: "past" | "now" | "ahead";
  caption: string; detail: string; done: number; total: number; windowId?: string; date?: string;
}
export interface Story { chapters: Chapter[]; earnedMin: number; lostMin: number; leftMin: number; headline: string; restLost?: number }
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
function caption(tone: Tone, when: Chapter["when"], done: number, total: number, pace?: Pace): string {
  if (when === "ahead") return total ? `Ahead: ${plural(total, "plan")}` : "Ahead: nothing planned yet";
  if (!total) return when === "now" ? "Under way: nothing planned in it" : "Nothing planned";
  if (when === "now") return `${pace?.label ?? TONE_LABEL[tone]}: ${done} of ${total} done`;
  if (done >= total) return `All ${total} done`;
  return tone === "green" ? `Strong: ${done} of ${total} done` : tone === "yellow" ? `Partly: ${done} of ${total} done` : `Lost time: ${done} of ${total} done`;
}
const judge = (done: number, total: number): Tone => (!total ? "idle" : done / total >= 0.85 ? "green" : done / total >= 0.5 ? "yellow" : "red");

/** A day as chapters, one per window: what went well, where time was lost, where you are, what is ahead. */
export function dayStory(windows: readonly TimeWindow[], items: readonly PlanItem[], date: string, now: string): Story {
  const n = now.slice(0, 16);
  const ws = windows.filter((w) => w.date === date && !isRest(w) && !w.level).sort((a, b) => a.start.localeCompare(b.start));
  let earnedMin = 0, lostMin = 0, leftMin = 0;
  const chapters = ws.map((w): Chapter => {
    const when: Chapter["when"] = w.closed || n >= w.end ? "past" : n >= lineStart(w) && n >= w.start ? "now" : "ahead";
    const held = items.filter((i) => !i.dropped && (w.itemIds.includes(i.id) || i.windowId === w.id));
    const doneHere = held.filter((i) => statusOf(i) === "done" && (i.windowId === w.id || i.log?.some((l) => l.windowId === w.id && l.outcome === "done")));
    const rolled = held.filter((i) => statusOf(i) !== "done" && i.windowId && i.windowId !== w.id).length;
    const total = when === "past" ? held.length : windowPlans(w, items).length + (when === "now" ? 0 : 0);
    const done = when === "past" ? doneHere.length : windowPlans(w, items).filter((i) => statusOf(i) === "done").length;
    const len = minutesBetween(lineStart(w), w.end);
    const earned = Math.min(len, doneHere.reduce((s, i) => s + plannedMinutes(i), 0));
    let tone: Tone, pace: Pace | undefined;
    if (when === "past") { tone = judge(done, total); earnedMin += earned; lostMin += Math.max(0, len - earned); }
    else if (when === "now") { pace = windowPace(w, items, n); tone = pace.tone; earnedMin += earned; leftMin += Math.max(0, minutesBetween(n, w.end)); }
    else { tone = "idle"; leftMin += len; }
    const late = w.planned && w.clockIn && w.clockIn > w.planned.start ? minutesBetween(w.planned.start, w.clockIn) : 0;
    const bits = [late ? `started ${fmtMin(late)} late` : "", rolled ? `${rolled} rolled on` : "", w.closed?.note === "Skipped" ? "skipped" : "",
      when === "now" && pace ? pace.sentence.replace(/^[^:]+: /, "") : ""].filter(Boolean);
    return { key: w.id, from: w.start, to: w.end, title: w.title, tone, when, caption: caption(tone, when, done, total, pace), detail: bits.join(" · "), done, total, windowId: w.id, date };
  });
  // Slice 106: rest taken past what the time bank held is time lost too.
  const restLost = date <= n.slice(0, 10) ? ledger(windows, items, date, date < n.slice(0, 10) ? `${date}T23:59` : n).overdrawn : 0;
  lostMin += restLost;
  const headline = !chapters.length && !restLost ? "No windows today yet. Start one and the story begins."
    : `${fmtMin(earnedMin)} earned${lostMin ? `, ${fmtMin(lostMin)} lost` : ""}${leftMin ? `, ${fmtMin(leftMin)} left` : ""}.${restLost ? ` ${fmtMin(restLost)} of rest went past your time bank.` : ""}`;
  return { chapters, earnedMin, lostMin, leftMin, headline, restLost };
}

/** A week (by day) or month (by week) as chapters, judged by plans done against plans due. */
export function periodStory(level: "week" | "month" | "year", date: string, items: readonly PlanItem[], now: string, windows: readonly TimeWindow[] = []): Story {
  const p = periodOf(level, date), n = now.slice(0, 16), today = n.slice(0, 10);
  let earnedMin = 0, lostMin = 0, leftMin = 0;
  const chapters = childPeriods(p).map((c): Chapter => {
    const plans = periodPlans(items, c);
    const done = plans.filter((i) => statusOf(i) === "done");
    const when: Chapter["when"] = c.to < today ? "past" : c.from > today ? "ahead" : "now";
    earnedMin += done.reduce((s, i) => s + plannedMinutes(i), 0);
    for (const i of plans) if (statusOf(i) !== "done") { if (i.due! < today) lostMin += plannedMinutes(i); else leftMin += plannedMinutes(i); }
    const pace = when === "now" ? levelPace(c, items, n).pace : undefined;
    const tone = when === "past" ? judge(done.length, plans.length) : when === "now" ? pace!.tone : "idle";
    const title = level === "week" || level === "year" ? `${c.label}` : `${c.label} · ${c.from.slice(8)}–${c.to.slice(8)}`;
    return { key: c.key, from: `${c.from}T00:00`, to: `${addDays(c.to, 1)}T00:00`, title, tone, when, caption: caption(tone, when, done.length, plans.length, pace), detail: "", done: done.length, total: plans.length, date: c.from };
  });
  // Slice 106: rest past the time bank, day by day up to today.
  let restLost = 0;
  if (windows.some((w) => w.restDone)) for (let d = p.from; d <= p.to && d <= today; d = addDays(d, 1)) restLost += ledger(windows, items, d, d < today ? `${d}T23:59` : n).overdrawn;
  lostMin += restLost;
  const headline = `${fmtMin(earnedMin)} earned${lostMin ? `, ${fmtMin(lostMin)} lost` : ""}${leftMin ? `, ${fmtMin(leftMin)} left` : ""}.${restLost ? ` ${fmtMin(restLost)} of rest went past your time bank.` : ""}`;
  return { chapters, earnedMin, lostMin, leftMin, headline, restLost };
}

/**
 * Slice 146 (asks review step 3): a run of two or more empty chapters (nothing planned, not the one under way)
 * reads as one line. A single empty chapter stays as it is. `from` and `to` are the run's first and last day.
 */
export type StoryRow = { kind: "one"; chapter: Chapter } | { kind: "fold"; key: string; from: string; to: string; chapters: Chapter[] };
export function foldStory(chapters: readonly Chapter[]): StoryRow[] {
  const out: StoryRow[] = [];
  const empty = (c: Chapter) => c.total === 0 && c.when !== "now";
  for (let k = 0; k < chapters.length;) {
    let e = k;
    while (e < chapters.length && empty(chapters[e]!)) e++;
    if (e - k >= 2) {
      const run = chapters.slice(k, e);
      out.push({ kind: "fold", key: `fold:${run[0]!.key}`, from: run[0]!.from.slice(0, 10), to: addDays(run[run.length - 1]!.to.slice(0, 10), -1), chapters: run });
      k = e;
    } else { out.push({ kind: "one", chapter: chapters[k]! }); k++; }
  }
  return out;
}

/** Time zone as the owner reads it: "Lisbon" from "Europe/Lisbon". */
export const zoneName = (tz: string) => (tz.split("/").pop() ?? tz).replace(/_/g, " ");

// ---------------------------------------------------------------- clock in per plan (slice 45)
/** Clocked in: a clock session is open and the plan is not done (a plan ticked done is never running). */
export const isClockedIn = (i: PlanItem) => !!i.clock && !i.clock.out && statusOf(i) !== "done";
/** The plan running in a window, if one is clocked in. */
export const runningPlan = (w: Pick<TimeWindow, "id">, items: readonly PlanItem[]) => membersOf(w, items).find(isClockedIn);
export interface PlanClockResult { items: PlanItem[]; windows: TimeWindow[]; window?: TimeWindow; lateMin: number; leftMin: number }
/**
 * Clock in to a plan: one plan runs at a time, so the one running (anywhere) is clocked out
 * without being marked done. The window's clock-in is its first plan clock-in.
 */
export function planClockIn(items: readonly PlanItem[], windows: readonly TimeWindow[], id: string, now: string): PlanClockResult {
  const n = now.slice(0, 16);
  // Several plans can run at once (owner 2026-12-14): clocking in to one leaves the others running.
  const its = items.map((i) => (i.id === id && !isClockedIn(i) ? { ...i, ...keepSession(i), clock: { in: n } } : i));
  const wid = items.find((i) => i.id === id)?.windowId;
  let window: TimeWindow | undefined;
  const ws = windows.map((w) => { if (w.id !== wid) return w; window = w.clockIn ? w : { ...w, clockIn: n }; return window; });
  return { items: its, windows: ws, window, lateMin: window ? Math.max(0, minutesBetween(window.start, n)) : 0, leftMin: window ? Math.max(0, minutesBetween(n, window.end)) : 0 };
}
/** Every plan clocked in now, across all windows (slice 49): earliest clock-in first, then earliest window, with its window. */
export function runningNow(items: readonly PlanItem[], windows: readonly TimeWindow[]): { item: PlanItem; window?: TimeWindow }[] {
  const byId = new Map(windows.map((w) => [w.id, w]));
  const ws = (i: PlanItem) => (i.windowId ? byId.get(i.windowId)?.start : undefined) ?? "9999";
  return items.filter((i) => !i.dropped && isClockedIn(i)).sort((a, b) => a.clock!.in.localeCompare(b.clock!.in) || ws(a).localeCompare(ws(b)) || a.id.localeCompare(b.id))
    .map((i) => ({ item: i, window: i.windowId ? byId.get(i.windowId) : undefined }));
}
/** End a plan's clock session at `n`: the ring stops, and 2 minutes or more is a show-up (slice 46). */
function endSession(i: PlanItem, n: string): PlanItem {
  const from = i.clock?.in ?? n;
  let out: PlanItem = { ...i, clock: { in: from, out: n, ...(i.clock?.edited ? { edited: i.clock.edited } : {}) } };
  if (out.habit?.ringAt) { const { ringAt: _r, ...h } = out.habit; out = { ...out, habit: h }; }
  // The show-up belongs to the day the session started (a session ending at 00:00 is the day before's).
  return minutesBetween(from, n) >= 2 ? showUp([out], out.id, from.slice(0, 10))[0]! : out;
}
/** Slice 63: the session just ended moves into the history when a plan is started again. */
function keepSession(i: PlanItem): Pick<PlanItem, "sessions"> {
  const c = i.clock;
  if (!c?.out) return i.sessions ? { sessions: i.sessions } : {};
  return { sessions: [...(i.sessions ?? []), { in: c.in, out: c.out, ...(c.edited ? { edited: c.edited } : {}) }].slice(-50) };
}
/**
 * Stop (slices 46 and 63): the session ends and is recorded, but the plan is not done. It stays open
 * in its window as In progress (a Waiting plan stays Waiting), and you are asked for a stop note.
 */
export function planPause(items: readonly PlanItem[], id: string, now: string): PlanItem[] {
  return items.map((i) => {
    if (i.id !== id || !isClockedIn(i)) return i;
    const e = endSession(i, now.slice(0, 16));
    return statusOf(e) === "committed" || statusOf(e) === "tbd" ? { ...e, status: "in_progress" } : e;
  });
}
export const planStop = planPause;

// ---------------------------------------------------------------- the real start (slice 113)
/**
 * Owner 2026-12-26: work began before ▶ was pressed, so the app counted 35 minutes for 80 minutes
 * of work. A session's start (and a finished session's end) can be set to when it really happened.
 * Rules: nothing in the future, a start before its end, and no overlap with the plan's other
 * sessions. The window's clock-in moves earlier with it. Each fix keeps the time it was made.
 */
export interface SessionTimes { in: string; out?: string }
export function sessionProblem(i: Pick<PlanItem, "sessions" | "clock">, k: number, t: SessionTimes, now: string): string | null {
  const ss = planSessions(i), s = ss[k], n = now.slice(0, 16);
  if (!s) return "That session is gone";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t.in) || (t.out !== undefined && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t.out))) return "Enter a time";
  if (t.in > n) return "The start can't be in the future";
  if (s.out !== undefined && t.out === undefined) return "Enter when it ended";
  if (t.out !== undefined && t.out > n) return "The end can't be in the future";
  if (t.out !== undefined && t.out <= t.in) return "The end must be after the start";
  const prev = ss[k - 1], next = ss[k + 1];
  if (prev?.out && t.in < prev.out) return `It can't start before the last session ended (${prev.out.slice(11, 16)})`;
  if (next && t.out !== undefined && t.out > next.in) return `It can't end after the next session started (${next.in.slice(11, 16)})`;
  return null;
}
/** Set session `k` of plan `id` (0 = oldest; the last one is the running or latest session). */
export function editSession(items: readonly PlanItem[], windows: readonly TimeWindow[], id: string, k: number, t: SessionTimes, now: string): { items: PlanItem[]; windows: TimeWindow[] } {
  const it = items.find((i) => i.id === id);
  if (!it) throw new Error("That plan is gone");
  const bad = sessionProblem(it, k, t, now);
  if (bad) throw new Error(bad);
  const edited = now.slice(0, 16), past = it.sessions ?? [];
  const set = { in: t.in, ...(t.out !== undefined ? { out: t.out } : {}), edited };
  const next: PlanItem = k < past.length
    ? { ...it, sessions: past.map((s, x) => (x === k ? { ...set, out: t.out! } : s)) }
    : { ...it, clock: set };
  // Slice 141 (PBI 47): a new end for the latest session of a done plan is when it was done.
  const last = k === planSessions(it).length - 1, oldOut = planSessions(it)[k]?.out;
  const fixed: PlanItem = last && t.out !== undefined && it.doneAt && it.doneAt === oldOut ? { ...next, doneAt: t.out } : next;
  const its = items.map((i) => (i.id === id ? fixed : i));
  // The window was clocked in at its first plan's start: an earlier start moves it earlier.
  // Its clock-out was this plan's end (all plans done): a new end moves it too.
  const ws = windows.map((w) => {
    if (w.id !== it.windowId) return w;
    let x = w.clockIn && t.in < w.clockIn ? { ...w, clockIn: t.in } : w;
    if (last && t.out !== undefined && oldOut && x.clockOut === oldOut) x = { ...x, clockOut: t.out };
    return x;
  });
  return { items: its, windows: ws };
}

/**
 * Slice 141 (PBI 48): log time on a plan after the fact, on a day that is not today or without ▶.
 * Same rules as fixing a session: a start before its end, nothing in the future, no overlap with
 * the plan's other sessions. The session is kept in time order; a plan not started is now in progress.
 */
export function addSessionProblem(i: Pick<PlanItem, "sessions" | "clock">, t: { in: string; out: string }, now: string): string | null {
  const n = now.slice(0, 16), re = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  if (!re.test(t.in) || !re.test(t.out)) return "Enter a time";
  if (t.in > n) return "The start can't be in the future";
  if (t.out > n) return "The end can't be in the future";
  if (t.out <= t.in) return "The end must be after the start";
  const clash = planSessions(i).find((s) => t.in < (s.out ?? n) && s.in < t.out);
  return clash ? `It overlaps a session already logged (${clash.in.slice(11, 16)}–${clash.out ? clash.out.slice(11, 16) : "now"})` : null;
}
export function addSession(items: readonly PlanItem[], windows: readonly TimeWindow[], id: string, t: { in: string; out: string }, now: string): { items: PlanItem[]; windows: TimeWindow[] } {
  const it = items.find((i) => i.id === id);
  if (!it) throw new Error("That plan is gone");
  const bad = addSessionProblem(it, t, now);
  if (bad) throw new Error(bad);
  const s = { in: t.in, out: t.out, edited: now.slice(0, 16) };
  let next: PlanItem;
  if (isClockedIn(it)) next = { ...it, sessions: [...(it.sessions ?? []), s].sort((a, b) => a.in.localeCompare(b.in)) };
  else {
    const all = [...planSessions(it), s].sort((a, b) => a.in.localeCompare(b.in));
    const top = all.at(-1)!;
    next = { ...it, clock: top, ...(all.length > 1 ? { sessions: all.slice(0, -1).map((x) => ({ ...x, out: x.out! })) } : {}) };
  }
  if (statusOf(next) === "committed" || statusOf(next) === "tbd") next = { ...next, status: "in_progress" };
  next = minutesBetween(t.in, t.out) >= 2 ? showUp([next], id, t.in.slice(0, 10))[0]! : next;
  const its = items.map((i) => (i.id === id ? next : i));
  const ws = windows.map((w) => (w.id === it.windowId && w.clockIn && t.in < w.clockIn ? { ...w, clockIn: t.in } : w));
  return { items: its, windows: ws };
}
/** Quick picks for "when did you start?": the window's start and 15, 30 and 60 minutes ago, inside the rules. */
export function startChoices(i: Pick<PlanItem, "sessions" | "clock" | "start" | "due">, w: Pick<TimeWindow, "start"> | undefined, now: string): Array<{ label: string; at: string }> {
  const k = planSessions(i).length - 1, n = now.slice(0, 16), cur = planSessions(i)[k];
  if (!cur) return [];
  const back = (m: number) => { const d = new Date(`${n}:00`); d.setMinutes(d.getMinutes() - m); const p = (x: number) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const out: Array<{ label: string; at: string }> = [];
  // Slice 116: the plan's own planned start first (owner 2026-12-27: planned 09:00, ▶ only at 10:39).
  if (i.start && (i.due ?? cur.in.slice(0, 10)) === cur.in.slice(0, 10)) out.push({ label: `Planned start, ${i.start}`, at: `${cur.in.slice(0, 10)}T${i.start}` });
  if (w && w.start.slice(0, 16) < cur.in && w.start.slice(0, 10) === n.slice(0, 10)) out.push({ label: `When the window started, ${w.start.slice(11, 16)}`, at: w.start.slice(0, 16) });
  for (const m of [15, 30, 60]) out.push({ label: `${m} min ago, ${back(m).slice(11, 16)}`, at: back(m) });
  return out.filter((c, x, all) => c.at < cur.in && all.findIndex((y) => y.at === c.at) === x && !sessionProblem(i, k, { in: c.at, ...(cur.out ? { out: cur.out } : {}) }, now));
}
/** Every work session of a plan, oldest first (the running one has no `out`). */
export function planSessions(i: Pick<PlanItem, "sessions" | "clock">): Array<{ in: string; out?: string; edited?: string }> {
  return [...(i.sessions ?? []), ...(i.clock ? [i.clock] : [])];
}
/** Minutes worked across every session; a running one counts up to `now`. */
export function workedMin(i: Pick<PlanItem, "sessions" | "clock">, now: string): number {
  return planSessions(i).reduce((t, s) => t + Math.max(0, minutesBetween(s.in, s.out ?? now.slice(0, 16))), 0);
}
/**
 * Slice 147 (asks review step 4): real minutes worked in [from, to], by the day each session started. A session
 * from ▶ and ⏸/✓ as pressed is "timed"; one whose start or end was set or fixed by hand (`edited`) is "set by you".
 */
export interface Worked { workedMin: number; timedMin: number; setMin: number; plans: number }
export function workedBetween(items: readonly PlanItem[], from: string, to: string, now: string): Worked {
  let timedMin = 0, setMin = 0, plans = 0;
  for (const i of items) {
    if (i.dropped) continue;
    let any = false;
    for (const s of planSessions(i)) {
      const d = s.in.slice(0, 10);
      if (d < from || d > to) continue;
      const m = Math.max(0, minutesBetween(s.in, s.out ?? now.slice(0, 16)));
      if (s.edited) setMin += m; else timedMin += m;
      any = true;
    }
    if (any) plans++;
  }
  return { workedMin: timedMin + setMin, timedMin, setMin, plans };
}
/** Minutes before the "Working on…?" nudge shows in a window where nothing is timing. */
export const START_NUDGE_MIN = 10;
/**
 * Slice 147: a window under way for 10 minutes or more, with open plans, where nothing has been timed since it
 * started and nothing runs anywhere: ask "Working on …?". `no` holds windows the owner said Not yet to.
 */
export function startNudge(windows: readonly TimeWindow[], items: readonly PlanItem[], now: string, no: readonly string[] = []): { window: TimeWindow; plans: PlanItem[] } | null {
  const n = now.slice(0, 16);
  if (items.some(isClockedIn)) return null;
  for (const w of [...windows].sort((a, b) => a.start.localeCompare(b.start))) {
    if (isRest(w) || w.closed || no.includes(w.id)) continue;
    const st = w.start.slice(0, 16);
    if (!(st <= n && n < w.end.slice(0, 16)) || minutesBetween(st, n) < START_NUDGE_MIN) continue;
    const mem = membersOf(w, items).filter((i) => !i.dropped);
    if (mem.some((i) => planSessions(i).some((s) => (s.out ?? n) > st))) continue;
    const open = windowOrder(mem.filter((i) => statusOf(i) !== "done"));
    if (open.length) return { window: w, plans: open };
  }
  return null;
}
/** Slice 147: answer the nudge: clock in to the plan from `at` (the window's start, or now). A start before now is marked as set by you. */
export function startFromNudge(items: readonly PlanItem[], windows: readonly TimeWindow[], id: string, at: string, now: string): { items: PlanItem[]; windows: TimeWindow[] } {
  const r = planClockIn(items, windows, id, now);
  const a = at.slice(0, 16);
  if (a >= now.slice(0, 16)) return { items: r.items, windows: r.windows };
  const it = r.items.find((i) => i.id === id)!;
  return editSession(r.items, r.windows, id, planSessions(it).length - 1, { in: a }, now);
}
/** A plan that was stopped, is not done or running, and has no note for that stop yet. */
export function needsStopNote(i: PlanItem): boolean {
  if (i.dropped || statusOf(i) === "done" || !i.clock?.out) return false;
  const last = i.stops?.[i.stops.length - 1];
  return !last || last.at < i.clock.out;
}
/** The note for the latest stop, if it has one. */
export function lastStop(i: PlanItem): StopNote | undefined {
  const last = i.stops?.[i.stops.length - 1];
  return last && i.clock?.out && last.at >= i.clock.out ? last : undefined;
}
/**
 * Save a stop note (slice 63). `by` is the projected completion, "YYYY-MM-DDTHH:MM" after now; on the
 * plan's own day it also becomes the plan's finish time. Empty answers are left out.
 */
export function addStopNote(items: readonly PlanItem[], id: string, note: { why?: string; next?: string; by?: string }, now: string): PlanItem[] {
  const n = now.slice(0, 16);
  const why = note.why?.trim().slice(0, 300), next = note.next?.trim().slice(0, 600);
  const by = note.by && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(note.by) && note.by > n ? note.by : undefined;
  return items.map((i) => {
    if (i.id !== id) return i;
    const at = i.clock?.out && i.clock.out > n ? i.clock.out : n;
    const s: StopNote = { at, ...(why ? { why } : {}), ...(next ? { next } : {}), ...(by ? { by } : {}) };
    const day = i.due ?? i.clock?.in.slice(0, 10);
    const fin = by && by.slice(0, 10) === day && (!i.start || i.start < by.slice(11, 16)) ? { time: by.slice(11, 16) } : {};
    return { ...i, ...fin, stops: [...(i.stops ?? []), s].slice(-20) };
  });
}
/** Complete (slice 63): the same as clocking out of a plan, which marks it done. */
export const planComplete = (items: readonly PlanItem[], windows: readonly TimeWindow[], id: string, now: string) => planClockOut(items, windows, id, now);
/** Clock out of a plan: it is done at that minute. The window is clocked out once nothing in it runs and every plan is done. */
export function planClockOut(items: readonly PlanItem[], windows: readonly TimeWindow[], id: string, now: string): { items: PlanItem[]; windows: TimeWindow[] } {
  const n = now.slice(0, 16);
  const its = items.map((i) => (i.id === id ? withStatus(endSession(i, n), "done", n) : i));
  const wid = items.find((i) => i.id === id)?.windowId;
  const ws = windows.map((w) => {
    if (w.id !== wid) return w;
    const mem = membersOf(w, its);
    const allDone = mem.length > 0 && mem.every((i) => statusOf(i) === "done") && !mem.some(isClockedIn);
    return allDone ? { ...w, clockIn: w.clockIn ?? n, clockOut: n } : w;
  });
  return { items: its, windows: ws };
}
export interface WindowClock { inAt?: string; outAt?: string; lateMin: number; earlyMin: number; overMin: number; wonMin: number; running?: PlanItem; line: string }
/** When a window was clocked in (late, early or on time) and out (early or over), and the minutes won. */
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** A clock time, with its weekday when it is on another day than `date` (slice 55): "15:47" or "Mon 15:47". */
export const clockTime = (stamp: string, date: string) => (stamp.slice(0, 10) === date ? stamp.slice(11, 16)
  : `${WEEKDAY[new Date(`${stamp.slice(0, 10)}T12:00:00Z`).getUTCDay()]} ${stamp.slice(11, 16)}`);
export function windowClock(w: TimeWindow, items: readonly PlanItem[]): WindowClock {
  const mem = w.closed ? items.filter((i) => w.itemIds.includes(i.id)) : membersOf(w, items);
  // Only work on this window's day, or inside its span, counts (owner bug 2026-12-16): a session from the
  // day before, when the plan was elsewhere, must not read as "clocked in Tue 18:19 · 18 h early".
  const mine = (st?: string) => !!st && (st.slice(0, 10) === w.date || (st >= w.start && st < w.end));
  const ins = mem.flatMap((i) => planSessions(i).map((x) => x.in)).filter(mine).sort();
  const inAt = ins[0] ?? (mine(w.clockIn) ? w.clockIn : undefined);
  const allDone = mem.length > 0 && mem.every((i) => statusOf(i) === "done");
  const runs = mem.filter(isClockedIn), running = runs[0];
  const cut = (t: string) => (t.length > 40 ? `${t.slice(0, 39).trimEnd()}…` : t);
  // A stored clock-out counts unless it was the automatic one (every plan done) and a plan was reopened since,
  // or it is from before the window started with nothing clocked in before it.
  const stored = w.clockOut && (w.closed || allDone || w.clockOut >= w.end) && (inAt ? w.clockOut >= inAt : w.clockOut >= w.start) ? w.clockOut : undefined;
  const outAt = stored ?? (!running && allDone ? mem.map((i) => i.clock?.out ?? i.doneAt).filter((x): x is string => mine(x)).sort().pop() : undefined);
  const late = inAt ? minutesBetween(w.start, inAt) : 0;
  const end = outAt ? minutesBetween(outAt, w.end) : 0;
  const hm2 = (s: string) => clockTime(s, w.date);
  const parts: string[] = [];
  if (inAt) parts.push(`Clocked in ${hm2(inAt)} · ${late > 0 ? `${fmtMin(late)} late` : late < 0 ? `${fmtMin(-late)} early` : "on time"}`);
  if (runs.length === 1) parts.push(`on ${cut(running!.text)} since ${hm2(running!.clock!.in)}`);
  else if (runs.length > 1) parts.push(`on ${runs.length} plans`);
  if (outAt) parts.push(`out ${hm2(outAt)} · ${end > 0 ? `${fmtMin(end)} early` : end < 0 ? `${fmtMin(-end)} over` : "on time"}`);
  if (outAt && end > 0) parts.push(`${fmtMin(end)} won`);
  const shows = mem.filter((i) => showedUpOn(i, w.date) && (!i.clock || planSessions(i).some((x) => mine(x.in)))).length;
  if (shows) parts.push(`${shows} show-up${shows === 1 ? "" : "s"}`);
  return { inAt, outAt, lateMin: Math.max(0, late), earlyMin: Math.max(0, end), overMin: Math.max(0, -end), wonMin: outAt ? Math.max(0, end) : 0, running, line: parts.join(" · ") };
}
/** Minutes won on a day: clocked out of windows before their end. */
export const wonOn = (windows: readonly TimeWindow[], items: readonly PlanItem[], date: string) =>
  windows.filter((w) => w.date === date && !w.level && !isRest(w)).reduce((n, w) => n + windowClock(w, items).wonMin, 0);

/**
 * Slice 142 (owner 2026-12-31): ▶ on a plan planned for a later day. The work starts now, so the
 * plan moves to today first (the same move as ⇢, at this minute: into the window running now, if
 * any) and then clocks in. The move is logged on the plan like any other.
 */
export function startNowFrom(items: readonly PlanItem[], windows: readonly TimeWindow[], id: string, now: string): { items: PlanItem[]; windows: TimeWindow[]; window?: TimeWindow; from?: string } {
  const it = items.find((i) => i.id === id);
  if (!it) throw new Error("That plan is gone");
  const from = it.due ?? windows.find((w) => w.id === it.windowId)?.date;
  const n = now.slice(0, 16);
  const m = moveTo(windows, items, id, { date: n.slice(0, 10), start: n.slice(11, 16) }, n);
  const c = planClockIn(m.items, m.windows, id, n);
  return { items: c.items, windows: c.windows, ...(m.window ? { window: c.windows.find((w) => w.id === m.window!.id) } : {}), ...(from ? { from } : {}) };
}
