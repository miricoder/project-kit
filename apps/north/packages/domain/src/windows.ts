/**
 * Windows mode (owner request, slice 32, ADR-0019): the day as time windows with success criteria.
 *
 * A routine lists the owner's must-haves (sleep, the 9–5, workout and travel, chores and cooking,
 * meals) by weekday. A day is built from it: must-have windows at their times, and the waking gaps
 * cut into growth windows of the chosen length. Each window has success criteria and plans; when it
 * closes the owner marks each criterion, rates focus and decides where every unfinished plan goes
 * (next window, later today, tomorrow, drop). Plans keep that record instead of just being crossed
 * out. Scores follow The 12 Week Year: done ÷ planned, 85% the bar. Pure, so it is tested without a
 * browser; times are local wall-clock stamps "YYYY-MM-DDTHH:MM".
 */
import { addDays } from "./plaindate.ts";
import type { ActionItem } from "./actions.ts";
import type { AlertTarget } from "./alerts.ts";
import { priorityWeight, statusOf, type PlanItem } from "./plan.ts";
import { dropTimes, fitTimes } from "./daywindows.ts";

export type WindowCategory = "sleep" | "work" | "training" | "chores" | "meals" | "self" | "growth" | "other";
export const CATEGORIES: ReadonlyArray<{ id: WindowCategory; label: string; color: string }> = [
  { id: "growth", label: "Growth", color: "#b98cff" },
  { id: "self", label: "Working on myself", color: "#c58cf0" },
  { id: "training", label: "Training + travel", color: "#27b07d" },
  { id: "work", label: "Work", color: "#4d8dff" },
  { id: "chores", label: "Chores + cooking", color: "#e4a93a" },
  { id: "meals", label: "Meals, getting ready", color: "#8a7b62" },
  { id: "sleep", label: "Sleep", color: "#5b6b80" },
  { id: "other", label: "Other", color: "#7f8da0" },
];
export const categoryOf = (id: WindowCategory) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1]!;

export type Outcome = "met" | "partly" | "missed";
export interface Criterion { id: string; text: string; target?: number; count?: number; outcome?: Outcome }

export interface WindowClose { at: string; focus?: number; note?: string; score: number | null }
export interface TimeWindow {
  id: string;
  /** The day it belongs to (a night's sleep belongs to the evening it starts). */
  date: string;
  start: string; end: string;
  title: string;
  category: WindowCategory;
  must: boolean;
  criteria: Criterion[];
  /** Plans worked on in this window. */
  itemIds: string[];
  /** Alerts in minutes before it closes. */
  alerts: number[];
  closed?: WindowClose;
  /** Where it came from: the routine, the owner, or Claude. */
  source?: "routine" | "owner" | "claude";
  /** Rest / inactive time (sleep is rest too): not scored, nothing rolls into it (slice 39). */
  rest?: boolean;
  /** The label was suggested by NORTH, so it follows the window's plans until the owner names it. */
  labelAuto?: boolean;
  /** The block of the day it was set in (slice 39). */
  blockId?: string;
  /** Slice 44: a window over a whole day, week, month, year or a custom range of days; it holds plans, never timed windows' work. */
  level?: SpanLevel;
  /** Slice 44: set for later (saved with a start in the future), so it is clocked in. */
  scheduled?: boolean;
  /** Slice 44: when the owner clocked in and out, and the times first planned before a clock-in moved them. */
  clockIn?: string; clockOut?: string;
  planned?: { start: string; end: string };
  /** Slice 52: the time-currency offer made in this window, and how it ended. */
  offer?: WindowOffer;
  /** Slice 52: a reward window (rest time you earned): no plans, no score, never in overlap checks. */
  reward?: { forId?: string; status: "locked" | "earned"; fromBank?: number };
  /** Slice 106: how the rest went (taken as planned, shorter, longer or skipped) and the minutes really taken. Unset = taken as planned. */
  restDone?: { status: "done" | "short" | "over" | "skipped"; minutes: number; at: string };
  /** Slice 51: overlapping windows the owner chose to keep apart (no more Combine suggestion for the pair). */
  keepApart?: string[];
  /** Slice 66: where a several-day window is, and its budget of cost lines by day. */
  where?: string;
  /** Slice 77: action items for this window. */
  actions?: ActionItem[];
  /** Fix 2026-12-24: what a rest or time-bank window cost (it holds no plans to carry them). Counted in the daily limit. */
  costs?: import("./plancosts.ts").PlanCost[];
  /** Slice 138: its action items are things to buy, each with its price. */
  storeRun?: boolean;
  /** Slice 143: receipts scanned into this store run, kept as history. */
  receipts?: import("./receipt.ts").Receipt[];
  budget?: import("./budget.ts").WindowBudget;
  /** Slice 74: Schengen or not, when the owner corrected what "where" says. */
  zone?: import("./schengen.ts").Zone;
  /** Slice 91: kept in this city's time (times are still stored in the device's clock), and cities the owner said no to. */
  tz?: import("./timezones.ts").ItemZone;
  tzNo?: string[];
  createdAt: string;
}
/** Slice 52: finish the window's plans by `target` and earn minutes of free time. */
export interface WindowOffer {
  at: string; target: string; rate: number; minutes: number;
  status: "accepted" | "declined" | "earned" | "missed";
  activity?: string; mode?: "asap" | "at" | "bank"; rewardId?: string;
  doneAt?: string; earned?: number;
  /** The plans the offer was made for; a plan added later moves the target. */
  planIds?: string[];
}
export type SpanLevel = "day" | "week" | "month" | "year" | "span";
/** A window over whole days (slice 44): kept out of a day's timed windows, roll-over, auto-placement and scores by hour. */
export const isSpan = (w: Pick<TimeWindow, "level">) => !!w.level;

export interface MustHave { id: string; title: string; category: WindowCategory; start: string; end: string; /** 0 = Sunday … 6 = Saturday */ days: number[] }
export type PlanStyle = "recovery" | "timebox" | "deep" | "score12";
export const STYLES: ReadonlyArray<{ id: PlanStyle; label: string; who: string; how: string }> = [
  { id: "recovery", label: "Recovery-first", who: "after Ronaldo’s sleep coach, Nick Littlehales", how: "Sleep counted in 90-minute cycles, 35 a week; a short midday recovery window counts toward them." },
  { id: "timebox", label: "Timebox", who: "after Elon Musk’s 5-minute slots", how: "Growth windows are split into 15-minute slots so work cannot spread to fill the time." },
  { id: "deep", label: "Deep work", who: "after Cal Newport", how: "Growth windows of 90 minutes with no distractions, and a 15-minute window each evening to plan tomorrow." },
  { id: "score12", label: "12-week score", who: "after The 12 Week Year", how: "Every window scored done ÷ planned; aim for 85% a week, and adjust the plan when you miss it." },
];
export interface Routine {
  id: "routine";
  mustHaves: MustHave[];
  /** Growth window length in minutes (30–240). */
  windowMin: number;
  /** Default close alerts for new windows, minutes before close. */
  alerts: number[];
  style: PlanStyle;
  /** Waking day: windows are only filled between these (sleep is a must-have). */
  dayStart: string; dayEnd: string;
  /** Parts of the day, each with its own window length (slice 39). Unset: one block, dayStart–dayEnd. */
  blocks?: DayBlock[];
  /** Plans for today with no window go into the next window or free slot when it starts (slice 40). Default on. */
  autoPlace?: boolean;
  /** Remind me to clock in to windows set for later (slice 44). Default on. */
  clockRemind?: boolean;
}
/** A part of the day (morning, afternoon …) cut into windows of its own length, or one rest period. */
export interface DayBlock { id: string; name: string; start: string; end: string; windowMin: number; rest: boolean }

const WEEKDAYS_ALL = [0, 1, 2, 3, 4, 5, 6];
const WORKDAYS = [1, 2, 3, 4, 5];
export function defaultRoutine(): Routine {
  return {
    id: "routine", windowMin: 120, alerts: [15, 5], style: "score12", dayStart: "05:30", dayEnd: "22:00",
    mustHaves: [
      { id: "m-train", title: "Workout + travel", category: "training", start: "05:30", end: "07:30", days: WORKDAYS },
      { id: "m-ready", title: "Get ready · breakfast", category: "meals", start: "07:30", end: "09:00", days: WORKDAYS },
      { id: "m-work", title: "Work 9–5", category: "work", start: "09:00", end: "17:00", days: WORKDAYS },
      { id: "m-chores", title: "Chores + cooking", category: "chores", start: "19:30", end: "20:30", days: WEEKDAYS_ALL },
      { id: "m-sleep", title: "Sleep", category: "sleep", start: "22:00", end: "05:30", days: WEEKDAYS_ALL },
    ],
  };
}

// ---------------------------------------------------------------- time
const toMin = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const weekday = (date: string) => new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10))).getUTCDay();
/** Minutes between two stamps. */
export function minutesBetween(a: string, b: string): number {
  const ms = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16));
  return Math.round((ms(b) - ms(a)) / 60000);
}
/** A window's start and end stamps from a day and times; an end at or before the start is the next day. */
export function stamps(date: string, start: string, end: string): { start: string; end: string } {
  return { start: `${date}T${start}`, end: toMin(end) > toMin(start) ? `${date}T${end}` : `${addDays(date, 1)}T${end}` };
}
export const windowMinutes = (w: Pick<TimeWindow, "start" | "end">) => minutesBetween(w.start, w.end);

// ---------------------------------------------------------------- building a day
/**
 * The day's windows from the routine: must-haves on that weekday at their times, then each waking
 * gap of 30 minutes or more cut into growth windows of `windowMin` (the last one shorter). Style
 * "deep" uses 90-minute growth windows and adds "Plan tomorrow" before sleep; "timebox" adds 15-minute
 * slot criteria; "recovery" snaps sleep to whole 90-minute cycles.
 */
export function buildDay(r: Routine, date: string, id: () => string, now: string): TimeWindow[] {
  const day = weekday(date);
  const musts = r.mustHaves.filter((m) => m.days.includes(day));
  const out: TimeWindow[] = [];
  const mk = (start: string, end: string, title: string, category: WindowCategory, must: boolean, criteria: Criterion[] = []): TimeWindow =>
    ({ id: id(), date, ...stamps(date, start, end), title, category, must, criteria, itemIds: [], alerts: [...r.alerts], source: "routine", createdAt: now });
  for (const m of musts) {
    let end = m.end;
    if (r.style === "recovery" && m.category === "sleep") {
      const len = (toMin(m.end) - toMin(m.start) + 1440) % 1440 || 1440;
      const cycles = Math.max(1, Math.round(len / 90));
      end = hhmm(toMin(m.start) + cycles * 90);
    }
    out.push(mk(m.start, end, m.category === "sleep" && r.style === "recovery" ? `${m.title} · ${Math.round((toMin(end) - toMin(m.start) + 1440) % 1440 / 90)} cycles` : m.title, m.category, true));
  }
  // Waking gaps between dayStart and dayEnd not covered by a must-have.
  const busy = out.map((w) => {
    const s = minutesBetween(`${date}T00:00`, w.start), e = minutesBetween(`${date}T00:00`, w.end);
    return [s, e] as const;
  }).sort((a, b) => a[0] - b[0]);
  const ds = toMin(r.dayStart);
  let de = toMin(r.dayEnd); if (de <= ds) de += 1440;
  const len = r.style === "deep" ? 90 : Math.min(240, Math.max(30, r.windowMin));
  let cursor = ds;
  const gaps: Array<[number, number]> = [];
  for (const [s, e] of busy) {
    if (e <= cursor) continue;
    if (s > cursor) gaps.push([cursor, Math.min(s, de)]);
    cursor = Math.max(cursor, e);
    if (cursor >= de) break;
  }
  if (cursor < de) gaps.push([cursor, de]);
  for (const [gs, ge] of gaps) {
    for (let s = gs; ge - s >= 30; s += len) {
      const e = Math.min(ge, s + len);
      const crit = r.style === "timebox" ? Array.from({ length: Math.min(8, Math.floor((e - s) / 15)) }, (_, i) => ({ id: id(), text: `Slot ${i + 1} · ${hhmm(s + i * 15)}` })) : [];
      out.push(mk(hhmm(s), hhmm(e), "Growth", "growth", false, crit));
    }
  }
  if (r.style === "deep") {
    const sleep = out.find((w) => w.category === "sleep");
    if (sleep) {
      const end = sleep.start.slice(11), start = hhmm(toMin(end) - 15 + (toMin(end) < 15 ? 1440 : 0));
      const before = out.find((w) => w !== sleep && w.end > `${date}T${start}` && w.start < sleep.start);
      if (before && !before.must) before.end = `${date}T${start}`;
      out.push(mk(start, end, "Plan tomorrow", "self", false, [{ id: id(), text: "Tomorrow’s windows have a goal each" }]));
    }
  }
  return out.filter((w) => windowMinutes(w) > 0).sort((a, b) => a.start.localeCompare(b.start));
}

/** Waking day: windows in the order they happen; a window is open when start ≤ now < end. */
export const windowsOn = (ws: readonly TimeWindow[], date: string) => ws.filter((w) => w.date === date).sort((a, b) => a.start.localeCompare(b.start));
export const currentWindow = (ws: readonly TimeWindow[], now: string) => ws.find((w) => !w.closed && !w.level && w.start <= now.slice(0, 16) && now.slice(0, 16) < w.end) ?? null;
export const nextWindow = (ws: readonly TimeWindow[], after: string) => [...ws].filter((w) => !w.closed && !w.level && w.start >= after.slice(0, 16)).sort((a, b) => a.start.localeCompare(b.start))[0] ?? null;
/** Windows whose time is over but which were never closed: offered for close-out. */
export const unclosed = (ws: readonly TimeWindow[], now: string) => ws.filter((w) => !w.closed && !w.level && !w.reward && w.end <= now.slice(0, 16) && w.category !== "sleep").sort((a, b) => a.start.localeCompare(b.start));

// ---------------------------------------------------------------- scoring
/** One criterion's credit: met 1, partly its count ÷ target (else ½), missed 0. */
export function credit(c: Criterion): number {
  if (c.outcome === "met") return 1;
  if (c.outcome === "missed") return 0;
  if (c.outcome === "partly") return c.target ? Math.max(0, Math.min(1, (c.count ?? 0) / c.target)) : 0.5;
  if (c.target) return Math.max(0, Math.min(1, (c.count ?? 0) / c.target));
  return 0;
}
/**
 * A window's score, 0–1: its criteria's average credit, else the share of its plans done; null for a
 * window with neither (nothing was promised, so nothing is scored).
 */
export function windowScore(w: Pick<TimeWindow, "criteria" | "itemIds"> & { id?: string }, items: readonly PlanItem[]): number | null {
  if (w.criteria.length) return w.criteria.reduce((s, c) => s + credit(c), 0) / w.criteria.length;
  return weightedDone((w.id ? heldBy({ id: w.id, itemIds: w.itemIds }, items) : items.filter((i) => w.itemIds.includes(i.id))).filter((i) => !i.dropped));
}
/**
 * The plans a window answers for (slice 53): in it now, done in it, or taken out of it to no other
 * window. A plan that rolled or moved on to another window is that window's, not this one's, even
 * though this window's history (itemIds) still lists it.
 */
export const heldBy = (w: Pick<TimeWindow, "id" | "itemIds">, items: readonly PlanItem[]): PlanItem[] =>
  items.filter((i) => i.windowId === w.id || (w.itemIds.includes(i.id) && (!i.windowId || !!i.log?.some((l) => l.windowId === w.id && l.outcome === "done"))));
/**
 * Slice 112 (owner bug 2026-12-25, reopened): a plan carried 3+ times has had its decision when it sits in an open
 * window that hasn't ended and the owner has acted on it: clocked in to it today (before or after its last roll:
 * work in an ended window rolls the plan on when you clock out), marked it in progress, or moved it after its last
 * roll. An automatic roll into the next window with no work on it is not a decision, so that plan still
 * "Needs a decision".
 */
export function decidedSinceCarry(i: PlanItem, windows: readonly Pick<TimeWindow, "id" | "closed" | "level" | "end">[], now: string): boolean {
  const w = windows.find((x) => x.id === i.windowId);
  if (!w || w.closed || w.level || w.end <= now) return false;
  const today = now.slice(0, 10);
  const lastCarry = (i.log ?? []).filter((l) => l.outcome === "carried").map((l) => l.at.slice(0, 16)).sort().pop() ?? "";
  const workedToday = [...(i.sessions ?? []), ...(i.clock ? [i.clock] : [])].some((x) => x.in.slice(0, 10) === today || (x.out ?? "").slice(0, 10) === today);
  return workedToday || statusOf(i) === "in_progress" || (i.log ?? []).some((l) => l.outcome !== "carried" && l.at.slice(0, 16) >= lastCarry);
}
/** Share of plans done, weighted by priority (slice 47): high 3, medium 2, low 1. */
export function weightedDone(plans: readonly PlanItem[]): number | null {
  const all = plans.reduce((a, i) => a + priorityWeight(i.priority), 0);
  return all ? plans.filter((i) => statusOf(i) === "done").reduce((a, i) => a + priorityWeight(i.priority), 0) / all : null;
}
/** Outcome a live count implies, used to pre-fill the close-out. */
export const impliedOutcome = (c: Criterion): Outcome => (c.target ? ((c.count ?? 0) >= c.target ? "met" : (c.count ?? 0) > 0 ? "partly" : "missed") : c.outcome ?? "missed");

// ---------------------------------------------------------------- closing a window
export type CarryTo = "next" | "later" | "tomorrow" | "drop";
export interface ItemLog { at: string; windowId: string; outcome: "done" | "carried" | "dropped"; to?: CarryTo }

export interface CloseInput {
  criteria: Record<string, { outcome: Outcome; count?: number }>;
  focus?: number; note?: string;
  /** For each unfinished plan in the window: where it goes. */
  carry: Record<string, CarryTo>;
}

/**
 * Close a window: record each criterion and the score, then move every plan. Done plans log
 * "done"; unfinished ones go to the next open window today, back to the day's list (later today),
 * to tomorrow, or are dropped — each move logged on the plan with a carry count.
 */
export function closeWindow(windows: readonly TimeWindow[], items: readonly PlanItem[], windowId: string, input: CloseInput, now: string): { windows: TimeWindow[]; items: PlanItem[] } {
  const w = windows.find((x) => x.id === windowId);
  if (!w) return { windows: [...windows], items: [...items] };
  const criteria = w.criteria.map((c) => ({ ...c, ...(input.criteria[c.id] ?? { outcome: impliedOutcome(c) }) }));
  const next = nextWindow(windows.filter((x) => x.id !== w.id && x.date === w.date && x.category !== "sleep"), w.end);
  const moveToNext: string[] = [];
  const nextItems = items.map((i) => {
    if (!w.itemIds.includes(i.id)) return i;
    const log = [...(i.log ?? [])];
    if (statusOf(i) === "done") return { ...i, log: [...log, { at: now, windowId: w.id, outcome: "done" as const }] };
    // A plan that already rolled on (or was moved) to another window keeps its place (slice 43 audit).
    if (i.windowId && i.windowId !== w.id) return i;
    const to = input.carry[i.id] ?? "later";
    if (to === "drop") return { ...i, dropped: true, windowId: undefined, log: [...log, { at: now, windowId: w.id, outcome: "dropped" as const }] };
    const carried = (i.carried ?? 0) + 1;
    const entry = { at: now, windowId: w.id, outcome: "carried" as const, to };
    // Its planned times were for this window: they go, its length stays (slice 60, as roll-over does).
    const free = dropTimes(i);
    if (to === "next" && next) { moveToNext.push(i.id); return { ...free, carried, windowId: next.id, due: next.date, log: [...log, entry] }; }
    if (to === "tomorrow") return { ...free, carried, windowId: undefined, due: addDays(w.date, 1), log: [...log, entry] };
    return { ...free, carried, windowId: undefined, due: w.date, log: [...log, { ...entry, to: to === "next" ? "later" as const : to }] };
  });
  const score = windowScore({ id: w.id, criteria, itemIds: w.itemIds }, nextItems);
  const nextWindows = windows.map((x) => {
    if (x.id === w.id) return { ...x, criteria, closed: { at: now, focus: input.focus, note: input.note?.trim() || undefined, score } };
    if (next && x.id === next.id && moveToNext.length) return { ...x, itemIds: [...x.itemIds, ...moveToNext.filter((id) => !x.itemIds.includes(id))] };
    return x;
  });
  return { windows: nextWindows, items: nextItems };
}

/** Put a plan into a window (and onto its day); a plan is in one window at a time. */
export function assignToWindow(windows: readonly TimeWindow[], items: readonly PlanItem[], itemId: string, windowId: string | null): { windows: TimeWindow[]; items: PlanItem[] } {
  const target = windowId ? windows.find((w) => w.id === windowId) : undefined;
  return {
    windows: windows.map((w) => ({ ...w, itemIds: w.id === windowId ? (w.itemIds.includes(itemId) ? w.itemIds : [...w.itemIds, itemId]) : w.itemIds.filter((x) => x !== itemId) })),
    // Planned times wholly outside the window are left over from before: cleared, length kept (slice 60).
    items: items.map((i) => (i.id === itemId ? { ...(target ? fitTimes(i, target) : i), windowId: target?.id, due: target?.date ?? i.due } : i)),
  };
}

// ---------------------------------------------------------------- analysis
export interface Stats {
  /** Score over closed windows with something promised, weighted by how much was promised. */
  score: number | null; met: number; planned: number; windowsClosed: number; windowsTotal: number;
  byCategory: Array<{ id: WindowCategory; label: string; color: string; plannedMin: number; doneMin: number }>;
  sleepMinPerNight: number | null;
  /** Average score by the hour a window starts (6, 8, 10 … two-hour buckets). */
  byHour: Array<{ hour: number; score: number | null }>;
  carryRate: number | null;
  /** Plans carried three times or more, still open: they need a decision. */
  stuck: PlanItem[];
  focus: number | null;
}

/**
 * How I did, from `from` to `to` (local dates), as of `now` (default: the end of `to`).
 * Only windows that have started count (slice 47: upcoming windows made the day look unfinished).
 * A window scores once it is closed or has ended: close-out criteria if it has them, else its plans
 * (done in it or by now), so clocking plans in and out is enough; a close-out is not needed.
 */
export function stats(windows: readonly TimeWindow[], items: readonly PlanItem[], from: string, to: string, now?: string): Stats {
  const cut = (now ?? `${to}T23:59`).slice(0, 16);
  // Reward windows (slice 52) are earned free time: never scored.
  const ws = windows.filter((w) => w.date >= from && w.date <= to && !w.level && !w.reward && w.start <= cut);
  let met = 0, planned = 0;
  const closed = ws.filter((w) => w.closed);
  for (const w of ws.filter((x) => x.closed || x.end <= cut)) {
    if (w.criteria.length && w.closed) { planned += w.criteria.length; met += w.criteria.reduce((s, c) => s + credit(c), 0); }
    else if (w.itemIds.length) {
      const mine = heldBy(w, items).filter((i) => !i.dropped);
      const done = (i: PlanItem) => i.log?.some((l) => l.windowId === w.id && l.outcome === "done") || (statusOf(i) === "done" && (!i.doneAt || i.doneAt <= cut));
      const wt = (i: PlanItem) => priorityWeight(i.priority);
      planned += mine.reduce((a, i) => a + wt(i), 0); met += mine.filter(done).reduce((a, i) => a + wt(i), 0);
    }
  }
  const byCategory = CATEGORIES.map((c) => ({ ...c, plannedMin: 0, doneMin: 0 }));
  for (const w of ws) {
    const row = byCategory.find((c) => c.id === w.category)!;
    const m = windowMinutes(w);
    row.plannedMin += m;
    if (w.closed && (w.closed.score === null || w.closed.score > 0)) row.doneMin += m;
    else if (w.must && !w.closed && w.end <= `${to}T23:59`) row.doneMin += 0;
  }
  const nights = ws.filter((w) => w.category === "sleep");
  const hours = [6, 8, 10, 12, 14, 16, 18, 20];
  const byHour = hours.map((h) => {
    const xs = closed.filter((w) => w.closed!.score !== null && Math.floor(+w.start.slice(11, 13) / 2) * 2 === h).map((w) => w.closed!.score!);
    return { hour: h, score: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null };
  });
  const inWindows = items.filter((i) => i.log?.some((l) => ws.some((w) => w.id === l.windowId)));
  const carriedOnes = inWindows.filter((i) => i.log!.some((l) => l.outcome === "carried" && ws.some((w) => w.id === l.windowId)));
  const focusVals = closed.map((w) => w.closed!.focus).filter((f): f is number => typeof f === "number");
  return {
    score: planned ? met / planned : null, met: Math.round(met * 10) / 10, planned, windowsClosed: closed.length, windowsTotal: ws.filter((w) => w.category !== "sleep").length,
    byCategory: byCategory.filter((c) => c.plannedMin > 0),
    sleepMinPerNight: nights.length ? Math.round(nights.reduce((s, w) => s + windowMinutes(w), 0) / nights.length) : null,
    byHour, carryRate: inWindows.length ? carriedOnes.length / inWindows.length : null,
    stuck: items.filter((i) => (i.carried ?? 0) >= 3 && !i.dropped && statusOf(i) !== "done" && !decidedSinceCarry(i, windows, now ? now.slice(0, 16) : `${to}T00:00`)),
    focus: focusVals.length ? Math.round((focusVals.reduce((a, b) => a + b, 0) / focusVals.length) * 10) / 10 : null,
  };
}

// ---------------------------------------------------------------- what-if
export interface DayBudget { sleep: number; work: number; training: number; chores: number; meals: number; self: number }
/** Hours a day the routine gives each kind of time on a workday, and what is left. */
export function budgetOf(r: Routine): DayBudget & { free: number } {
  const b: DayBudget = { sleep: 0, work: 0, training: 0, chores: 0, meals: 0, self: 0 };
  for (const m of r.mustHaves.filter((x) => x.days.includes(3))) {
    const len = ((toMin(m.end) - toMin(m.start) + 1440) % 1440 || 1440) / 60;
    if (m.category in b) b[m.category as keyof DayBudget] += len;
  }
  return { ...b, free: Math.max(0, 24 - Object.values(b).reduce((a, x) => a + x, 0)) };
}
/** Below this, NORTH warns: sleep-science reviews link less to worse health and performance. */
export const MIN_SLEEP_H = 7;
export function compare(now: DayBudget, next: DayBudget): { gained: number; perWeek: number; sleepWarning: boolean } {
  const sum = (b: DayBudget) => b.sleep + b.work + b.training + b.chores + b.meals;
  const gained = Math.round((sum(now) - sum(next)) * 100) / 100;
  return { gained, perWeek: Math.round(gained * 7 * 10) / 10, sleepWarning: next.sleep < MIN_SLEEP_H };
}

// ---------------------------------------------------------------- alerts
/** Where a notification opens (slice 57): the Plan page on one window or one plan. Ids are random, never content. */
export const openRoute = (kind: "window" | "plan", id: string) => `#/plan?open=${kind}:${id.replace(/[^\w-]/g, "").slice(0, 64)}`;
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Mon Dec 14 · 15:03–19:03": which window, whatever its title. */
export function windowWhen(w: Pick<TimeWindow, "date" | "start" | "end">): string {
  const d = new Date(`${w.date}T12:00:00Z`);
  return `${WEEK[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} · ${w.start.slice(11, 16)}–${w.end.slice(11, 16)}`;
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/**
 * A window's close alerts as reminder targets (slice 30 engine): "⏱ Deep work · closes in 15 min".
 * Slice 57: the second line says which window (day and times) and its plans now (left and done),
 * and tapping it opens that window.
 */
export function windowTarget(w: TimeWindow, items: readonly PlanItem[] = []): AlertTarget | null {
  if (w.closed || w.category === "sleep" || w.level || (!w.alerts.length && !w.clockIn)) return null;
  // Clocked in (slice 44): also a reminder to clock out when it ends.
  const alerts = w.clockIn && !w.alerts.includes(0) ? [...w.alerts, 0] : [...w.alerts];
  const mine = heldBy(w, items).filter((i) => !i.dropped);
  const done = mine.filter((i) => statusOf(i) === "done").length, left = mine.length - done;
  const what = w.criteria.length ? plural(w.criteria.length, "success criterion").replace("criterions", "criteria")
    : mine.length ? [left ? `${plural(left, "plan")} left` : "", done ? `${done} done` : ""].filter(Boolean).join(" · ") : categoryOf(w.category).label;
  return { key: `window:${w.id}`, kind: "window", name: w.title, detail: `${windowWhen(w)} · ${what}`,
    deadline: w.end, allDay: false, alerts, route: openRoute("window", w.id) };
}

// ---------------------------------------------------------------- Claude: brief out, plan in
export const PLAN_TAG = "north-plan";
/** What Claude gets: routine, the week's windows and scores, stuck plans. Never finances. */
export function briefFor(r: Routine, windows: readonly TimeWindow[], items: readonly PlanItem[], today: string): string {
  const from = addDays(today, -6);
  const s = stats(windows, items, from, today);
  const lines = [
    "NORTH Time Coach brief (plans only, no finances).",
    `Today: ${today}. Style: ${STYLES.find((x) => x.id === r.style)?.label}. Growth window length: ${r.windowMin} min. Waking day ${r.dayStart}–${r.dayEnd}.`,
    "Must-haves:", ...r.mustHaves.map((m) => `- ${m.title} (${m.category}) ${m.start}–${m.end} on ${m.days.map((d) => "SuMoTuWeThFrSa".slice(d * 2, d * 2 + 2)).join(" ")}`),
    `Last 7 days: score ${s.score === null ? "n/a" : Math.round(s.score * 100) + "%"} (target 85%), ${s.windowsClosed}/${s.windowsTotal} windows closed, average focus ${s.focus ?? "n/a"}, sleep ${s.sleepMinPerNight ? (s.sleepMinPerNight / 60).toFixed(1) + " h/night" : "n/a"}.`,
    ...(s.stuck.length ? ["Plans carried 3+ times:", ...s.stuck.map((i) => `- ${i.text} (carried ${i.carried}×)`)] : []),
    "Open plans:", ...items.filter((i) => statusOf(i) !== "done" && !i.dropped).slice(0, 30).map((i) => `- ${i.text}${i.due ? ` (day ${i.due})` : ""}`),
    "",
    `Reply with your advice, then ONE fenced block tagged ${PLAN_TAG} holding JSON: {"windows":[{"date":"YYYY-MM-DD","start":"HH:MM","end":"HH:MM","title":"…","category":"growth|self|training|work|chores|meals|sleep|other","must":false,"criteria":[{"text":"…","target":3}]}]}. Keep at least 7 h of sleep a night.`,
  ];
  return lines.join("\n");
}

export interface PlanImport { windows: Array<Omit<TimeWindow, "id" | "itemIds" | "createdAt" | "alerts" | "closed"> & { alerts?: number[] }>; errors: string[] }
/** Read Claude's plan block (or bare JSON) into windows, checking every field; nothing is applied here. */
export function parsePlan(text: string): PlanImport {
  const m = text.match(new RegExp("```\\s*" + PLAN_TAG + "\\s*([\\s\\S]*?)```")) ?? text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = (m ? m[1]! : text).trim();
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return { windows: [], errors: ["No plan found. Copy Claude’s whole reply, including the north-plan block."] }; }
  const list = (data as { windows?: unknown }).windows;
  if (!Array.isArray(list)) return { windows: [], errors: ["The plan has no windows list."] };
  const errors: string[] = []; const out: PlanImport["windows"] = [];
  const cats = new Set(CATEGORIES.map((c) => c.id));
  list.slice(0, 200).forEach((x, n) => {
    const w = x as Record<string, unknown>;
    const date = String(w.date ?? ""), start = String(w.start ?? ""), end = String(w.end ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) { errors.push(`Window ${n + 1}: needs a date (YYYY-MM-DD) and start/end times (HH:MM).`); return; }
    const category = (cats.has(w.category as WindowCategory) ? w.category : "other") as WindowCategory;
    const title = String(w.title ?? "").trim().slice(0, 80) || categoryOf(category).label;
    const criteria = (Array.isArray(w.criteria) ? w.criteria : []).slice(0, 10).map((c, i) => {
      const cc = c as Record<string, unknown>;
      const target = Number(cc.target);
      return { id: `c${n}-${i}`, text: String(cc.text ?? "").trim().slice(0, 120), ...(Number.isInteger(target) && target > 0 ? { target } : {}) };
    }).filter((c) => c.text);
    out.push({ date, ...stamps(date, start, end), title, category, must: w.must === true, criteria, source: "claude" });
  });
  return { windows: out, errors };
}

/** Apply imported windows: they replace open windows on the same days; closed windows are kept. */
export function applyPlan(windows: readonly TimeWindow[], items: readonly PlanItem[], plan: PlanImport, alerts: number[], id: () => string, now: string): { windows: TimeWindow[]; items: PlanItem[]; days: string[] } {
  const days = [...new Set(plan.windows.map((w) => w.date))].sort();
  const replaced = new Set(windows.filter((w) => days.includes(w.date) && !w.closed).map((w) => w.id));
  const kept = windows.filter((w) => !replaced.has(w.id));
  const added: TimeWindow[] = plan.windows.map((w) => ({ ...w, id: id(), criteria: w.criteria.map((c) => ({ ...c, id: id() })), itemIds: [], alerts: w.alerts ?? [...alerts], createdAt: now }));
  return { windows: [...kept, ...added], items: items.map((i) => (i.windowId && replaced.has(i.windowId) ? { ...i, windowId: undefined } : i)), days };
}

