/**
 * Windows v2 (owner feedback 2026-12-12, slice 39): windows the owner sets, not a day filled with
 * growth windows. The day is split into blocks (morning, afternoon …), each cut into slots of its own
 * length; a slot becomes a window only when the owner starts or fills it. Plans inside a window have a
 * planned start and finish and roll over to the next window when the finish passes unfinished.
 * The same plans live in the Notebook and Timeline, so all three views stay in step.
 * Pure: stamps are local wall-clock "YYYY-MM-DDTHH:MM".
 */
import { addDays, eachDay } from "./plaindate.ts";
import { statusOf, type PlanItem } from "./plan.ts";
import { assignToWindow, minutesBetween, stamps, type DayBlock, type Routine, type TimeWindow } from "./windows.ts";

const toMin = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const clampLen = (m: number) => Math.min(480, Math.max(15, Math.round(m || 120)));

export const WINDOW_LENGTHS = [30, 45, 60, 90, 120, 180, 240];
export const isRest = (w: Pick<TimeWindow, "rest" | "category">) => !!w.rest || w.category === "sleep";

/** The owner's blocks, or one block over the waking day with the default length. */
export function blocksOf(r: Routine): DayBlock[] {
  if (r.blocks?.length) return [...r.blocks].sort((a, b) => toMin(a.start) - toMin(b.start));
  return [{ id: "day", name: "Day", start: r.dayStart, end: r.dayEnd, windowMin: clampLen(r.windowMin), rest: false }];
}

export interface Slot { start: string; end: string; blockId: string; blockName: string; rest: boolean }
/** A stamp `m` minutes after the start of `date` (past midnight rolls into the next day). */
const at = (date: string, m: number) => `${addDays(date, Math.floor(m / 1440))}T${hhmm(((m % 1440) + 1440) % 1440)}`;
/** Every slot of a day: each active block cut into its window length (the last one shorter, none under 15 min), each rest block whole. */
export function daySlots(r: Routine, date: string): Slot[] {
  const out: Slot[] = [];
  for (const b of blocksOf(r)) {
    const s0 = toMin(b.start); let e0 = toMin(b.end); if (e0 <= s0) e0 += 1440;
    if (b.rest) { out.push({ start: at(date, s0), end: at(date, e0), blockId: b.id, blockName: b.name, rest: true }); continue; }
    const len = clampLen(b.windowMin);
    for (let s = s0; e0 - s >= 15; s += len) out.push({ start: at(date, s), end: at(date, Math.min(e0, s + len)), blockId: b.id, blockName: b.name, rest: false });
  }
  return out.sort((x, y) => x.start.localeCompare(y.start));
}

export type DayEntry = { kind: "window"; w: TimeWindow } | { kind: "slot"; slot: Slot };
/** The day in time order: the owner's windows, and the empty slots no window overlaps. */
export function layoutDay(windows: readonly TimeWindow[], slots: readonly Slot[]): DayEntry[] {
  const ws = windows.filter((w) => !w.level).sort((a, b) => a.start.localeCompare(b.start));
  const free = slots.filter((s) => !ws.some((w) => w.start < s.end && s.start < w.end));
  return [...ws.map((w) => ({ kind: "window" as const, w })), ...free.map((slot) => ({ kind: "slot" as const, slot }))]
    .sort((a, b) => (a.kind === "window" ? a.w.start : a.slot.start).localeCompare(b.kind === "window" ? b.w.start : b.slot.start));
}

/** The block a time falls in, if any. */
export function blockAt(r: Routine, stamp: string): DayBlock | undefined {
  const t = toMin(stamp.slice(11, 16));
  return blocksOf(r).find((b) => { const s = toMin(b.start); let e = toMin(b.end); if (e <= s) e += 1440; const tt = t < s ? t + 1440 : t; return tt >= s && tt < e; });
}

export interface StartOptions { minutes?: number; end?: string; rest?: boolean; title?: string; /** "HH:MM"; unset: the current minute (slice 45). */ start?: string }
/**
 * A window starting now (the current minute, or the start chosen). Its length is the one asked for, else the
 * length of the block now falls in, else the default; a rest window can run to a chosen end ("08:00").
 */
export function startWindow(r: Routine, now: string, o: StartOptions, id: string, createdAt: string): TimeWindow {
  const startM = toMin(o.start ?? now.slice(11, 16)), date = now.slice(0, 10);
  const b = blockAt(r, now);
  const len = clampLen(o.minutes ?? b?.windowMin ?? r.windowMin);
  const span = o.end ? stamps(date, hhmm(startM), o.end) : stamps(date, hhmm(startM), hhmm(startM + len));
  const title = o.title?.trim();
  return {
    id, date, ...span, title: title || (o.rest ? "Rest" : "New window"), category: o.rest ? "sleep" : "growth", must: false,
    criteria: [], itemIds: [], alerts: o.rest ? [] : [...r.alerts], source: "owner", rest: !!o.rest, labelAuto: !title, blockId: b?.id,
    createdAt,
  };
}
/** A window filling an empty slot. */
export function windowForSlot(r: Routine, slot: Slot, id: string, createdAt: string, title?: string): TimeWindow {
  const t = title?.trim();
  return {
    id, date: slot.start.slice(0, 10), start: slot.start, end: slot.end, title: t || (slot.rest ? slot.blockName : "New window"), category: slot.rest ? "sleep" : "growth",
    must: false, criteria: [], itemIds: [], alerts: slot.rest ? [] : [...r.alerts], source: "owner", rest: slot.rest, labelAuto: !t, blockId: slot.blockId, createdAt,
  };
}

/** Plans in a window now (a plan is in one window at a time; the window keeps its history in itemIds). */
export const membersOf = (w: Pick<TimeWindow, "id">, items: readonly PlanItem[]) => items.filter((i) => i.windowId === w.id && !i.dropped);

const STOP = new Set(["the", "a", "an", "and", "or", "to", "of", "for", "in", "on", "with", "my", "at", "by", "up", "do"]);
/** A label from the window's plans: the two biggest, or the most common word; "Rest" for rest. */
export function suggestLabel(w: Pick<TimeWindow, "rest" | "category" | "start">, members: readonly PlanItem[]): string {
  if (isRest(w)) return +w.start.slice(11, 13) >= 21 || +w.start.slice(11, 13) < 5 ? "Sleep" : "Rest";
  const named = members.map((i) => i.text.trim()).filter(Boolean);
  if (!named.length) { const h = +w.start.slice(11, 13); return h < 12 ? "Morning focus" : h < 17 ? "Afternoon focus" : "Evening focus"; }
  const cats = members.map((i) => i.category?.trim()).filter((c): c is string => !!c);
  const top = cats.length ? Object.entries(cats.reduce<Record<string, number>>((m, c) => ((m[c] = (m[c] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0]! : null;
  if (top && top[1] >= 2) return top[0];
  const short = (t: string) => t.split(/\s+/).filter((x) => !STOP.has(x.toLowerCase())).slice(0, 3).join(" ");
  const label = named.length === 1 ? short(named[0]!) : `${short(named[0]!)} + ${named.length - 1} more`;
  return label.length > 40 ? label.slice(0, 39) + "…" : label;
}
/**
 * A window's own name until the owner gives one (slice 44): "Window N · HH:MM", N in the order the day's
 * windows were made (first come, first served) and the time it starts; rest windows are "Rest" or "Sleep".
 */
export function autoName(w: Pick<TimeWindow, "id" | "date" | "start" | "rest" | "category">, windows: readonly TimeWindow[]): string {
  if (isRest(w)) return suggestLabel(w, []);
  const same = windows.filter((x) => x.date === w.date && !isRest(x) && !x.level && x.source !== "routine")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  const n = same.findIndex((x) => x.id === w.id) + 1 || same.length + 1;
  return `Window ${n} · ${w.start.slice(11, 16)}`;
}
/** Keep auto labels in step after any change. */
export function refreshLabels(windows: readonly TimeWindow[], _items: readonly PlanItem[]): TimeWindow[] {
  return windows.map((w) => {
    if (!w.labelAuto || w.closed || w.level) return w;
    const t = autoName(w, windows);
    return t === w.title ? w : { ...w, title: t };
  });
}

/** When a plan in a window must be finished: its planned finish, else the window's end. */
export function dueStamp(i: PlanItem, w: Pick<TimeWindow, "date" | "end" | "level">): string {
  return i.time && !w.level ? `${w.date}T${i.time}` : w.end;
}

/**
 * Roll over: once a window has ended, each unfinished plan in it moves to the window running now or
 * the next one ahead (rest windows excluded). Its planned times are cleared, the carry count goes up
 * and the move is logged. A plan never leaves a window that is still running, even past its own
 * planned finish, and with no window ahead it stays in its ended window for the close-out (slice 59).
 * Plans still clocked in never move.
 */
export function rollOver(windows: readonly TimeWindow[], items: readonly PlanItem[], now: string): { windows: TimeWindow[]; items: PlanItem[]; moved: number } {
  const n = now.slice(0, 16);
  const byId = new Map(windows.map((w) => [w.id, w]));
  const ahead = windows.filter((w) => !w.closed && !isRest(w) && !w.level && w.end > n).sort((a, b) => a.start.localeCompare(b.start));
  let moved = 0;
  const add = new Map<string, string[]>();
  const nextItems = items.map((i) => {
    const w = i.windowId ? byId.get(i.windowId) : undefined;
    // A plan you are clocked in to stays where it is until you clock out, whatever the window's end (slice 49).
    if (!w || i.dropped || statusOf(i) === "done" || w.end > n || (i.clock && !i.clock.out)) return i;
    // A plan held by a week, month or year window goes back to the day's list when that span ends.
    const to = w.level ? undefined : ahead.find((x) => x.id !== w.id && x.start >= w.start);
    // Slice 59: with no window ahead, a day window keeps its plan until you close it out.
    if (!to && !w.level) return i;
    moved++;
    const { start: _s, time: _t, ...rest } = i;
    const log = [...(i.log ?? []), { at: n, windowId: w.id, outcome: "carried" as const, to: to ? "next" as const : "later" as const }];
    if (to) { add.set(to.id, [...(add.get(to.id) ?? []), i.id]); return { ...rest, windowId: to.id, due: to.date, carried: (i.carried ?? 0) + 1, log }; }
    return { ...rest, windowId: undefined, due: n.slice(0, 10) > (i.due ?? "") ? n.slice(0, 10) : i.due, carried: (i.carried ?? 0) + 1, log };
  });
  if (!moved) return { windows: [...windows], items: [...items], moved };
  const nextWindows = windows.map((w) => (add.has(w.id) ? { ...w, itemIds: [...w.itemIds, ...add.get(w.id)!.filter((x) => !w.itemIds.includes(x))] } : w));
  return { windows: refreshLabels(nextWindows, nextItems), items: nextItems, moved };
}

/** Plans ready to drop into a window: this day's and overdue unfinished plans and undated tasks, not in a window. */
export function trayFor(items: readonly PlanItem[], windows: readonly TimeWindow[], date: string): PlanItem[] {
  const live = new Set(windows.filter((w) => !w.closed).map((w) => w.id));
  return items.filter((i) => !i.dropped && statusOf(i) !== "done" && !(i.windowId && live.has(i.windowId)) && i.kind !== "north"
      && ((i.due && i.due <= date && (i.due === date || !i.stayed)) || (!i.due && i.kind === "task")))
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || (a.time ?? "99").localeCompare(b.time ?? "99"));
}

// ---------------------------------------------------------------- time as currency
/** Minutes a plan is worth: its duration, else its planned start to finish, else 30. */
export function plannedMinutes(i: PlanItem): number {
  if (i.durationMin && i.durationMin > 0) return i.durationMin;
  if (i.start && i.time) { const d = toMin(i.time) - toMin(i.start); if (d > 0) return d; }
  return 30;
}
/**
 * A timed plan's minutes on the window's clock (from the window day's midnight), or null with no start.
 * Only a window that runs past midnight reads an early start as the next day (slice 60: a 07:00 plan in a
 * 20:00–22:00 window is that morning, not tomorrow).
 */
function planSpan(i: PlanItem, ws: number, we: number): [number, number] | null {
  if (!i.start) return null;
  let s = toMin(i.start);
  if (we > 24 * 60 && s < ws && s + 24 * 60 <= we) s += 24 * 60;    // a window that runs past midnight
  let t = i.time ? toMin(i.time) : -1;
  if (t >= 0 && we > 24 * 60) while (t <= s) t += 24 * 60;          // …and a plan that ends after midnight
  return [s, t > s ? t : s + plannedMinutes(i)];
}
const windowSpan = (w: Pick<TimeWindow, "start" | "end">): [number, number] => {
  const ws = toMin(w.start.slice(11, 16));
  return [ws, ws + minutesBetween(w.start, w.end)];
};
/**
 * Minutes a window's plans need (slice 54). Plans with a start time count their time on the clock
 * once, so plans that share time (08:30–09:30 and 09:20–12:30) are not counted twice; plans with no
 * start time add their length. `outside` lists plans still to do that end after the window, or that
 * start before it while it has not started yet (`now`): a done plan, or minutes already past, are no
 * warning (slice 56). Week, month and year windows add lengths (their plans fall on different days).
 */
export function windowLoad(w: Pick<TimeWindow, "start" | "end" | "level">, plans: readonly PlanItem[], now?: string): { minutes: number; outside: PlanItem[] } {
  if (w.level) return { minutes: plans.reduce((n, i) => n + plannedMinutes(i), 0), outside: [] };
  const [ws, we] = windowSpan(w);
  const spans: Array<[number, number]> = [], outside: PlanItem[] = [];
  let loose = 0;
  for (const i of plans) {
    const sp = planSpan(i, ws, we);
    if (!sp) { loose += plannedMinutes(i); continue; }
    const [s, e] = sp;
    spans.push([s, e]);
    // Slice 118: a plan that starts before the window and finishes inside it is a head start, not outside.
    if (statusOf(i) !== "done" && (e > we || (s < ws && e <= ws && (!now || now.slice(0, 16) < w.start)))) outside.push(i);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let timed = 0, reach = -Infinity;
  for (const [s, e] of spans) { if (e > reach) { timed += e - Math.max(s, reach); reach = e; } }
  return { minutes: timed + loose, outside };
}
/**
 * A plan put into a window keeps its planned times only if they touch the window (slice 60). Times wholly
 * outside it are left over from where the plan was before: they are cleared and the plan keeps its length.
 */
export function fitTimes(i: PlanItem, w: Pick<TimeWindow, "start" | "end" | "level">): PlanItem {
  if (w.level || !i.start) return i;
  const [ws, we] = windowSpan(w), sp = planSpan(i, ws, we);
  if (!sp || (sp[1] > ws && sp[0] < we)) return i;
  return dropTimes(i);
}
/** Clear a plan's planned start and finish, keeping its length. */
export function dropTimes(i: PlanItem): PlanItem {
  if (!i.start && !i.time) return i;
  const len = plannedMinutes(i);
  const { start: _s, time: _t, ...rest } = i;
  return { ...rest, ...(i.durationMin || len !== 30 ? { durationMin: len } : {}) };
}
export interface Earned { plannedMin: number; earnedMin: number; ratio: number | null; done: number; total: number }
/** Time planned and time earned (minutes of plans done) for plans due in [from, to]. */
export function earned(items: readonly PlanItem[], from: string, to: string): Earned {
  const mine = items.filter((i) => i.due && i.due >= from && i.due <= to && !i.dropped && i.kind !== "north");
  const plannedMin = mine.reduce((s, i) => s + plannedMinutes(i), 0);
  const doneOnes = mine.filter((i) => statusOf(i) === "done");
  const earnedMin = doneOnes.reduce((s, i) => s + plannedMinutes(i), 0);
  return { plannedMin, earnedMin, ratio: plannedMin ? earnedMin / plannedMin : null, done: doneOnes.length, total: mine.length };
}

export type MoneyScale = "1D" | "1W" | "1M" | "1Y" | "5Y";
export const MONEY_SCALES: MoneyScale[] = ["1D", "1W", "1M", "1Y", "5Y"];
export interface MoneyPoint { key: string; label: string; from: string; to: string; plannedMin: number; earnedMin: number; ratio: number | null }
export interface MoneySeries { scale: MoneyScale; points: MoneyPoint[]; now: Earned; before: Earned; change: number | null }

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthStart = (d: string, back: number) => { let y = +d.slice(0, 4), m = +d.slice(5, 7) - back; while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, "0")}-01`; };
const monthEnd = (first: string) => addDays(monthStart(addDays(first, 32), 0), -1);

/**
 * Time as currency: earned ÷ planned over a period, as a series to draw like a price chart, with the
 * period before it for the change. 1D: by hour of today (cumulative, by planned finish); 1W and 1M: by
 * day; 1Y: by week; 5Y: by month.
 */
export function moneySeries(items: readonly PlanItem[], scale: MoneyScale, today: string): MoneySeries {
  const pt = (key: string, label: string, from: string, to: string): MoneyPoint => { const e = earned(items, from, to); return { key, label, from, to, plannedMin: e.plannedMin, earnedMin: e.earnedMin, ratio: e.ratio }; };
  let points: MoneyPoint[] = [], from = today, prevFrom = today, prevTo = today;
  if (scale === "1D") {
    const mine = items.filter((i) => i.due === today && !i.dropped && i.kind !== "north");
    let p = 0, e = 0;
    for (let h = 6; h <= 23; h++) {
      for (const i of mine.filter((x) => +(x.time ?? "23:59").slice(0, 2) === h || (h === 6 && +(x.time ?? "23").slice(0, 2) < 6))) { p += plannedMinutes(i); if (statusOf(i) === "done") e += plannedMinutes(i); }
      points.push({ key: `${today}T${String(h).padStart(2, "0")}`, label: `${String(h).padStart(2, "0")}:00`, from: today, to: today, plannedMin: p, earnedMin: e, ratio: p ? e / p : null });
    }
    prevFrom = prevTo = addDays(today, -1);
  } else if (scale === "1W" || scale === "1M") {
    const n = scale === "1W" ? 7 : 30;
    from = addDays(today, -(n - 1));
    points = eachDay(from, today).map((d) => pt(d, `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}`, d, d));
    prevTo = addDays(from, -1); prevFrom = addDays(prevTo, -(n - 1));
  } else if (scale === "1Y") {
    from = addDays(today, -363);
    for (let k = 0; k < 52; k++) { const a = addDays(from, k * 7), b = addDays(a, 6); points.push(pt(a, `${MON[+a.slice(5, 7) - 1]} ${+a.slice(8)}`, a, b)); }
    prevTo = addDays(from, -1); prevFrom = addDays(prevTo, -363);
  } else {
    for (let k = 59; k >= 0; k--) { const a = monthStart(today, k), b = k === 0 ? today : monthEnd(a); points.push(pt(a.slice(0, 7), `${MON[+a.slice(5, 7) - 1]} ${a.slice(2, 4)}`, a, b)); }
    from = points[0]!.from; prevTo = addDays(from, -1); prevFrom = monthStart(prevTo, 59);
  }
  const now = earned(items, from, today), before = earned(items, prevFrom, prevTo);
  return { scale, points, now, before, change: now.ratio !== null && before.ratio !== null ? now.ratio - before.ratio : null };
}

// ---------------------------------------------------------------- auto-placement (slice 40)
/** Today's open plans that are in no live window (what auto-placement would pick up). */
export function unplaced(items: readonly PlanItem[], windows: readonly TimeWindow[], today: string): PlanItem[] {
  const live = new Set(windows.filter((w) => !w.closed).map((w) => w.id));
  return items.filter((i) => i.due === today && !i.dropped && statusOf(i) !== "done" && i.kind !== "north" && !(i.windowId && live.has(i.windowId)));
}

export interface AutoTarget { at: string; end: string; minutes: number; window?: TimeWindow; slot?: Slot }
/**
 * Where today's unplaced plans go next: the next active window to start (or the one running now), else the
 * next free active slot of the day (one that started under 15 minutes ago still counts). `at` is when that
 * happens; null when nothing is left today.
 */
export function autoTarget(r: Routine, windows: readonly TimeWindow[], now: string): AutoTarget | null {
  const n = now.slice(0, 16), date = n.slice(0, 10);
  const day = windows.filter((w) => !w.closed && !w.level && w.date === date);
  // A running window takes them only in its first 15 minutes, so a plan that just rolled out of it is not put back.
  const running = day.find((w) => !isRest(w) && w.start <= n && n < w.end && minutesBetween(w.start, n) < 15);
  if (running) return { at: n, end: running.end, minutes: minutesBetween(n, running.end), window: running };
  const nextWin = day.filter((w) => !isRest(w) && w.start > n).sort((a, b) => a.start.localeCompare(b.start))[0];
  const slots = daySlots(r, date).filter((s) => !s.rest && s.start.slice(0, 10) === date);
  // A free slot counts from its start until 15 minutes in (the app may open a little late); after that, the next one.
  const free = slots.filter((s) => s.end > n && minutesBetween(s.start, n) < 15 && !day.some((w) => w.start < s.end && s.start < w.end)).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (nextWin && (!free || nextWin.start <= free.start)) return { at: nextWin.start, end: nextWin.end, minutes: minutesBetween(nextWin.start, nextWin.end), window: nextWin };
  if (free) return { at: free.start, end: free.end, minutes: minutesBetween(free.start, free.end), slot: free };
  return null;
}

/**
 * Put today's unplaced plans into a window. Runs by itself once the target's time comes (so plans stay free to
 * drag until then); `now: true` places them at once (the Assign button), starting a window now if nothing is ahead.
 */
export function autoPlace(r: Routine, windows: readonly TimeWindow[], items: readonly PlanItem[], now: string, newId: string, createdAt: string, opts: { now?: boolean } = {}):
  { windows: TimeWindow[]; items: PlanItem[]; placed: number; window?: TimeWindow } {
  const n = now.slice(0, 16);
  const t = autoTarget(r, windows, n);
  // A plan with its own start time waits for the window that covers it (slice 42), unless placed now by hand.
  const pending = unplaced(items, windows, n.slice(0, 10)).filter((p) => opts.now || !p.start || !t || `${n.slice(0, 10)}T${p.start}` < t.end);
  const none = { windows: [...windows], items: [...items], placed: 0 };
  if (!pending.length || (!opts.now && r.autoPlace === false)) return none;
  if (!opts.now && (!t || t.at > n)) return none;
  let ws = [...windows];
  let target = t?.window;
  if (!target) {
    target = t?.slot ? windowForSlot(r, t.slot, newId, createdAt) : startWindow(r, n, {}, newId, createdAt);
    ws = [...ws, target];
  }
  let its = [...items];
  for (const p of pending) { const a = assignToWindow(ws, its, p.id, target.id); ws = a.windows; its = a.items; }
  return { windows: refreshLabels(ws, its), items: its, placed: pending.length, window: target };
}

/**
 * Give a plan a window (slice 43): the window running now (with 15 minutes or more left), else the earliest of
 * the next window and the next free slot today (a slot becomes a window), else the next window on a later day,
 * else tomorrow's first free slot, else a window starting now. Never a rest or must-have window. The carry
 * count is reset, so the plan leaves "Needs a decision" until it rolls over three more times.
 */
export function giveWindow(r: Routine, windows: readonly TimeWindow[], items: readonly PlanItem[], itemId: string, now: string, newId: string, createdAt: string):
  { windows: TimeWindow[]; items: PlanItem[]; window: TimeWindow; created: boolean } {
  const n = now.slice(0, 16), date = n.slice(0, 10);
  const usable = windows.filter((w) => !w.closed && !isRest(w) && !w.must && w.category !== "sleep" && !w.level);
  const freeSlot = (d: string, after: string) => daySlots(r, d).filter((s) => !s.rest && s.start >= after && !windows.some((w) => !w.closed && !w.level && w.start < s.end && s.start < w.end))
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  let target = usable.find((w) => w.start <= n && n < w.end && minutesBetween(n, w.end) >= 15);
  let created = false;
  if (!target) {
    const next = usable.filter((w) => w.start > n).sort((a, b) => a.start.localeCompare(b.start))[0];
    const slot = freeSlot(date, n);
    if (slot && (!next || slot.start < next.start)) { target = windowForSlot(r, slot, newId, createdAt); created = true; }
    else if (next) target = next;
    else {
      const t = freeSlot(addDays(date, 1), `${addDays(date, 1)}T00:00`);
      target = t ? windowForSlot(r, t, newId, createdAt) : startWindow(r, n, {}, newId, createdAt);
      created = true;
    }
  }
  const a0 = assignToWindow(created ? [...windows, target] : windows, items, itemId, target.id);
  // A deliberate decision: the carry count starts again (the log keeps the history), so it leaves "Needs a decision".
  const a = { ...a0, items: a0.items.map((i) => (i.id === itemId ? { ...i, carried: 0, log: [...(i.log ?? []), { at: n, windowId: target!.id, outcome: "moved" as const, to: "window" }] } : i)) };
  return { windows: refreshLabels(a.windows, a.items), items: a.items, window: a.windows.find((w) => w.id === target!.id)!, created };
}
