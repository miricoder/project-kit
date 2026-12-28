/**
 * Slice 126 (PBI 40): where you stand under the Schengen 90/180 rule today, for one card.
 * Counted as the EU short-stay calculator does: every day in the area counts, entry and exit days
 * included, in the 180 days ending on the day checked. A planning aid, not legal advice.
 */
import { addDays, diffDays, epochDay, fromEpochDay } from "./plaindate.ts";
import { DISCLAIMER, LIMIT, earliestEntry, maxStay, presenceSet, usedOn, type Presence } from "./schengen.ts";

export const NEXT_STAY_DAYS = 30;
/** Today shows a Schengen line while you are in the area or a visit starts within this many days. */
export const NEAR_DAYS = 30;

export interface SchengenStatus {
  /** Days counted in the 180 days ending today, and the days left of 90. */
  used: number; left: number;
  /** In the area today: the first day of this stay and its last known day (the planned exit). */
  inside: null | { since: string; until: string; source?: string };
  /** In the area: the last day this stay can run before day 90 (with the stays before it). */
  latestExit: string | null;
  /** In the area: days left on the planned exit day. */
  leftAfterExit: number | null;
  /** First day after this stay (or from today) that a stay of `nextDays` fits, and a full 90. */
  nextDays: number; nextEntry: string | null; full90: string | null;
  /** The next Schengen visit that starts after today, with what it leaves and the first day it goes over 90. */
  upcoming: null | { from: string; to: string; inDays: number; leftAfter: number; overOn?: string; source?: string };
  /** In the area, or a visit starts within NEAR_DAYS. */
  onToday: boolean;
  disclaimer: string;
}

const iso = (z: number) => fromEpochDay(z);

export function schengenStatus(presence: readonly Presence[], today: string, nextDays = NEXT_STAY_DAYS): SchengenStatus {
  const sch = presence.filter((p) => p.zone === "schengen" && p.from <= p.to);
  const all = presenceSet(sch);
  const t = epochDay(today);
  const used = usedOn(all, today);
  const left = Math.max(0, LIMIT - used);
  let inside: SchengenStatus["inside"] = null, latestExit: string | null = null, leftAfterExit: number | null = null;
  let upTo = today;
  if (all.has(t)) {
    let a = t, b = t;
    while (all.has(a - 1)) a--;
    while (all.has(b + 1)) b++;
    const since = iso(a), until = iso(b);
    const src = sch.find((p) => p.from <= today && p.to >= today)?.source;
    inside = { since, until, ...(src ? { source: src } : {}) };
    upTo = until;
    // Only the stays up to this one: a later planned visit does not shorten this stay.
    const before = sch.filter((p) => p.from <= until);
    const k = maxStay(before, since);
    latestExit = k > 0 ? addDays(since, k - 1) : null;
    leftAfterExit = Math.max(0, LIMIT - usedOn(presenceSet(before), until));
  }
  const known = sch.filter((p) => p.from <= upTo);
  const start = inside ? addDays(upTo, 1) : today;
  const nextEntry = earliestEntry(known, start, nextDays);
  const full90 = earliestEntry(known, start, LIMIT);
  let upcoming: SchengenStatus["upcoming"] = null;
  const later = sch.filter((p) => p.from > upTo).sort((x, y) => x.from.localeCompare(y.from));
  if (later.length) {
    // The visit is the run of days from its first day, merging stays that touch or overlap.
    const first = later[0]!;
    let a = epochDay(first.from), b = a;
    while (all.has(b + 1)) b++;
    const from = iso(a), to = iso(b);
    let overOn: string | undefined;
    for (let z = a; z <= b; z++) if (usedOn(all, iso(z)) > LIMIT) { overOn = iso(z); break; }
    upcoming = { from, to, inDays: diffDays(from, today), leftAfter: Math.max(0, LIMIT - usedOn(all, to)), ...(overOn ? { overOn } : {}), ...(first.source ? { source: first.source } : {}) };
  }
  const onToday = !!inside || (!!upcoming && upcoming.inDays <= NEAR_DAYS);
  return { used, left, inside, latestExit, leftAfterExit, nextDays, nextEntry, full90, upcoming, onToday, disclaimer: DISCLAIMER };
}
