/**
 * Slice 127 (PBI 40, deck slide 25, owner-approved 2026-12-28): plan a Schengen visit. Pick the days you enter and
 * leave; it says whether they fit the 90/180 rule, the last day you can stay, when the same length fits, and when a
 * full 90 fits again after it. Saved, the visit becomes a window for its days and a trip with its costs (flights,
 * the stay and an entry fee), which the forecast already counts. A planning aid, not legal advice.
 */
import { spanWindow } from "./focus.ts";
import { addDays, diffDays } from "./plaindate.ts";
import type { Rule } from "./recurrence.ts";
import { DISCLAIMER, LIMIT, earliestEntry, maxStay, presenceSet, usedOn, type Presence } from "./schengen.ts";
import type { Trip } from "./travel.ts";
import type { TimeWindow } from "./windows.ts";

export interface VisitCheck {
  days: number;
  /** Days counted on the day you leave, with this visit. */
  dayOn: number;
  ok: boolean;
  /** The first day over 90, when it goes over. */
  overOn?: string;
  /** The last day you can stay when you enter on `from` (null: not even the first day fits). */
  latestExit: string | null;
  /** On or after `from`, the first day a visit of this length fits. */
  fitsFrom: string | null;
  /** After you leave, the first day a full 90-day stay fits. */
  full90After: string | null;
  disclaimer: string;
}

export function checkVisit(presence: readonly Presence[], from: string, to: string): VisitCheck {
  const sch = presence.filter((p) => p.zone === "schengen" && p.from <= p.to);
  const days = diffDays(to, from) + 1;
  const visit: Presence = { from, to, zone: "schengen", status: "proposed" };
  const all = presenceSet([...sch, visit]);
  let overOn: string | undefined;
  for (let i = 0; i < days; i++) { const d = addDays(from, i); if (usedOn(all, d) > LIMIT) { overOn = d; break; } }
  const k = maxStay(sch, from);
  return {
    days, dayOn: usedOn(all, to), ok: !overOn, ...(overOn ? { overOn } : {}),
    latestExit: k > 0 ? addDays(from, k - 1) : null,
    fitsFrom: overOn ? earliestEntry(sch, from, days) : from,
    full90After: earliestEntry([...sch, visit], addDays(to, 1), LIMIT),
    disclaimer: DISCLAIMER,
  };
}

export interface VisitInput {
  name: string; where: string; from: string; to: string;
  /** Amounts in minor units; 0 = none. */
  flightsMinor: number; staysMinor: number; feeMinor: number;
  currency: string; accountId: string; now: string;
  /** A short random id; each record is named from it. */
  id: string;
}
export interface VisitRecords { trip: Trip; window: TimeWindow; rules: Rule[] }

/** The window, trip and fee a planned visit adds. The stay's nightly price is the stays total over its nights, to the cent. */
export function visitRecords(v: VisitInput): VisitRecords {
  const name = v.name.trim() || "Schengen visit", where = v.where.trim();
  const city = where.split(",")[0]?.trim() || "Schengen area";
  const nights = Math.max(0, diffDays(v.to, v.from));
  const tripId = `trip-v-${v.id}`;
  const rules: Rule[] = [];
  const fee = (id: string, label: string, amountMinor: number, category: string): Rule => ({
    id: `${tripId}:${id}`, kind: "expense", amountMinor, currency: v.currency, accountId: v.accountId, schedule: { type: "once", date: v.from },
    certainty: "estimate", category, name: `${name} — ${label}`, linkedTripId: tripId, relation: "cost-only" });
  if (v.feeMinor > 0) rules.push(fee("fee", "Entry fee", v.feeMinor, "fee"));
  // A same-day visit has no nights to price: the stay amount is kept as a cost of its own.
  if (v.staysMinor > 0 && nights === 0) rules.push(fee("stay", "Stay", v.staysMinor, "lodging"));
  const trip: Trip = {
    id: tripId, name, status: "planned", optional: false, party: 1, currency: v.currency,
    legs: [
      { id: `${tripId}-in`, date: v.from, fromZone: "non-schengen", toZone: "schengen", fareMinor: Math.max(0, v.flightsMinor), pricing: "quote", label: "Flights" },
      { id: `${tripId}-out`, date: v.to, fromZone: "schengen", toZone: "non-schengen", fareMinor: 0, pricing: "quote", label: "Return (in flights)" },
    ],
    stays: [{ id: `${tripId}-stay`, city, zone: "schengen", checkIn: v.from, checkOut: v.to, nightlyMinor: nights > 0 ? Math.round(Math.max(0, v.staysMinor) / nights) : 0 }],
  };
  const window: TimeWindow = { ...spanWindow("span", v.from, v.to, name, `w-v-${v.id}`, v.now), zone: "schengen", ...(where ? { where } : {}) };
  return { trip, window, rules };
}
