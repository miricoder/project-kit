/**
 * Slice 148 (PBI 53): the count a border officer gave (for example "60 used on 1 May"). NORTH starts from it: days in the 180 days
 * to that date are made to match the count. Missing days are added as the latest free days up to that date (the
 * careful choice: they leave the window last); extra days are dropped oldest first (they would leave the window
 * first). The owner's own stays are never changed; the result says how far they differ from the count.
 */
import { epochDay, fromEpochDay } from "./plaindate.ts";
import { presenceSet, usedOn, WINDOW, type Presence } from "./schengen.ts";

export interface BorderCount { id: string; date: string; used: number; at: string }
export interface CountCheck { count: BorderCount; ours: number; differs: number }

const MAX_USED = WINDOW;

/** Days as ranges: consecutive epoch days become one presence. */
function ranges(days: number[], make: (from: string, to: string) => Presence): Presence[] {
  const s = [...days].sort((a, b) => a - b), out: Presence[] = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j]! + 1) j++;
    out.push(make(fromEpochDay(s[i]!), fromEpochDay(s[j]!)));
    i = j + 1;
  }
  return out;
}

/** A Schengen presence without the given days, split where needed. Other zones are kept as they are. */
function without(p: Presence, drop: Set<number>): Presence[] {
  if (p.zone !== "schengen" || p.from > p.to) return [p];
  const keep: number[] = [];
  const a = epochDay(p.from), b = epochDay(p.to);
  for (let z = a; z <= b; z++) if (!drop.has(z)) keep.push(z);
  if (keep.length === b - a + 1) return [p];
  return ranges(keep, (from, to) => ({ ...p, from, to, ...(p.id ? { id: `${p.id}:${from}` } : {}) }));
}

export const validCount = (c: Pick<BorderCount, "date" | "used">, today: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(c.date) && c.date <= today && Number.isInteger(c.used) && c.used >= 0 && c.used <= MAX_USED;

/** Presence with every border count applied (oldest count first), and for each count what the owner's own stays give. */
export function applyBorderCounts(presence: readonly Presence[], counts: readonly BorderCount[] | undefined): { presence: Presence[]; checks: CountCheck[] } {
  const list = [...(counts ?? [])].filter((c) => c.used >= 0).sort((a, b) => (a.date === b.date ? (a.at < b.at ? -1 : 1) : a.date < b.date ? -1 : 1));
  const own = presenceSet(presence);
  let out = [...presence];
  const checks: CountCheck[] = [];
  for (const c of list) {
    const ours = usedOn(own, c.date);
    checks.push({ count: c, ours, differs: ours - c.used });
    const set = presenceSet(out), d = epochDay(c.date), start = d - (WINDOW - 1);
    const now = usedOn(set, c.date);
    if (c.used > now) {
      const add: number[] = [];
      for (let z = d; z >= start && add.length < c.used - now; z--) if (!set.has(z)) add.push(z);
      out = [...out, ...ranges(add, (from, to) => ({ from, to, zone: "schengen", status: "actual", source: "border", id: `border:${c.id}:${from}` }))];
    } else if (c.used < now) {
      const drop = new Set<number>();
      for (let z = start; z <= d && drop.size < now - c.used; z++) if (set.has(z)) drop.add(z);
      out = out.flatMap((p) => without(p, drop));
    }
  }
  return { presence: out, checks };
}

/** Does NORTH know the past? A border count, or any stay (in or out of the area) on or before today. */
export const schengenKnown = (presence: readonly Presence[], counts: readonly BorderCount[] | undefined, today: string): boolean =>
  (counts ?? []).length > 0 || presence.some((p) => p.from <= today);
