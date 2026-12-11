/**
 * Bug 20261207-NORTH-001: a travel cost row was flagged "travel entered only as a cost" even when
 * the trip's flight rows were in the same file. Synthetic data only (invented trips and amounts).
 */
import { describe, expect, it } from "vitest";
import { parseCsv, parseNorthTemplate, applyTemplate, journeyPresence, remainingDays, revalidateTemplate, NORTH_TEMPLATE_HEADER } from "@north/domain";

const H = NORTH_TEMPLATE_HEADER;
const empty = () => ({ accounts: [], transactions: [], rules: [], trips: [], presence: [] }) as Parameters<typeof applyTemplate>[0];
const ACCT = "account,2027-01-01,,Checking,5000,,checking,,,,,,";
const parse = (...rows: string[]) => parseNorthTemplate(parseCsv([H, ACCT, ...rows].join("\n")), "t", empty());
// One multi-city ticket bought months before travel, and the legs it covers.
const TICKET = "recurring,2027-02-10,,AAA-BBB and BBB-CCC multi-city airfare,-993.21,Checking,,airfare,once,Synthetic Autumn,non-schengen,no,";
const LEGS = [
  "flight,2027-06-02,,Alpha City → Beta City,,,,,,Synthetic Autumn,non-schengen,no,",
  "flight,2027-06-18,,Beta City → Gamma City,,,,,,Synthetic Autumn,schengen,no,",
  "flight,2027-06-25,,Gamma City → Home,,,,,,Synthetic Autumn,non-schengen,no,",
];

describe("travel cost rows are checked against their whole trip", () => {
  it("Scenario: A travel cost with matching flight rows is not flagged", () => {
    // Case A and E: one ticket cost covering several legs of the same trip.
    const r = parse(TICKET, ...LEGS);
    expect(r.warnings).toEqual([]);
    expect(r.quarantined).toEqual([]);
    expect(r.counts).toMatchObject({ oneTime: 1, flights: 3, trips: 1 });
    // The cost is linked to the trip, and no legs were added or duplicated.
    expect(r.rules[0]).toMatchObject({ linkedTripId: r.trips[0]!.id, amountMinor: 99_321 });
    expect(r.trips[0]!.legs).toHaveLength(3);
    // Order does not matter: cost row after the flight rows gives the same result.
    expect(parse(...LEGS, TICKET).warnings).toEqual([]);
  });

  it("Scenario: A travel cost with no itinerary still gets a useful warning", () => {
    // Case B: no flights or stays anywhere for it.
    const noTrip = parse("recurring,2027-02-10,,AAA-BBB flight,-400,Checking,,airfare,once,,,,");
    expect(noTrip.warnings).toHaveLength(1);
    expect(noTrip.warnings[0]).toMatchObject({ kind: "travel-cost", ruleId: noTrip.rules[0]!.id });
    expect(noTrip.warnings[0]!.reason).toMatch(/names no trip/);
    const emptyTrip = parse("recurring,2027-02-10,,AAA-BBB flight,-400,Checking,,airfare,once,Nowhere Yet,,,");
    expect(emptyTrip.warnings[0]!.reason).toMatch(/names trip "Nowhere Yet", which has no flight or stay rows/);
  });

  it("Scenario: A flight with no cost row is valid", () => {
    // Case C.
    const r = parse(...LEGS);
    expect(r.warnings).toEqual([]);
    expect(r.rules).toEqual([]);
  });

  it("Scenario: Purchase date drives the forecast and flight dates drive Schengen", () => {
    // Case D and F: the payment is on its purchase date; Schengen days come only from the legs,
    // each leg with its own zone, and are the same with or without the cost row.
    const withCost = applyTemplate(empty(), parse(TICKET, ...LEGS));
    const without = applyTemplate(empty(), parse(...LEGS));
    expect(withCost.rules[0]!.schedule).toEqual({ type: "once", date: "2027-02-10" });
    const days = (ws: typeof withCost) => 90 - remainingDays(journeyPresence(ws.trips), "2027-06-30");
    expect(days(withCost)).toBe(days(without));
    expect(days(withCost)).toBe(8); // Jun 18–25 in the Schengen leg's zone
    expect(journeyPresence(withCost.trips).some((p) => p.from <= "2027-02-10" && p.to >= "2027-02-10")).toBe(false);
  });

  it("Scenario: A cost priced twice is flagged as double-counted", () => {
    // Only when the evidence agrees (bug 20261207-NORTH-002): same route words and the same amount.
    const priced = parse(TICKET, "flight,2027-06-02,,AAA → BBB,993.21,,,,,Synthetic Autumn,non-schengen,no,");
    expect(priced.warnings).toHaveLength(1);
    expect(priced.warnings[0]).toMatchObject({ kind: "double-count", row: 3, related: [4], actions: [{ id: "same" }, { id: "both" }] });
    expect(priced.warnings[0]!.reason).toMatch(/Likely the same expense.*same route.*same amount/);
    // A priced leg on another route with a different amount is not a duplicate just because the trip is shared.
    expect(parse(TICKET, "flight,2027-06-02,,Alpha City → Beta City,450,,,,,Synthetic Autumn,non-schengen,no,").warnings).toEqual([]);
    // The owner's decision is kept through re-checks, and stored on the imported payment.
    const rows = parseCsv([H, ACCT, TICKET, "flight,2027-06-02,,AAA → BBB,993.21,,,,,Synthetic Autumn,non-schengen,no,"].join("\n"));
    const w = priced.warnings[0]!;
    const same = revalidateTemplate(rows, new Set(), "t", empty(), { [w.ruleId!]: { kind: "same", itemIds: w.itemIds! } });
    expect(same.warnings).toEqual([]);
    expect(same.rules[0]).toMatchObject({ relation: "payment", covers: w.itemIds });
    const both = revalidateTemplate(rows, new Set(), "t", empty(), { [w.ruleId!]: { kind: "both", itemIds: w.itemIds! } });
    expect(both.warnings).toEqual([]);
    expect(both.rules[0]!.distinctFrom).toEqual(w.itemIds);
  });

  it("Scenario: Link a travel cost to a trip from the import preview", () => {
    // The cost row names no trip, but the trip's flights are in the file. The owner edits the row's
    // trip field in the preview; the whole file is checked again and the warning is gone.
    const rows = parseCsv([H, ACCT, "recurring,2027-02-10,,AAA-BBB multi-city airfare,-993.21,Checking,,airfare,once,,,,", ...LEGS].join("\n"));
    const before = revalidateTemplate(rows, new Set(), "t", empty());
    expect(before.warnings.map((w) => w.row)).toEqual([3]);
    const tripCol = rows[0]!.indexOf("trip");
    const edited = rows.map((r, i) => (i === 2 ? r.map((c, j) => (j === tripCol ? "Synthetic Autumn" : c)) : r));
    const after = revalidateTemplate(edited, new Set(), "t", empty());
    expect(after.warnings).toEqual([]);
    expect(after.rules[0]!.linkedTripId).toBe(after.trips[0]!.id);
    expect(after.trips[0]!.legs).toHaveLength(3); // nothing duplicated
  });
});
