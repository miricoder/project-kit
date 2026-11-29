import { describe, expect, it } from "vitest";
import {
  tripCosts, tripRules, tripPresence, schengen, maxStay, remainingDays, forecast, type Trip, type Presence, type Account,
} from "@north/domain";

const stayTrip = (checkOut: string): Trip => ({
  id: "t1", name: "Synthetic city break", status: "booked", optional: false, party: 1, currency: "USD",
  legs: [{ id: "l1", date: "2027-05-01", fromZone: "non-schengen", toZone: "non-schengen", fareMinor: 25_000, pricing: "quote" }],
  stays: [{ id: "s1", city: "Testville", zone: "non-schengen", checkIn: "2027-05-01", checkOut, nightlyMinor: 4_500 }],
});

describe("travel", () => {
  it("Scenario: Link accommodation cost to dates", () => {
    const before = tripCosts(stayTrip("2027-05-16"));
    const after = tripCosts(stayTrip("2027-05-18"));
    const lodging = (c: typeof before) => c.filter((x) => x.kind === "lodging").reduce((s, x) => s + x.amountMinor, 0);
    const fares = (c: typeof before) => c.filter((x) => x.kind === "fare").map((x) => x.amountMinor);
    expect(lodging(before)).toBe(15 * 4_500);
    expect(lodging(after) - lodging(before)).toBe(9_000);
    expect(fares(after)).toEqual(fares(before));
  });

  it("Scenario: Toggle an optional trip", () => {
    const trip: Trip = {
      id: "opt", name: "Optional synthetic trip", status: "planned", optional: true, party: 1, currency: "USD",
      legs: [{ id: "out", date: "2027-05-31", fromZone: "non-schengen", toZone: "schengen", fareMinor: 30_000, pricing: "quote" },
             { id: "back", date: "2027-06-05", fromZone: "schengen", toZone: "non-schengen", fareMinor: 0, pricing: "quote" }],
      stays: [{ id: "s", city: "Synthburg", zone: "schengen", checkIn: "2027-06-01", checkOut: "2027-06-05", nightlyMinor: 5_000 }],
    };
    const accounts: Account[] = [{ id: "chk", kind: "checking", currency: "USD", name: "Checking" }];
    const run = (off: boolean) => forecast({ accounts, transactions: [], rules: tripRules(trip, "chk"), currency: "USD",
      from: "2027-05-01", to: "2027-06-30", today: "2027-04-30", rates: [],
      scenario: { name: "s", disabledGroups: off ? ["opt"] : [] } }).totals.expenseMinor;
    expect(run(false) - run(true)).toBe(50_000);
    const presence = tripPresence(trip);
    expect(remainingDays([], "2027-06-05") - remainingDays(presence, "2027-06-05")).toBe(6);
    expect(remainingDays(tripPresence(trip, { includeOptional: false }), "2027-06-05")).toBe(90);
    expect(trip.optional).toBe(true); // history retained, only excluded from the scenario
  });
});

describe("schengen", () => {
  it("Scenario: Compute rolling Schengen presence", () => {
    const presence: Presence[] = [
      { from: "2027-01-10", to: "2027-01-20", zone: "schengen", status: "actual" },
      { from: "2027-01-15", to: "2027-01-25", zone: "schengen", status: "actual" },   // overlaps
      { from: "2027-07-08", to: "2027-07-10", zone: "schengen", status: "actual" },   // 180-day boundary
      { from: "2027-03-01", to: "2027-03-02", zone: "unknown", status: "actual" },
    ];
    const r = schengen(presence, { from: "2027-01-01", to: "2027-07-31" });
    expect(r.presenceDays).toBe(16 + 3); // Jan 10..25 deduplicated + Jul 8..10
    // 2027-07-08 window is [2027-01-10, 2027-07-08]: Jan 10..25 all inside -> 17
    expect(r.perDay.find((d) => d.date === "2027-07-08")!.used).toBe(17);
    // 2027-07-09 window starts 2027-01-11 -> Jan 10 drops out: 15 + 2
    expect(r.perDay.find((d) => d.date === "2027-07-09")!.used).toBe(17);
    expect(r.perDay.find((d) => d.date === "2027-07-10")!.used).toBe(17);
    expect(r.flags).toContainEqual(expect.objectContaining({ kind: "unknown-eligibility", from: "2027-03-01", to: "2027-03-02" }));
    expect(r.flags).toContainEqual(expect.objectContaining({ kind: "overlap" }));
    expect(r.unknownDays).toBe(2); // flagged, not counted
    expect(r.disclaimer).toMatch(/not legal advice/i);
  });

  const parse = (history: string): Presence[] =>
    [...history.matchAll(/(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})/g)].map((m) => ({ from: m[1]!, to: m[2]!, zone: "schengen" as const, status: "actual" as const }));

  // Scenario Outline: Evaluate Schengen boundary dates — Examples rows from acceptance.feature
  it.each([
    ["none", "2027-03-01", 90],
    ["2027-01-01 to 2027-03-31", "2027-04-01", 0],
    ["2028-01-01 to 2028-02-29 (leap day)", "2028-03-15", 30],
    ["2027-01-10 to 2027-01-20 and 2027-01-15 to 2027-01-25 overlapping", "2027-02-01", 74],
    ["2027-03-27 to 2027-03-29 across DST", "2027-03-30", 87],
  ])("Scenario: Evaluate Schengen boundary dates — %s entering %s allows %i days", (history, entry, max) => {
    expect(maxStay(parse(history), entry)).toBe(max);
  });
});
