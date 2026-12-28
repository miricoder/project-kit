/**
 * Slice 128 (PBI 40.5, owner-approved 2026-12-28): while you are in the Schengen area, NORTH asks
 * "Still there?" 1 month, 1 week and 2 days before the stay ends (its last day: the return flight
 * or the window's last day). "Leaving as planned" answers that reminder; "Staying longer" offers
 * +2 days, +1 week, +1 month or a date, checks the new last day against the 90/180 rule, and moves
 * the stay's end in its trip, window or stay record so every count is worked out again.
 * A planning aid, not legal advice.
 */
import type { AlertTarget } from "./alerts.ts";
import { addDays, daysInMonth, diffDays, parts } from "./plaindate.ts";
import type { Presence } from "./schengen.ts";
import { checkVisit, type VisitCheck } from "./schengenvisit.ts";
import { schengenStatus } from "./schengenstatus.ts";
import type { Trip } from "./travel.ts";
import type { TimeWindow } from "./windows.ts";
import { windowZone } from "./windowschengen.ts";

/** Days before the stay's last day: 1 month, 1 week, 2 days. */
export const STAY_MARKS: readonly number[] = [30, 7, 2];
export const MARK_LABEL: Record<number, string> = { 30: "1 month", 7: "1 week", 2: "2 days" };

/** The owner's answer to one reminder of one stay end. */
export interface StayReply { id: string; end: string; mark: number; answer: "leaving"; at: string }
export const replyId = (end: string, mark: number) => `${end}-${mark}`;

export interface StayAsk {
  since: string; until: string;
  /** Days from today to the last day (0 on the last day). */
  daysLeft: number;
  /** The reminder this ask is for: 30, 7 or 2. */
  mark: number;
}

/** The "Still there?" ask that is due today, or null (not in the area, not yet a month before, or answered). */
export function stayAsk(presence: readonly Presence[], today: string, replies: readonly StayReply[] = []): StayAsk | null {
  const st = schengenStatus(presence, today);
  if (!st.inside) return null;
  const { since, until } = st.inside;
  const daysLeft = diffDays(until, today);
  const due = STAY_MARKS.filter((m) => daysLeft <= m);
  if (!due.length) return null;
  const mark = Math.min(...due);
  if (replies.some((r) => r.end === until && r.mark === mark)) return null;
  return { since, until, daysLeft, mark };
}

/** The reminders for the stay you are on, for notifications: 09:00 on each mark before its last day. */
export function stayTarget(presence: readonly Presence[], today: string): AlertTarget | null {
  const st = schengenStatus(presence, today);
  if (!st.inside) return null;
  const { until } = st.inside;
  return {
    key: `stay:${until}`, kind: "stay", name: "Schengen stay", detail: `Your last day in is ${until}. Still there? Leaving as planned or staying longer?`,
    deadline: `${until}T09:00`, allDay: true, alerts: STAY_MARKS.map((d) => d * 1440), route: "#/plan",
  };
}

/** After moving the end to `end` today, the reminder already passed for the new end counts as answered, so the next one still asks. */
export function replyAfterMove(today: string, end: string, at: string): StayReply | null {
  const due = STAY_MARKS.filter((m) => diffDays(end, today) <= m);
  if (!due.length) return null;
  const mark = Math.min(...due);
  return { id: replyId(end, mark), end, mark, answer: "leaving", at };
}

/** The same day next month, or the month's last day when it is shorter. */
export function addMonth(iso: string): string {
  const [y, m, d] = parts(iso);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, daysInMonth(ny, nm))).padStart(2, "0")}`;
}

export const LONGER_CHOICES: ReadonlyArray<{ id: string; label: string; to: (until: string) => string }> = [
  { id: "2d", label: "+2 days", to: (u) => addDays(u, 2) },
  { id: "1w", label: "+1 week", to: (u) => addDays(u, 7) },
  { id: "1m", label: "+1 month", to: addMonth },
];

/**
 * Staying on from `since` to `newEnd`: allowed or not, day N of 90, and the last day you can stay.
 * Visits planned to start after the new last day do not shorten it; one that starts before it is counted.
 */
export function checkLonger(presence: readonly Presence[], since: string, newEnd: string): VisitCheck {
  return checkVisit(presence.filter((p) => p.from <= newEnd), since, newEnd);
}

export interface StayRecords { trips: Trip[]; windows: TimeWindow[]; presence: Presence[] }

/**
 * Moves the end of the stay that runs `since`..`until` to `newEnd`: a trip's stays checking out and
 * legs leaving on `until`, span windows whose last day is `until`, and stay records ending on it.
 * Only records that are part of this stay change; returns the changed lists and how many records moved.
 */
export function extendStay(r: StayRecords, since: string, until: string, newEnd: string): StayRecords & { moved: number } {
  let moved = 0;
  const inRun = (from: string, to: string) => to === until && from <= until && to >= since;
  const trips = r.trips.map((t) => {
    if (t.status === "cancelled") return t;
    const touches = t.stays.some((s) => s.zone === "schengen" && inRun(s.checkIn, s.checkOut)) || t.legs.some((l) => l.date === until && l.fromZone === "schengen");
    if (!touches) return t;
    moved++;
    return {
      ...t,
      stays: t.stays.map((s) => (s.zone === "schengen" && inRun(s.checkIn, s.checkOut) ? { ...s, checkOut: newEnd } : s)),
      legs: t.legs.map((l) => (l.date === until && l.fromZone === "schengen" ? { ...l, date: newEnd } : l)),
    };
  });
  const windows = r.windows.map((w) => {
    if (w.level !== "span" || windowZone(w) !== "schengen") return w;
    const last = w.end.slice(11, 16) === "00:00" ? addDays(w.end.slice(0, 10), -1) : w.end.slice(0, 10);
    if (!inRun(w.date, last)) return w;
    moved++;
    const end = w.end.slice(11, 16) === "00:00" ? `${addDays(newEnd, 1)}T00:00` : `${newEnd}T${w.end.slice(11, 16)}`;
    return { ...w, end };
  });
  const presence = r.presence.map((p) => {
    if (p.zone !== "schengen" || !inRun(p.from, p.to)) return p;
    moved++;
    return { ...p, to: newEnd };
  });
  return { trips, windows, presence, moved };
}
