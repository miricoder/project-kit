import { describe, expect, it } from "vitest";
import { goalSchengen, placeZone, presenceImpact, schengenBand, schengenTrips, type Presence, type Trip } from "@north/domain";

/**
 * Slice 129 (PBI 40.4 and 40.6): Schengen in Money, Timeline and Goals, and past travel from a CSV.
 * Synthetic data only: a past stay of 20 days and two trips ahead, one booked and one optional.
 */
const past: Presence[] = [{ id: "p1", from: "2027-01-01", to: "2027-01-20", zone: "schengen", status: "actual", source: "csv" }];
const trip = (id: string, name: string, from: string, to: string, optional = false, status: Trip["status"] = "booked"): Trip => ({
  id, name, status, optional, party: 1, currency: "USD",
  legs: [{ id: `${id}-a`, date: from, fromZone: "non-schengen", toZone: "schengen", fareMinor: 30_000, pricing: "per-passenger" },
         { id: `${id}-b`, date: to, fromZone: "schengen", toZone: "non-schengen", fareMinor: 30_000, pricing: "per-passenger" }],
  stays: [{ id: `${id}-s`, city: "Synthport", zone: "schengen", checkIn: from, checkOut: to, nightlyMinor: 10_000 }],
});
const trips = [trip("t1", "Spring visit", "2027-04-10", "2027-04-29"), trip("t2", "Maybe summer", "2027-06-01", "2027-08-20", true), trip("t3", "Cancelled", "2027-05-01", "2027-05-05", false, "cancelled")];
const tripDays = (ts: Trip[]): Presence[] => ts.filter((t) => t.status !== "cancelled").flatMap((t) => t.stays.map((s) => ({ id: s.id, from: s.checkIn, to: s.checkOut, zone: s.zone, status: "proposed" as const, source: t.id })));

describe("Schengen in Money, Timeline and Goals (slice 129)", () => {
  it("Scenario: Money lists each trip in the area ahead with its days and the days left after it", () => {
    const list = schengenTrips(trips, [...past, ...tripDays(trips)], "2027-04-01");
    expect(list.map((t) => [t.name, t.from, t.to, t.days, t.leftAfter, t.overOn ?? null])).toEqual([
      ["Spring visit", "2027-04-10", "2027-04-29", 20, 50, null],
      // January has left the 180 days by then; 20 in spring + 81 in summer: over from the 71st day of the summer trip.
      ["Maybe summer", "2027-06-01", "2027-08-20", 81, 0, "2027-08-10"],
    ]);
    // A trip already over is not listed; a cancelled one never is.
    expect(schengenTrips(trips, past, "2027-05-01").map((t) => t.name)).toEqual(["Maybe summer"]);
  });

  it("Scenario: Timeline shows a band of days in the area, past solid and planned faded, with the lowest days left", () => {
    const b = schengenBand([...past, ...tripDays(trips.slice(0, 1))], "2027-04-15", "2026-12-01", 180);
    expect(b.runs).toEqual([
      { from: "2027-01-01", to: "2027-01-20", days: 20, kind: "past" },
      { from: "2027-04-10", to: "2027-04-15", days: 6, kind: "past" },
      { from: "2027-04-16", to: "2027-04-29", days: 14, kind: "planned" },
    ]);
    expect(b.leftToday).toBe(64);
    expect(b.lowest).toEqual({ date: "2027-04-29", left: 50 });
  });

  it("Scenario: A trip goal in the area shows its days, counted with every other stay", () => {
    expect(placeZone("Synthport", trips)).toBe("schengen");
    expect(placeZone("Nowhere-on-file", trips)).toBe("unknown");
    const all = [...past, ...tripDays(trips.slice(0, 1))];
    expect(goalSchengen({ place: "Synthport", from: "2027-05-10", to: "2027-05-14" }, trips, all)).toEqual({ days: 5, ok: true, leftAfter: 45 });
    const over = goalSchengen({ place: "Synthport", from: "2027-05-10", to: "2027-07-10" }, trips, all)!;
    expect([over.ok, over.overOn]).toEqual([false, "2027-06-29"]);
    expect(goalSchengen({ place: "Nowhere-on-file", from: "2027-05-10", to: "2027-05-14" }, trips, all)).toBeNull();
  });

  it("Scenario: Past travel from a CSV shows what it does to your days before you import it", () => {
    const fromCsv: Presence[] = [{ id: "tpl:x", from: "2026-12-20", to: "2027-01-05", zone: "schengen", status: "actual", source: "csv" }];
    // 20 days on file; the file adds 12 new days (20 Dec – 31 Dec); 1–5 Jan were already counted.
    expect(presenceImpact(past, [...past, ...fromCsv], "2027-04-01")).toEqual({ usedBefore: 20, usedAfter: 32, addedDays: 12 });
  });
});
