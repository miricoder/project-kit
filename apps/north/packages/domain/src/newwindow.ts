/**
 * Slice 67: a new window from a start day and a length in hours, days, weeks or months. Up to 24 hours
 * it is an ordinary timed window; anything longer is a window over several days (level "span").
 */
import { addDays, diffDays } from "./plaindate.ts";
import { addMonths } from "./ahead.ts";

export type LengthUnit = "hours" | "days" | "weeks" | "months";
export const LENGTH_UNITS: ReadonlyArray<{ id: LengthUnit; label: string; one: string; max: number }> = [
  { id: "hours", label: "Hours", one: "hour", max: 168 },
  { id: "days", label: "Days", one: "day", max: 366 },
  { id: "weeks", label: "Weeks", one: "week", max: 104 },
  { id: "months", label: "Months", one: "month", max: 36 },
];
export interface WindowLength {
  /** First and last day it covers. */
  from: string; to: string;
  /** Start and end stamps ("YYYY-MM-DDTHH:MM"); the end of a whole-day window is the next day 00:00. */
  startAt: string; endAt: string;
  days: number;
  /** True for a window of hours that fits in 24 hours: an ordinary timed window. */
  timed: boolean;
}

const plusMinutes = (stamp: string, min: number) => {
  const t = Date.UTC(+stamp.slice(0, 4), +stamp.slice(5, 7) - 1, +stamp.slice(8, 10), +stamp.slice(11, 13), +stamp.slice(14, 16)) + min * 60_000;
  return new Date(t).toISOString().slice(0, 16);
};
/** When a window starting on `start` ends, for n hours (from `time`), days, weeks or months. */
export function windowLength(start: string, unit: LengthUnit, count: number, time = "09:00"): WindowLength {
  const max = LENGTH_UNITS.find((u) => u.id === unit)!.max;
  const n = Math.max(1, Math.min(max, Math.round(count) || 1));
  if (unit === "hours") {
    const t = /^\d\d:\d\d$/.test(time) ? time : "09:00";
    const startAt = `${start}T${t}`, endAt = plusMinutes(startAt, n * 60);
    const to = endAt.slice(11, 16) === "00:00" ? addDays(endAt.slice(0, 10), -1) : endAt.slice(0, 10);
    return { from: start, to, startAt, endAt, days: diffDays(to, start) + 1, timed: n <= 24 };
  }
  const to = unit === "days" ? addDays(start, n - 1) : unit === "weeks" ? addDays(start, 7 * n - 1) : addDays(addMonths(start, n), -1);
  return { from: start, to, startAt: `${start}T00:00`, endAt: `${addDays(to, 1)}T00:00`, days: diffDays(to, start) + 1, timed: false };
}
