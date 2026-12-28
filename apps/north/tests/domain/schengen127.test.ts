import { describe, expect, it } from "vitest";
import { addDays, checkVisit, journeyPresence, schengenStatus, tripCosts, tripPresence, tripRules, visitRecords, windowPresence, type Presence } from "@north/domain";

// Synthetic stays only: 5 Jan to 18 Feb 2027 (45 days), and in since 20 Mar with a return on 12 Apr.
const s = (from: string, to: string): Presence => ({ from, to, zone: "schengen", status: "actual" });
const been = [s("2027-01-05", "2027-02-18"), s("2027-03-20", "2027-04-12")];

describe("slice 127: plan a Schengen visit", () => {
  it("Scenario: A planned visit is checked against the 90/180 rule as its dates change", () => {
    const summer = checkVisit(been, "2027-06-13", "2027-07-12");
    expect(summer).toMatchObject({ days: 30, dayOn: 90, ok: true, latestExit: "2027-08-17", fitsFrom: "2027-06-13", full90After: "2027-10-11" });
    expect(summer.overOn).toBeUndefined();
    // Day 90 of 90 on 12 Jul, yet staying on still fits while the January and February days drop out: to 17 Aug.
    expect(checkVisit(been, "2027-06-13", "2027-08-17").ok).toBe(true);
    // One day more goes over: day 91 is 18 Aug.
    const longer = checkVisit(been, "2027-06-13", "2027-08-18");
    expect(longer).toMatchObject({ days: 67, ok: false, overOn: "2027-08-18", latestExit: "2027-08-17" });
    expect(longer.fitsFrom! > "2027-06-13").toBe(true);
    expect(checkVisit(been, longer.fitsFrom!, addDays(longer.fitsFrom!, 66)).ok).toBe(true);
    expect(checkVisit(been, addDays(longer.fitsFrom!, -1), addDays(longer.fitsFrom!, 65)).ok).toBe(false);
    // Staying a week longer now (to 19 Apr) moves the next 30-day stay to 20 Jun.
    const week = [s("2027-01-05", "2027-02-18"), s("2027-03-20", "2027-04-19")];
    expect(checkVisit(week, "2027-06-13", "2027-07-12").ok).toBe(false);
    expect(checkVisit(week, "2027-06-20", "2027-07-19").ok).toBe(true);
  });

  it("Scenario: Adding the visit makes a window for its days and a trip with its costs", () => {
    const r = visitRecords({ name: "Summer trip", where: "Lisbon, Portugal", from: "2027-06-13", to: "2027-07-12", flightsMinor: 64_000, staysMinor: 145_000, feeMinor: 2_000,
      currency: "USD", accountId: "chk", now: "2027-04-01T08:00:00.000Z", id: "ab12" });
    expect(r.window).toMatchObject({ level: "span", title: "Summer trip", where: "Lisbon, Portugal", zone: "schengen", start: "2027-06-13T00:00", end: "2027-07-13T00:00" });
    expect(r.trip).toMatchObject({ name: "Summer trip", status: "planned", optional: false });
    expect(r.trip.stays[0]).toMatchObject({ city: "Lisbon", checkIn: "2027-06-13", checkOut: "2027-07-12", nightlyMinor: 5_000 });   // 29 nights × $50
    expect(tripCosts(r.trip).reduce((n, c) => n + c.amountMinor, 0)).toBe(64_000 + 145_000);
    expect(r.rules).toEqual([expect.objectContaining({ amountMinor: 2_000, linkedTripId: r.trip.id, relation: "cost-only", schedule: { type: "once", date: "2027-06-13" }, name: "Summer trip — Entry fee" })]);
    expect(tripRules(r.trip, "chk").map((x) => x.certainty)).toEqual(["estimate", "estimate"]);
    // The window and the trip cover the same days, so the count is the same with either or both.
    const today = "2027-04-01";
    const viaTrip = schengenStatus([...been, ...tripPresence(r.trip), ...journeyPresence([r.trip])], today);
    const viaBoth = schengenStatus([...been, ...tripPresence(r.trip), ...journeyPresence([r.trip]), ...windowPresence([r.window], today)], today);
    expect(viaBoth.upcoming).toEqual(viaTrip.upcoming);
    expect(viaBoth.upcoming).toMatchObject({ from: "2027-06-13", to: "2027-07-12", leftAfter: 0 });
    // No fee, no entry: only the trip and the window.
    expect(visitRecords({ name: "", where: "", from: "2027-08-01", to: "2027-08-01", flightsMinor: 0, staysMinor: 9_000, feeMinor: 0, currency: "USD", accountId: "chk", now: "x", id: "z" }).rules.map((x) => x.name)).toEqual(["Schengen visit — Stay"]);
  });
});
