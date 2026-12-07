import { diffDays } from "./plaindate.ts";
import type { Rule } from "./recurrence.ts";
import type { Presence, Zone } from "./schengen.ts";

export interface Leg {
  id: string; date: string; fromZone: Zone; toZone: Zone; fareMinor: number;
  /** per-passenger fares scale with party size; quote fares are fixed until repriced */
  pricing: "per-passenger" | "quote"; label?: string; confirmation?: string;
}
export interface Stay { id: string; city: string; zone: Zone; checkIn: string; checkOut: string; nightlyMinor: number; confirmation?: string }
export interface Trip {
  id: string; name: string; status: "planned" | "booked" | "cancelled"; optional: boolean; party: number;
  currency: string; legs: Leg[]; stays: Stay[];
}
export interface TripCost { id: string; kind: "lodging" | "fare"; sourceId: string; date: string; amountMinor: number; detail: string }

export const nights = (s: Stay): number => {
  const n = diffDays(s.checkOut, s.checkIn);
  if (n < 0) throw new Error(`stay ${s.id} checks out before it checks in`);
  return n;
};

/** Costs derived from dates: lodging = nights x nightly; fares unaffected by stay dates. */
export function tripCosts(trip: Trip): TripCost[] {
  if (trip.status === "cancelled") return [];
  const out: TripCost[] = [];
  for (const s of trip.stays) {
    const n = nights(s);
    out.push({ id: `lodging:${s.id}`, kind: "lodging", sourceId: s.id, date: s.checkIn, amountMinor: n * s.nightlyMinor, detail: `${n} nights in ${s.city}` });
  }
  for (const l of trip.legs) {
    const amt = l.pricing === "per-passenger" ? l.fareMinor * trip.party : l.fareMinor;
    if (amt) out.push({ id: `fare:${l.id}`, kind: "fare", sourceId: l.id, date: l.date, amountMinor: amt, detail: l.label ?? "fare" });
  }
  return out;
}

/**
 * One-off forecast rules linked to the trip; optional trips share an optional group = trip id.
 * `paidBy` holds stay/flight ids whose cost is carried by linked payments (reconcile.ts), so the
 * same real expense is counted once.
 */
export function tripRules(trip: Trip, accountId: string, paidBy?: ReadonlySet<string>): Rule[] {
  return tripCosts(trip).filter((c) => !paidBy?.has(c.sourceId)).map((c) => ({
    id: `${trip.id}:${c.id}`, kind: "expense", amountMinor: c.amountMinor, currency: trip.currency, accountId,
    schedule: { type: "once", date: c.date }, certainty: trip.optional ? "optional" : trip.status === "booked" ? "committed" : "estimate",
    category: c.kind, name: `${trip.name} — ${c.detail}`, linkedTripId: trip.id,
    ...(trip.optional ? { optionalGroup: trip.id } : {}),
  }));
}

/** Physical presence by zone: stays inclusive of both dates, plus each leg's date in its zones. */
export function tripPresence(trip: Trip, opts: { includeOptional?: boolean } = {}): Presence[] {
  if (trip.status === "cancelled" || (trip.optional && opts.includeOptional === false)) return [];
  const status = trip.status === "booked" ? "actual" : "proposed";
  const out: Presence[] = trip.stays.map((s) => ({ id: s.id, from: s.checkIn, to: s.checkOut, zone: s.zone, status, source: trip.id }));
  for (const l of trip.legs) for (const z of new Set([l.fromZone, l.toZone]))
    out.push({ id: `${l.id}:${z}`, from: l.date, to: l.date, zone: z, status, source: trip.id });
  return out;
}

/**
 * Presence from the sequence of flights across all trips: landing in the Schengen area starts a
 * span that runs to the next flight (the day you leave counts too). A last flight into the area
 * with no later flight counts only its own day: nothing is invented.
 */
export function journeyPresence(trips: readonly Trip[], opts: { includeOptional?: boolean } = {}): Presence[] {
  const legs = trips
    .filter((t) => t.status !== "cancelled" && !(t.optional && opts.includeOptional === false))
    .flatMap((t) => t.legs.map((l) => ({ l, status: t.status === "booked" ? "actual" as const : "proposed" as const, source: t.id })))
    .sort((a, b) => (a.l.date < b.l.date ? -1 : a.l.date > b.l.date ? 1 : 0));
  const out: Presence[] = [];
  legs.forEach(({ l, status, source }, i) => {
    if (l.toZone !== "schengen") return;
    const next = legs[i + 1];
    out.push({ id: `journey:${l.id}`, from: l.date, to: next ? next.l.date : l.date, zone: "schengen", status, source });
  });
  return out;
}
