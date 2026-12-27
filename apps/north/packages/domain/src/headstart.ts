/**
 * Slice 118 (owner 2026-12-27, PBI 34): a head start is real work (▶ sessions) on a window's plans before the
 * window starts, in free time: minutes inside any other window stay that window's. Planned times alone never
 * count as worked; a plan only *planned* to start early is a planned head start. Same day only; week, month,
 * year and rest windows have none. Nothing is stored: it is worked out from the sessions.
 */
import { isRest, membersOf } from "./daywindows.ts";
import { planSessions } from "./focus.ts";
import { statusOf, type PlanItem } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";

export interface HeadStart {
  /** Minutes before the window's start, outside every other window. */
  minutes: number;
  /** First counted minute, "YYYY-MM-DDTHH:MM". */
  from: string;
  /** Where it ends: the window's start, or the last counted minute. */
  to: string;
  /** True when it is worked time; false when it is only planned. */
  worked: boolean;
  plans: PlanItem[];
}

const toMin = (s: string) => Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16));
const at = (day: string, m: number) => `${day}T${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Union of [from, to) minute ranges, with every other window's minutes taken out. */
function free(segs: Array<[number, number]>, busy: Array<[number, number]>): Array<[number, number]> {
  const cut = segs.flatMap(([a, b]) => busy.reduce<Array<[number, number]>>((acc, [x, y]) => acc.flatMap(([p, q]) =>
    y <= p || x >= q ? [[p, q]] : [...(x > p ? [[p, x] as [number, number]] : []), ...(y < q ? [[y, q] as [number, number]] : [])]), [[a, b]]));
  const sorted = cut.filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of sorted) { const last = out.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); }
  return out;
}

/** A plan in `w` planned to start before the window and finish inside it. */
export function startsEarly(i: Pick<PlanItem, "start" | "time" | "durationMin">, w: Pick<TimeWindow, "start" | "end">): boolean {
  if (!i.start || w.start.slice(0, 10) !== w.end.slice(0, 10)) return false;
  const ws = toMin(w.start), we = toMin(w.end), s = Number(i.start.slice(0, 2)) * 60 + Number(i.start.slice(3, 5));
  const e = i.time ? Number(i.time.slice(0, 2)) * 60 + Number(i.time.slice(3, 5)) : s + (i.durationMin ?? 0);
  return s < ws && e > ws && e <= we;
}

export function headStart(w: TimeWindow, items: readonly PlanItem[], windows: readonly Pick<TimeWindow, "id" | "level" | "start" | "end">[], now: string): HeadStart | null {
  if (w.level || isRest(w) || w.start.slice(0, 10) !== w.end.slice(0, 10)) return null;
  const day = w.date, ws = toMin(w.start), n = now.slice(0, 16);
  const mem = w.closed ? items.filter((i) => w.itemIds.includes(i.id) && !i.dropped) : membersOf(w, items);
  // Free time only: minutes inside any other window of that day stay that window's (the rule agreed 2026-12-27).
  const busy = windows.filter((o) => o.id !== w.id && !o.level && o.start.slice(0, 10) === day)
    .map((o): [number, number] => [toMin(o.start), o.end.slice(0, 10) === day ? toMin(o.end) : 24 * 60]);
  const segs: Array<[number, number]> = [], who = new Set<string>();
  for (const i of mem) for (const s of planSessions(i)) {
    if (s.in.slice(0, 10) !== day || s.in >= w.start) continue;
    const end = s.out ?? n, b = end.slice(0, 10) === day ? Math.min(toMin(end), ws) : ws;
    if (b > toMin(s.in)) { segs.push([toMin(s.in), b]); who.add(i.id); }
  }
  let got = free(segs, busy), worked = true;
  if (!got.length) {
    worked = false;
    for (const i of mem) if (statusOf(i) !== "done" && startsEarly(i, w)) { segs.push([Number(i.start!.slice(0, 2)) * 60 + Number(i.start!.slice(3, 5)), ws]); who.add(i.id); }
    got = free(segs, busy);
  }
  const minutes = got.reduce((t, [a, b]) => t + b - a, 0);
  if (!minutes) return null;
  return { minutes, from: at(day, got[0]![0]), to: at(day, got.at(-1)![1]), worked, plans: mem.filter((i) => who.has(i.id)) };
}

// ---------------------------------------------------------------- slice 119: the habit record and the nudge
export interface HeadStartRecord {
  /** Finished windows with a worked head start, and how many of them finished on time. */
  withHs: { windows: number; onTime: number };
  /** Finished windows without one. */
  without: { windows: number; onTime: number };
}
/** Every plan of the window done, the last by the window's end. */
export function finishedOnTime(w: TimeWindow, items: readonly PlanItem[]): boolean {
  const mem = w.closed ? items.filter((i) => w.itemIds.includes(i.id) && !i.dropped) : membersOf(w, items);
  if (!mem.length || mem.some((i) => statusOf(i) !== "done")) return false;
  const last = mem.map((i) => (i.doneAt ?? i.clock?.out ?? "").slice(0, 16)).sort().pop();
  return !!last && last <= w.end.slice(0, 16);
}
/**
 * Day windows from `from` to `to` (dates) that are over by `now` and had plans: how many had a worked head start,
 * and how often each kind finished on time. From the owner's own sessions only; nothing is stored.
 */
export function headStartRecord(windows: readonly TimeWindow[], items: readonly PlanItem[], from: string, to: string, now: string): HeadStartRecord {
  const rec: HeadStartRecord = { withHs: { windows: 0, onTime: 0 }, without: { windows: 0, onTime: 0 } };
  for (const w of windows) {
    if (w.level || isRest(w) || w.reward || w.date < from || w.date > to || w.start.slice(0, 10) !== w.end.slice(0, 10) || w.end.slice(0, 16) > now.slice(0, 16)) continue;
    const mem = w.closed ? items.filter((i) => w.itemIds.includes(i.id) && !i.dropped) : membersOf(w, items);
    if (!mem.length) continue;
    const k = headStart(w, items, windows, now)?.worked ? rec.withHs : rec.without;
    k.windows += 1;
    if (finishedOnTime(w, items)) k.onTime += 1;
  }
  return rec;
}
/** "3 head starts · on time 2 of 3 with one, 1 of 4 without" (empty when no window is over yet). */
export function headStartLine(r: HeadStartRecord): string {
  if (!r.withHs.windows && !r.without.windows) return "";
  const n = r.withHs.windows;
  const parts = [`${n} head start${n === 1 ? "" : "s"}`];
  if (n) parts.push(`on time ${r.withHs.onTime} of ${n} with one${r.without.windows ? `, ${r.without.onTime} of ${r.without.windows} without` : ""}`);
  else parts.push(`on time ${r.without.onTime} of ${r.without.windows}`);
  return parts.join(" · ");
}

export interface HeadStartNudge { window: TimeWindow; freeMin: number; record: HeadStartRecord }
/** Fewest past head starts before NORTH uses them as evidence (owner rule, 2026-12-27). */
export const NUDGE_MIN_HEADSTARTS = 3;
/** Fewest free minutes before a window worth a nudge. */
export const NUDGE_MIN_FREE = 15;
/**
 * The next window today that has plans still to do, when there are at least 15 free minutes before it (outside every
 * other window) and at least 3 past head starts to point to. Nothing when the head start has already begun.
 */
export function headStartNudge(windows: readonly TimeWindow[], items: readonly PlanItem[], now: string): HeadStartNudge | null {
  const n = now.slice(0, 16), day = n.slice(0, 10), nm = toMin(n);
  const next = windows.filter((w) => !w.level && !isRest(w) && !w.reward && !w.closed && w.date === day && w.start.slice(0, 10) === day && w.end.slice(0, 10) === day && w.start.slice(0, 16) > n)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!next || !membersOf(next, items).some((i) => statusOf(i) !== "done") || headStart(next, items, windows, now)?.worked) return null;
  const busy = windows.filter((o) => o.id !== next.id && !o.level && o.start.slice(0, 10) === day)
    .map((o): [number, number] => [toMin(o.start), o.end.slice(0, 10) === day ? toMin(o.end) : 24 * 60]);
  const gap = free([[nm, toMin(next.start)]], busy).filter(([, b]) => b === toMin(next.start));
  const freeMin = gap.reduce((t, [a, b]) => t + b - a, 0);
  if (freeMin < NUDGE_MIN_FREE) return null;
  const record = headStartRecord(windows, items, "0000-01-01", day, now);
  if (record.withHs.windows < NUDGE_MIN_HEADSTARTS) return null;
  return { window: next, freeMin, record };
}
