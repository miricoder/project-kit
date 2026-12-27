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
