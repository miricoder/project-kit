/**
 * Overlapping windows (slice 51) and time as currency (slice 52).
 *
 * Overlaps: windows may overlap; NORTH labels them and offers to combine them, and window time is
 * counted once (the union), so an overlap never makes free time that is not there.
 *
 * Time as currency: one ledger for a day (planned, due by now, done, behind, left, slack in the window
 * and the day, banked, extras), an offer to finish a window early for free time at a rate, rewards
 * placed on the calendar, and a time bank that carries over (up to 2 h).
 */
import { addDays } from "./plaindate.ts";
import { localStamp, statusOf, windowOrder, type PlanItem } from "./plan.ts";
import { heldBy, minutesBetween, type TimeWindow, type WindowOffer } from "./windows.ts";
import { dueStamp, earned, isRest, membersOf, plannedMinutes, refreshLabels } from "./daywindows.ts";

/** Windows under this many minutes apart are "close" (a label, not a problem). */
export const NEAR_MIN = 15;
/** An offer needs at least this much slack in the window. */
export const OFFER_MIN_SLACK = 10;
/** Most minutes one window's offer can earn. */
export const REWARD_CAP = 60;
/** Most minutes the time bank carries into the next day. */
export const CARRY_CAP = 120;
export const RATE_STEP = 0.25;
export const RATE_MAX = 1.5;
/** On-time days in a row that earn the streak bonus. */
export const STREAK_DAYS = 3;

/** A stamp moved by minutes ("YYYY-MM-DDTHH:MM"). */
export function addMin(s: string, m: number): string {
  const t = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16)) + m * 60000;
  return new Date(t).toISOString().slice(0, 16);
}
const later = (a: string, b: string) => (a > b ? a : b);
const sooner = (a: string, b: string) => (a < b ? a : b);
/** A timed window that takes part in overlaps and the day's time: not a day/week span and not a reward. */
const timed = (w: TimeWindow) => !w.level && !w.reward;

// ---------------------------------------------------------------- overlaps (slice 51)
export type RelationKind = "overlap" | "inside" | "holds" | "near";
export interface Relation { kind: RelationKind; other: TimeWindow; minutes: number }

/** How a window sits against the others: overlapping (minutes shared), inside or holding another, or close after one. */
export function windowRelations(w: TimeWindow, windows: readonly TimeWindow[], now?: string): Relation[] {
  // A window that is closed, or over by `now`, has nothing left to clash with (slice 53).
  const over = (x: TimeWindow) => !!x.closed || (!!now && x.end <= now.slice(0, 16));
  if (!timed(w) || over(w)) return [];
  const out: Relation[] = [];
  for (const o of windows) {
    if (o.id === w.id || !timed(o) || over(o)) continue;
    const shared = minutesBetween(later(w.start, o.start), sooner(w.end, o.end));
    if (shared > 0) {
      const same = o.start === w.start && o.end === w.end;
      const kind: RelationKind = same ? "overlap" : o.start <= w.start && w.end <= o.end ? "inside" : w.start <= o.start && o.end <= w.end ? "holds" : "overlap";
      out.push({ kind, other: o, minutes: shared });
    } else if (o.end <= w.start) {
      const gap = minutesBetween(o.end, w.start);
      if (gap > 0 && gap < NEAR_MIN) out.push({ kind: "near", other: o, minutes: gap });
    }
  }
  const rank = { inside: 0, holds: 1, overlap: 2, near: 3 } as const;
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.other.start.localeCompare(b.other.start));
}
/** Two windows that shared time and both got every plan done: a multitasking win (slice 61). */
export interface Multitask { a: TimeWindow; b: TimeWindow; minutes: number }
const completed = (w: TimeWindow, items: readonly PlanItem[]) => {
  if (!timed(w) || isRest(w)) return false;
  const held = heldBy(w, items);
  return held.length > 0 && held.every((i) => statusOf(i) === "done");
};
/** Multitasking wins among windows on days from `from` to `to` (inclusive), earliest first. */
export function multitaskWins(windows: readonly TimeWindow[], items: readonly PlanItem[], from: string, to: string): Multitask[] {
  const ws = windows.filter((w) => w.date >= from && w.date <= to && completed(w, items)).sort((a, b) => a.start.localeCompare(b.start));
  const out: Multitask[] = [];
  ws.forEach((a, k) => {
    for (const b of ws.slice(k + 1)) {
      const minutes = minutesBetween(later(a.start, b.start), sooner(a.end, b.end));
      if (minutes > 0) out.push({ a, b, minutes });
    }
  });
  return out;
}
/** The multitasking wins one window is part of. */
export function multitaskWith(w: TimeWindow, windows: readonly TimeWindow[], items: readonly PlanItem[]): Array<{ other: TimeWindow; minutes: number }> {
  return multitaskWins(windows, items, addDays(w.date, -1), addDays(w.date, 1))
    .filter((m) => m.a.id === w.id || m.b.id === w.id).map((m) => ({ other: m.a.id === w.id ? m.b : m.a, minutes: m.minutes }));
}
/** The windows a window clashes with (overlap, inside or holding), nearest first. */
export const clashes = (w: TimeWindow, windows: readonly TimeWindow[]) => windowRelations(w, windows).filter((r) => r.kind !== "near");

/** Two windows NORTH may offer to combine: both open, timed, not rest, sharing time, and not kept apart. */
export function canCombine(a: TimeWindow, b: TimeWindow): boolean {
  if (a.id === b.id || !timed(a) || !timed(b) || a.closed || b.closed || isRest(a) || isRest(b)) return false;
  if (a.keepApart?.includes(b.id) || b.keepApart?.includes(a.id)) return false;
  return minutesBetween(later(a.start, b.start), sooner(a.end, b.end)) > 0;
}
/** The first window this one could be combined with, if any. */
export const combineWith = (w: TimeWindow, windows: readonly TimeWindow[]) =>
  clashes(w, windows).map((r) => r.other).find((o) => canCombine(w, o));

/**
 * Combine two windows into the earlier one: from the earliest start to the latest end. Every plan moves in,
 * the earlier window's first, each in its own order; priority, 2-minute starts and clocks are untouched.
 * Criteria and alerts are joined and the clock-in is the earliest.
 */
export function combineWindows(windows: readonly TimeWindow[], items: readonly PlanItem[], aId: string, bId: string): { windows: TimeWindow[]; items: PlanItem[]; kept: TimeWindow; moved: number } {
  const a0 = windows.find((w) => w.id === aId), b0 = windows.find((w) => w.id === bId);
  if (!a0 || !b0) throw new Error("Window not found");
  const [a, b] = [a0, b0].sort((x, y) => x.start.localeCompare(y.start) || x.createdAt.localeCompare(y.createdAt) || x.id.localeCompare(y.id)) as [TimeWindow, TimeWindow];
  const ma = windowOrder(membersOf(a, items)), mb = windowOrder(membersOf(b, items));
  const order = [...ma, ...mb].map((i) => i.id);
  const ins = [a.clockIn, b.clockIn].filter((x): x is string => !!x).sort();
  const kept: TimeWindow = {
    ...a, start: sooner(a.start, b.start), end: later(a.end, b.end),
    itemIds: [...new Set([...a.itemIds, ...b.itemIds])],
    criteria: [...a.criteria, ...b.criteria.filter((c) => !a.criteria.some((x) => x.id === c.id))],
    alerts: [...new Set([...a.alerts, ...b.alerts])].sort((x, y) => y - x),
    ...(ins.length ? { clockIn: ins[0] } : {}),
    keepApart: [...new Set([...(a.keepApart ?? []), ...(b.keepApart ?? [])])].filter((x) => x !== a.id && x !== b.id),
  };
  if (!kept.keepApart!.length) delete kept.keepApart;
  if (a.clockOut || b.clockOut) delete kept.clockOut;   // the longer window is not finished yet
  const nextItems = items.map((i) => {
    const k = order.indexOf(i.id);
    if (k < 0) return i.windowId === b.id ? { ...i, windowId: a.id } : i;
    return { ...i, windowId: a.id, rank: k, ...(i.due && i.due !== kept.date && i.windowId === b.id ? { due: kept.date } : {}) };
  });
  const nextWindows = windows.filter((w) => w.id !== b.id).map((w) => {
    if (w.id === a.id) return kept;
    if (w.reward?.forId === b.id) return { ...w, reward: { ...w.reward, forId: a.id } };
    if (w.keepApart?.includes(b.id)) return { ...w, keepApart: w.keepApart.map((x) => (x === b.id ? a.id : x)) };
    return w;
  });
  return { windows: refreshLabels(nextWindows, nextItems), items: nextItems, kept: refreshLabels(nextWindows, nextItems).find((w) => w.id === a.id)!, moved: mb.length };
}
/** Keep two overlapping windows apart: the label stays, the Combine suggestion goes. */
export function keepApart(windows: readonly TimeWindow[], aId: string, bId: string): TimeWindow[] {
  return windows.map((w) => (w.id === aId && !w.keepApart?.includes(bId) ? { ...w, keepApart: [...(w.keepApart ?? []), bId] }
    : w.id === bId && !w.keepApart?.includes(aId) ? { ...w, keepApart: [...(w.keepApart ?? []), aId] } : w));
}

/** Minutes covered by the windows between `from` and `to`, overlapping time counted once. */
export function unionMinutes(windows: readonly Pick<TimeWindow, "start" | "end">[], from?: string, to?: string): number {
  const spans = windows.map((w) => [from ? later(w.start, from) : w.start, to ? sooner(w.end, to) : w.end] as const)
    .filter(([s, e]) => s < e).sort((x, y) => x[0].localeCompare(y[0]));
  let total = 0, cs = "", ce = "";
  for (const [s, e] of spans) {
    if (!ce || s > ce) { if (ce) total += minutesBetween(cs, ce); cs = s; ce = e; } else if (e > ce) ce = e;
  }
  if (ce) total += minutesBetween(cs, ce);
  return total;
}

// ---------------------------------------------------------------- time as currency (slice 52)
const doneStamp = (i: PlanItem) => i.doneAt ?? i.clock?.out;
const doneOn = (i: PlanItem, date: string) => statusOf(i) === "done" && (doneStamp(i) ?? "").slice(0, 10) === date;
/** The day's timed work windows (no rest, spans or rewards). */
export const workWindows = (windows: readonly TimeWindow[], date: string) => windows.filter((w) => w.date === date && timed(w) && !isRest(w));
const offerTaken = (o?: WindowOffer) => !!o && o.status !== "declined";

/** A day was on time: something was done and nothing was carried over that day. */
export function onTimeDay(items: readonly PlanItem[], date: string): boolean {
  return items.some((i) => doneOn(i, date)) && !items.some((i) => i.log?.some((l) => l.outcome === "carried" && l.at.slice(0, 10) === date));
}
/** On-time days in a row before `date` (at most 14). */
export function streakBefore(items: readonly PlanItem[], date: string): number {
  let n = 0;
  for (let d = addDays(date, -1); n < 14 && onTimeDay(items, d); d = addDays(d, -1)) n++;
  return n;
}

/**
 * How far ahead of time a done plan finished (slice 56): `early` — minutes before its planned finish;
 * `faster` — minutes under its planned length; `minutes` — the larger, at most its length.
 * Slice 110 (owner bug 2026-12-25): `faster` runs from the first clock-in to the finish, so breaks between sessions
 * count (planned 08:00–10:20, clocked 1 h 53 min over two sessions, done 10:35 is not "27 min faster"). A plan
 * neither early nor faster reports `late`: minutes after its planned finish. It banks nothing.
 */
export function aheadBy(i: PlanItem, w: Pick<TimeWindow, "date" | "end" | "level">): { early: number; faster: number; late: number; minutes: number; kind: "early" | "faster" | null } {
  const at = doneStamp(i);
  if (statusOf(i) !== "done" || !at) return { early: 0, faster: 0, late: 0, minutes: 0, kind: null };
  const due = dueStamp(i, w);
  const early = Math.max(0, minutesBetween(at, due));
  // From the first session's start (slice 63: every session counts) to the finish, gaps included.
  const first = i.clock?.in ? [...(i.sessions ?? []), i.clock].map((x) => x.in).sort()[0]! : null;
  const span = first ? minutesBetween(first, at) : null;
  const faster = span !== null && span >= 0 ? Math.max(0, plannedMinutes(i) - span) : 0;
  const minutes = Math.min(plannedMinutes(i), Math.max(early, faster));
  const late = minutes > 0 ? 0 : Math.max(0, minutesBetween(due, at));
  return { early, faster, late, minutes, kind: minutes <= 0 ? null : early >= faster ? "early" : "faster" };
}
/** Minutes banked on a day: plans done ahead of time (before their planned finish, or in less time than planned), up to their length (windows with an offer are paid by the offer). */
export function bankedOn(windows: readonly TimeWindow[], items: readonly PlanItem[], date: string): number {
  const byId = new Map(windows.map((w) => [w.id, w]));
  return items.reduce((n, i) => {
    const w = i.windowId ? byId.get(i.windowId) : undefined;
    if (!w || !doneStamp(i) || !doneOn(i, date) || !timed(w) || isRest(w) || offerTaken(w.offer)) return n;
    return n + aheadBy(i, w).minutes;
  }, 0);
}
/** Minutes of extras on a day: plans added after the day's first window started and done that day. */
export function extrasOn(windows: readonly TimeWindow[], items: readonly PlanItem[], date: string): number {
  const first = workWindows(windows, date).map((w) => w.start).sort()[0];
  if (!first) return 0;
  return items.filter((i) => doneOn(i, date) && i.kind !== "north" && !i.dropped && localStamp(new Date(i.createdAt)) > first)
    .reduce((n, i) => n + plannedMinutes(i), 0);
}
/**
 * Slice 106: how a rest went. Unset means taken as planned (so every rest saved before this reads as before).
 * Shorter gives the unused minutes back to the bank, longer takes the extra minutes from it, skipped gives all back.
 */
export type RestOutcome = "done" | "short" | "over" | "skipped";
export const restLength = (w: Pick<TimeWindow, "start" | "end">) => minutesBetween(w.start, w.end);
/** Minutes of the rest really taken. */
export function restTaken(w: Pick<TimeWindow, "start" | "end" | "restDone">): number {
  const o = w.restDone;
  if (!o || o.status === "done") return restLength(w);
  return o.status === "skipped" ? 0 : Math.max(0, o.minutes);
}
/** What the rest takes from the time bank (negative: it gives minutes back). A locked reward takes nothing yet. */
export function restCharge(w: Pick<TimeWindow, "start" | "end" | "restDone" | "reward">): number {
  if (!w.reward) return 0;
  if (w.reward.fromBank) return w.restDone ? restTaken(w) : w.reward.fromBank;
  if (w.reward.status !== "earned" || !w.restDone) return 0;
  return restTaken(w) - restLength(w);
}
/** Can this rest take a status (a time-bank rest or an earned reward)? */
export const canRateRest = (w: Pick<TimeWindow, "reward">) => !!w.reward && (!!w.reward.fromBank || w.reward.status === "earned");
/** Set how a rest went. Minutes are needed for shorter (less than planned) and longer (more than planned, at most 12 h). */
export function setRestStatus(windows: readonly TimeWindow[], id: string, status: RestOutcome | null, minutes: number | undefined, at: string): TimeWindow[] {
  const w = windows.find((x) => x.id === id);
  if (!w || !canRateRest(w)) throw new Error("Only a rest from your time bank or an earned reward takes a status");
  if (status === null) return windows.map((x) => { if (x.id !== id) return x; const { restDone: _r, ...rest } = x; return rest as TimeWindow; });
  const len = restLength(w), m = Math.floor(minutes ?? NaN);
  if (status === "short" && !(m >= 1 && m < len)) throw new Error(`Shorter means 1 to ${len - 1} min`);
  if (status === "over" && !(m > len && m <= 720)) throw new Error(`Longer means more than ${len} min (at most 12 h)`);
  const taken = status === "done" ? len : status === "skipped" ? 0 : m;
  return windows.map((x) => (x.id === id ? { ...x, restDone: { status, minutes: taken, at: at.slice(0, 16) } } : x));
}
/** The day's rests: planned and taken minutes (time-bank rests and earned rewards). */
export function dayRests(windows: readonly TimeWindow[], date: string): { planned: number; taken: number; over: number; back: number; count: number } {
  let planned = 0, taken = 0, over = 0, back = 0, count = 0;
  for (const w of windows) {
    if (w.date !== date || !canRateRest(w)) continue;
    const len = restLength(w), t = restTaken(w);
    planned += len; taken += t; count++;
    if (t > len) over += t - len; else back += len - t;
  }
  return { planned, taken, over, back, count };
}

/** What one day adds to (or takes from) the time bank: banked + extras + rewards kept, less time used from the bank. */
export function dayBank(windows: readonly TimeWindow[], items: readonly PlanItem[], date: string): { banked: number; extras: number; kept: number; spent: number; rewards: number; net: number } {
  const banked = bankedOn(windows, items, date), extras = extrasOn(windows, items, date);
  const day = windows.filter((w) => w.date === date);
  const rewards = day.reduce((n, w) => n + (w.offer?.status === "earned" ? w.offer.earned ?? 0 : 0), 0);
  const kept = day.reduce((n, w) => n + (w.offer?.status === "earned" && w.offer.mode === "bank" ? w.offer.earned ?? 0 : 0), 0);
  // Slice 106: a rest's status changes what it takes (shorter or skipped gives minutes back, longer takes more).
  const spent = day.reduce((n, w) => n + restCharge(w), 0);
  return { banked, extras, kept, spent, rewards, net: banked + extras + kept - spent };
}
/** Minutes carried into `date` from the days before (two weeks back, never below 0 or above the cap). */
export function carryInto(windows: readonly TimeWindow[], items: readonly PlanItem[], date: string): number {
  let c = 0;
  for (let k = 14; k >= 1; k--) c = Math.min(CARRY_CAP, Math.max(0, c + dayBank(windows, items, addDays(date, -k)).net));
  return c;
}

export interface Ledger {
  /** Plan minutes due today, and done. */
  scheduled: number; done: number; left: number;
  /** Plan minutes due before now, done of those, and the gap. */
  dueByNow: number; doneByNow: number; behind: number;
  /** The window running now: time left, work left and slack. */
  window?: { id: string; title: string; end: string; timeLeft: number; workLeft: number; slack: number };
  /** Window time still ahead today (overlaps once) and day slack. */
  dayAhead: number; daySlack: number;
  banked: number; extras: number; kept: number; spent: number; rewards: number; carry: number; bank: number;
  streak: number; highFirst: boolean; rate: number;
  /** Slice 106: rest minutes taken past what the bank held: counted as lost time. */
  overdrawn: number;
  /** An offer the window running now can make. */
  offer?: { windowId: string; target: string; freed: number; minutes: number; rate: number };
}

/** The day in minutes at `now` (a past day: pass its end). */
export function ledger(windows: readonly TimeWindow[], items: readonly PlanItem[], date: string, now: string): Ledger {
  const n = now.slice(0, 16);
  const ws = workWindows(windows, date);
  const ids = new Set(ws.map((w) => w.id));
  const byId = new Map(ws.map((w) => [w.id, w]));
  const m = earned(items, date, date);
  let dueByNow = 0, doneByNow = 0;
  for (const i of items) {
    const w = i.windowId && ids.has(i.windowId) ? byId.get(i.windowId) : undefined;
    if (!w || i.dropped || dueStamp(i, w) > n) continue;
    dueByNow += plannedMinutes(i);
    const at = doneStamp(i);
    if (statusOf(i) === "done" && (!at || at <= n)) doneByNow += plannedMinutes(i);
  }
  const live = ws.filter((w) => !w.closed && w.start <= n && n < w.end).sort((a, b) => a.start.localeCompare(b.start))[0];
  let window: Ledger["window"];
  if (live) {
    const workLeft = membersOf(live, items).filter((i) => statusOf(i) !== "done").reduce((s, i) => s + plannedMinutes(i), 0);
    const timeLeft = minutesBetween(n, live.end);
    window = { id: live.id, title: live.title, end: live.end, timeLeft, workLeft, slack: timeLeft - workLeft };
  }
  const left = m.plannedMin - m.earnedMin;
  const dayAhead = unionMinutes(ws.filter((w) => !w.closed), n);
  const b = dayBank(windows, items, date);
  const carry = carryInto(windows, items, date);
  const streak = streakBefore(items, date);
  const highs = items.filter((i) => i.priority === "high" && !i.dropped && i.windowId && ids.has(i.windowId) && dueStamp(i, byId.get(i.windowId)!) <= n);
  const highFirst = highs.length > 0 && highs.every((i) => statusOf(i) === "done");
  const rate = Math.min(RATE_MAX, 1 + (streak >= STREAK_DAYS ? RATE_STEP : 0) + (highFirst ? RATE_STEP : 0));
  let offer: Ledger["offer"];
  if (window && live && !live.offer && window.workLeft > 0 && window.slack >= OFFER_MIN_SLACK) {
    const target = addMin(n, window.workLeft), freed = minutesBetween(target, live.end);
    offer = { windowId: live.id, target, freed, minutes: Math.min(REWARD_CAP, Math.floor(freed * rate)), rate };
  }
  return {
    scheduled: m.plannedMin, done: m.earnedMin, left, dueByNow, doneByNow, behind: Math.max(0, dueByNow - doneByNow),
    window, dayAhead, daySlack: dayAhead - left,
    ...b, carry, bank: Math.max(0, carry + b.net), overdrawn: Math.max(0, -(carry + b.net)), streak, highFirst, rate, offer,
  };
}

export interface RewardChoice { activity: string; mode: "asap" | "at" | "bank"; at?: string }
/** A reward window: rest time with no plans and no score. */
function rewardWindow(date: string, start: string, minutes: number, activity: string, id: string, createdAt: string, reward: TimeWindow["reward"]): TimeWindow {
  return { id, date, start, end: addMin(start, minutes), title: activity, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner",
    rest: true, labelAuto: false, reward, createdAt };
}
/** Say yes to a window's offer: it is recorded, and the reward goes on the calendar (locked) unless it is kept in the bank. */
export function acceptOffer(windows: readonly TimeWindow[], items: readonly PlanItem[], windowId: string, now: string, choice: RewardChoice, id: string, createdAt: string):
  { windows: TimeWindow[]; reward?: TimeWindow; offer: WindowOffer } {
  const w = windows.find((x) => x.id === windowId);
  if (!w) throw new Error("Window not found");
  const l = ledger(windows, items, w.date, now);
  if (!l.offer || l.offer.windowId !== windowId) throw new Error("No offer for this window now");
  const activity = choice.activity.trim().slice(0, 80) || "Free time";
  const reward = choice.mode === "bank" ? undefined
    : rewardWindow(w.date, choice.mode === "at" && choice.at ? `${w.date}T${choice.at}` : l.offer.target, l.offer.minutes, activity, id, createdAt, { forId: w.id, status: "locked" });
  const offer: WindowOffer = { at: now.slice(0, 16), target: l.offer.target, rate: l.offer.rate, minutes: l.offer.minutes, status: "accepted", activity, mode: choice.mode,
    ...(reward ? { rewardId: reward.id } : {}), planIds: membersOf(w, items).map((i) => i.id) };
  return { windows: [...windows.map((x) => (x.id === windowId ? { ...x, offer } : x)), ...(reward ? [reward] : [])], reward, offer };
}
/** Say no to a window's offer: it is not offered again in that window. */
export function declineOffer(windows: readonly TimeWindow[], windowId: string, now: string): TimeWindow[] {
  return windows.map((w) => (w.id === windowId ? { ...w, offer: { at: now.slice(0, 16), target: "", rate: 1, minutes: 0, status: "declined" } } : w));
}
/** Use minutes from the time bank now or later today: a reward window, already earned. */
export function spendBank(windows: readonly TimeWindow[], items: readonly PlanItem[], date: string, now: string, minutes: number, activity: string, start: string, id: string, createdAt: string): { windows: TimeWindow[]; reward: TimeWindow } {
  const have = ledger(windows, items, date, now).bank;
  const m = Math.max(1, Math.min(Math.floor(minutes), have));
  if (have < 1) throw new Error("Nothing in the time bank");
  const reward = rewardWindow(date, start, m, activity.trim().slice(0, 80) || "Free time", id, createdAt, { status: "earned", fromBank: m });
  return { windows: [...windows, reward], reward };
}

/**
 * Slice 102: manage a rest that came from the time bank or a reward. It stays on its day and ends by midnight.
 * A time-bank rest can be made longer only up to what the bank holds besides it; a reward keeps the length it earned.
 */
export interface RestChange { title?: string; start?: string; minutes?: number }
export function changeRest(windows: readonly TimeWindow[], items: readonly PlanItem[], id: string, now: string, change: RestChange): { windows: TimeWindow[]; window: TimeWindow; capped: boolean } {
  const w = windows.find((x) => x.id === id);
  if (!w?.reward) throw new Error("Not a rest from your time bank or a reward");
  const start = (change.start ?? w.start).slice(0, 16);
  if (start.slice(0, 10) !== w.date) throw new Error("A rest stays on its own day");
  const len = minutesBetween(w.start, w.end);
  const toMidnight = minutesBetween(start, `${addDays(w.date, 1)}T00:00`);
  let minutes = len, capped = false;
  if (w.reward.fromBank && change.minutes !== undefined) {
    // Shorter is always fine; longer only up to what the bank holds without this rest.
    const have = Math.max(len, ledger(windows.filter((x) => x.id !== id), items, w.date, now).bank);
    const want = Math.max(1, Math.floor(change.minutes));
    minutes = Math.min(want, have);
    capped = want > have;
  }
  if (minutes > toMidnight) throw new Error("Not enough of the day left for it");
  const title = (change.title ?? w.title).trim().slice(0, 80) || w.title;
  const next: TimeWindow = { ...w, title, start, end: addMin(start, minutes), reward: w.reward.fromBank ? { ...w.reward, fromBank: minutes } : w.reward };
  // Slice 106: a status set before the change is kept if it still fits the new length, else it reads again by the minutes taken.
  if (next.restDone && (next.restDone.status === "short" || next.restDone.status === "over")) {
    const t = next.restDone.minutes;
    next.restDone = { ...next.restDone, status: t === minutes ? "done" : t < minutes ? "short" : "over" };
  } else if (next.restDone?.status === "done") next.restDone = { ...next.restDone, minutes };
  return { windows: windows.map((x) => (x.id === id ? next : x)), window: next, capped };
}
/** Move a rest later (or earlier) by some minutes, keeping its length. */
export function postponeRest(windows: readonly TimeWindow[], items: readonly PlanItem[], id: string, now: string, by: number): { windows: TimeWindow[]; window: TimeWindow; capped: boolean } {
  const w = windows.find((x) => x.id === id);
  if (!w) throw new Error("Rest not found");
  return changeRest(windows, items, id, now, { start: addMin(w.start, by) });
}
/** Two rests on the same day trade start times; each keeps its own length. */
export function swapRests(windows: readonly TimeWindow[], a: string, b: string): TimeWindow[] {
  const x = windows.find((w) => w.id === a), y = windows.find((w) => w.id === b);
  if (!x?.reward || !y?.reward || x.id === y.id) throw new Error("Pick two rests to swap");
  if (x.date !== y.date) throw new Error("Rests swap on the same day only");
  const lx = minutesBetween(x.start, x.end), ly = minutesBetween(y.start, y.end);
  const nx = { ...x, start: y.start, end: addMin(y.start, lx) }, ny = { ...y, start: x.start, end: addMin(x.start, ly) };
  return windows.map((w) => (w.id === a ? nx : w.id === b ? ny : w));
}
/**
 * Drop a rest. Time-bank minutes go back into the bank (nothing charges them any more). A reward's minutes go into
 * the bank instead: its window's offer is kept in the bank from now on.
 */
export function dropRest(windows: readonly TimeWindow[], id: string): { windows: TimeWindow[]; back: number } {
  const w = windows.find((x) => x.id === id);
  if (!w?.reward) throw new Error("Not a rest from your time bank or a reward");
  const back = w.reward.fromBank ?? minutesBetween(w.start, w.end);
  const rest = windows.filter((x) => x.id !== id).map((x) => {
    if (x.offer?.rewardId !== id) return x;
    const { rewardId: _r, ...o } = x.offer;
    return { ...x, offer: { ...o, mode: "bank" as const } };
  });
  return { windows: rest, back };
}

export interface SettleEvent { kind: "earned" | "missed" | "moved"; window: TimeWindow; minutes: number; reward?: TimeWindow }
/**
 * Pay out offers. Every plan done: the minutes freed before the window's end × the rate (capped) are earned
 * and the reward unlocks (moved to start when you finished, for "as soon as I finish"). The window ends
 * first: nothing is earned, nothing is taken, and the locked reward goes. Plans added meanwhile move the target.
 */
export function settleOffers(windows: readonly TimeWindow[], items: readonly PlanItem[], now: string): { windows: TimeWindow[]; events: SettleEvent[] } {
  const n = now.slice(0, 16);
  let ws = [...windows];
  const events: SettleEvent[] = [];
  for (const w of windows) {
    const o = w.offer;
    if (!o || o.status !== "accepted") continue;
    const mem = membersOf(w, items);
    const rw = o.rewardId ? ws.find((x) => x.id === o.rewardId) : undefined;
    const setW = (x: TimeWindow) => { ws = ws.map((y) => (y.id === x.id ? x : y)); };
    if (mem.length && mem.every((i) => statusOf(i) === "done")) {
      const doneAt = mem.map((i) => doneStamp(i) ?? n).sort().pop()!;
      const freed = Math.max(0, minutesBetween(doneAt, w.end));
      const got = Math.min(REWARD_CAP, Math.floor(freed * o.rate));
      setW({ ...w, offer: { ...o, status: "earned", doneAt, earned: got } });
      let reward: TimeWindow | undefined;
      if (rw && got > 0) { const start = o.mode === "asap" ? doneAt : rw.start; reward = { ...rw, start, end: addMin(start, got), reward: { ...rw.reward!, status: "earned" } }; setW(reward); }
      else if (rw) ws = ws.filter((x) => x.id !== rw.id);
      events.push({ kind: "earned", window: w, minutes: got, reward });
    } else if (n >= w.end) {
      setW({ ...w, offer: { ...o, status: "missed", earned: 0 } });
      if (rw) ws = ws.filter((x) => x.id !== rw.id);
      events.push({ kind: "missed", window: w, minutes: 0 });
    } else {
      const known = new Set(o.planIds ?? []);
      const added = mem.filter((i) => !known.has(i.id) && statusOf(i) !== "done");
      if (!added.length) continue;
      const target = addMin(o.target, added.reduce((s, i) => s + plannedMinutes(i), 0));
      const minutes = Math.max(0, Math.min(REWARD_CAP, Math.floor(minutesBetween(target, w.end) * o.rate)));
      const nw: TimeWindow = { ...w, offer: { ...o, target, minutes, planIds: [...known, ...added.map((i) => i.id)] } };
      setW(nw);
      if (rw && o.mode === "asap" && minutes > 0) setW({ ...rw, start: target, end: addMin(target, minutes) });
      events.push({ kind: "moved", window: nw, minutes });
    }
  }
  return { windows: ws, events };
}

/** The day is over: it had work windows and the last one has ended (or the day is past). */
export function dayOver(windows: readonly TimeWindow[], date: string, now: string): boolean {
  const ws = workWindows(windows, date);
  return ws.length > 0 && (now.slice(0, 10) > date || ws.every((w) => w.end <= now.slice(0, 16)));
}
