import { describe, expect, it } from "vitest";
import { parseCsv, parseNorthTemplate, applyTemplate, journeyPresence, remainingDays, forecast, tripRules, NORTH_TEMPLATE_HEADER, type Trip } from "@north/domain";

const H = NORTH_TEMPLATE_HEADER;
const empty = () => ({ accounts: [], transactions: [], rules: [], trips: [], presence: [] }) as Parameters<typeof applyTemplate>[0];

describe("travel days and optional costs", () => {
  it("Scenario: Count Schengen days between flights", () => {
    const trips: Trip[] = [
      { id: "a", name: "Out", status: "planned", optional: false, party: 1, currency: "USD", stays: [],
        legs: [{ id: "l1", date: "2027-05-31", fromZone: "unknown", toZone: "schengen", fareMinor: 0, pricing: "quote" }] },
      { id: "b", name: "Home", status: "planned", optional: false, party: 1, currency: "USD", stays: [],
        legs: [{ id: "l2", date: "2027-06-19", fromZone: "unknown", toZone: "non-schengen", fareMinor: 0, pricing: "quote" }] },
    ];
    const p = journeyPresence(trips);
    expect(p).toContainEqual(expect.objectContaining({ from: "2027-05-31", to: "2027-06-19", zone: "schengen" }));
    expect(90 - remainingDays(p, "2027-06-19")).toBe(20);
    // a flight that lands in Schengen with no later flight counts only its own day (no invented stay)
    const open = journeyPresence([trips[0]!]);
    expect(90 - remainingDays(open, "2027-07-31")).toBe(1);
  });

  it("Scenario: Warn when travel is entered only as a cost", () => {
    const csv = [H,
      "account,2027-01-01,,Checking,1000,,checking,,,,,,",
      "recurring,2027-04-19,,IAD–WAW flight,-600,Checking,,travel,once,,,,",
      "recurring,2027-04-19,,Warsaw lodging Apr 23 × $60,-1380,Checking,,travel,once,,,,",
      "recurring,2027-02-01,,Rent,-1500,Checking,,housing,monthly,,,,",
    ].join("\n");
    const r = parseNorthTemplate(parseCsv(csv), "t", empty());
    expect(r.warnings.map((w) => w.row)).toEqual([3, 4]);
    expect(r.warnings[0]!.reason).toMatch(/names no trip.*Schengen days come only from flight and stay rows/i);
    expect(r.counts).toMatchObject({ rules: 3, recurring: 1, oneTime: 2 });
    expect(r.quarantined).toEqual([]);
  });

  it("Scenario: Switch off an optional one-time cost from an import", () => {
    const csv = [H,
      "account,2027-01-01,,Checking,1000,,checking,,,,,,",
      "recurring,2027-05-07,,Race entry,-165,Checking,,travel,once,Spring,,yes,",
    ].join("\n");
    const ws = applyTemplate(empty(), parseNorthTemplate(parseCsv(csv), "t", empty()));
    const rule = ws.rules[0]!;
    expect(rule).toMatchObject({ certainty: "optional", optionalGroup: expect.any(String) });
    const run = (off: string[]) => forecast({ accounts: ws.accounts, transactions: ws.transactions, rules: [...ws.rules, ...ws.trips.flatMap((t) => tripRules(t, ws.accounts[0]!.id))],
      currency: "USD", from: "2027-05-01", to: "2027-05-31", today: "2027-04-30", rates: [], scenario: { name: "s", disabledGroups: off } }).totals.expenseMinor;
    expect(run([]) - run([rule.optionalGroup!])).toBe(16_500);
  });
});
