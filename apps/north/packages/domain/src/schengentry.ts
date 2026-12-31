/**
 * Slice 148 (PBI 53, asks review step 5): try dates without saving them. A buffer keeps a few days spare (90 − buffer
 * becomes the line), so a delayed flight or a miscount by a day or two does not take you over. Nothing is stored.
 */
import { addDays, diffDays, epochDay } from "./plaindate.ts";
import { DISCLAIMER, LIMIT, presenceSet, usedOn, type Presence } from "./schengen.ts";

export const BUFFERS = [0, 1, 2, 3] as const;
export interface TryResult {
  days: number; limit: number; buffer: number;
  /** Days used on the leave day, with the stay. */
  dayOn: number;
  /** Most days used on any day of the stay; spare = limit − peak. */
  peak: number; spare: number; ok: boolean;
  /** First day of the stay past the line. */
  overOn: string | null;
  /** Entering on `from`, the last day you can stay and keep the buffer. Null when even the first day is past the line. */
  mustLeaveBy: string | null;
  /** The first entry day, on or after `from`, where a stay this long keeps the buffer. */
  fitsFrom: string | null;
  /** After this stay, the first day a full 90 − buffer days fit again. */
  full90After: string | null;
  disclaimer: string;
}

function stayLength(base: Set<number>, entry: string, limit: number, cap = 180): number {
  const s = new Set(base);
  let n = 0;
  for (let z = epochDay(entry); n < cap; z++) {
    s.add(z);
    if (usedOn(s, addDays(entry, n)) > limit) break;
    n++;
  }
  return n;
}

function firstFit(base: Set<number>, from: string, days: number, limit: number, horizon = 400): string | null {
  for (let i = 0; i <= horizon; i++) { const d = addDays(from, i); if (stayLength(base, d, limit, days) >= days) return d; }
  return null;
}

export function tryDates(presence: readonly Presence[], from: string, to: string, buffer = 2): TryResult {
  const limit = LIMIT - Math.max(0, Math.min(3, Math.round(buffer)));
  const base = presenceSet(presence);
  const days = diffDays(to, from) + 1;
  const all = new Set(base);
  for (let z = epochDay(from), e = epochDay(to); z <= e; z++) all.add(z);
  let peak = 0, overOn: string | null = null;
  for (let i = 0; i < days; i++) { const d = addDays(from, i), u = usedOn(all, d); if (u > peak) peak = u; if (!overOn && u > limit) overOn = d; }
  const k = stayLength(base, from, limit);
  const full = firstFitAfter(all, addDays(to, 1), limit);
  return {
    days, limit, buffer: LIMIT - limit, dayOn: usedOn(all, to), peak, spare: limit - peak, ok: !overOn, overOn,
    mustLeaveBy: k > 0 ? addDays(from, k - 1) : null,
    fitsFrom: overOn ? firstFit(base, from, days, limit) : from,
    full90After: full, disclaimer: DISCLAIMER,
  };
}

const firstFitAfter = (all: Set<number>, from: string, limit: number) => firstFit(all, from, limit, limit);
