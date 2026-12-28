/**
 * Slice 129 (PBI 40.6 and 40.4, deck slide 24, owner-approved 2026-12-28): Schengen "everywhere it matters".
 * Money: each trip in the area with its days and cost. Timeline: a band of the days in the area, past and planned.
 * Goals: a trip goal in the area shows its days. Your past counts: an import's Schengen days, before and after.
 * Counted as the EU short-stay calculator does. A planning aid, not legal advice.
 */
import { addDays, diffDays, epochDay, fromEpochDay } from "./plaindate.ts";
import { LIMIT, presenceSet, usedOn, type Presence, type Zone } from "./schengen.ts";
import { checkVisit } from "./schengenvisit.ts";
import { tripPresence, type Trip } from "./travel.ts";
import { whereZone } from "./windowschengen.ts";

const sch = (p: readonly Presence[]) => p.filter((x) => x.zone === "schengen" && x.from <= x.to);

export interface SchengenTrip {
  id: string; name: string; from: string; to: string;
  /** Days of the trip in the area, entry and exit days included. */
  days: number;
  /** Days left of 90 on its last day in the area, with every other stay. */
  leftAfter: number;
  /** The first day it goes over 90, if it does. */
  overOn?: string;
  status: Trip["status"]; optional: boolean;
}

/** Trips with days in the area that end today or later, soonest first. */
export function schengenTrips(trips: readonly Trip[], presence: readonly Presence[], today: string): SchengenTrip[] {
  const all = presenceSet(sch(presence));
  const out: SchengenTrip[] = [];
  for (const t of trips) {
    if (t.status === "cancelled") continue;
    const own = presenceSet(sch(tripPresence(t)));
    if (!own.size) continue;
    const days = [...own].sort((a, b) => a - b);
    const from = fromEpochDay(days[0]!), to = fromEpochDay(days.at(-1)!);
    if (to < today) continue;
    const with_ = new Set([...all, ...own]);   // an optional trip left out of the count still shows what it would use
    let overOn: string | undefined;
    for (const z of days) if (usedOn(with_, fromEpochDay(z)) > LIMIT) { overOn = fromEpochDay(z); break; }
    out.push({ id: t.id, name: t.name, from, to, days: own.size, leftAfter: Math.max(0, LIMIT - usedOn(with_, to)), ...(overOn ? { overOn } : {}), status: t.status, optional: t.optional });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

export interface BandRun { from: string; to: string; days: number; kind: "past" | "planned" }
export interface SchengenBand {
  from: string; to: string;
  /** Runs of days in the area inside the band: up to today they are past, after it planned. */
  runs: BandRun[];
  /** The fewest days left on any day of the band, and the first day it happens. */
  lowest: { date: string; left: number };
  /** Days left today. */
  leftToday: number;
}

/** The days in the area from `from` for `days` days, split at today into past and planned, with the lowest days left. */
export function schengenBand(presence: readonly Presence[], today: string, from: string, days: number): SchengenBand {
  const all = presenceSet(sch(presence));
  const to = addDays(from, days - 1);
  const runs: BandRun[] = [];
  const t = epochDay(today);
  let lowest = { date: from, left: LIMIT + 1 };
  for (let z = epochDay(from), end = epochDay(to); z <= end; z++) {
    const d = fromEpochDay(z);
    const left = Math.max(0, LIMIT - usedOn(all, d));
    if (left < lowest.left) lowest = { date: d, left };
    if (!all.has(z)) continue;
    const kind = z <= t ? "past" : "planned";
    const last = runs.at(-1);
    if (last && last.kind === kind && epochDay(last.to) === z - 1) { last.to = d; last.days++; }
    else runs.push({ from: d, to: d, days: 1, kind });
  }
  return { from, to, runs, lowest, leftToday: Math.max(0, LIMIT - usedOn(all, today)) };
}

/** A goal's place as a zone: its country or a known city, else a city of a trip stay. */
export function placeZone(place: string | undefined, trips: readonly Trip[]): Zone {
  const z = whereZone(place);
  if (z !== "unknown") return z;
  const city = (place ?? "").split(",")[0]?.trim().toLowerCase();
  if (!city) return "unknown";
  return trips.flatMap((t) => t.stays).find((s) => s.city.trim().toLowerCase() === city)?.zone ?? "unknown";
}

export interface GoalDays { days: number; ok: boolean; leftAfter: number; overOn?: string }

/** A trip goal in the area: its days, and the days left on its last day with every other stay. Null when it is not in the area. */
export function goalSchengen(goal: { place?: string; from?: string; to?: string }, trips: readonly Trip[], presence: readonly Presence[]): GoalDays | null {
  if (!goal.from || placeZone(goal.place, trips) !== "schengen") return null;
  const to = goal.to && goal.to >= goal.from ? goal.to : goal.from;
  const c = checkVisit(presence, goal.from, to);
  return { days: diffDays(to, goal.from) + 1, ok: c.ok, leftAfter: Math.max(0, LIMIT - c.dayOn), ...(c.overOn ? { overOn: c.overOn } : {}) };
}

/** Days used and left today before and after an import, and how many days in the area it adds. */
export function presenceImpact(before: readonly Presence[], after: readonly Presence[], today: string): { usedBefore: number; usedAfter: number; addedDays: number } {
  const a = presenceSet(sch(before)), b = presenceSet(sch(after));
  let added = 0;
  for (const z of b) if (!a.has(z)) added++;
  return { usedBefore: usedOn(a, today), usedAfter: usedOn(b, today), addedDays: added };
}
