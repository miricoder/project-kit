/** Bug 20261207-NORTH-002: multi-factor reconciliation of payments with stays and flights. Synthetic data only. */
import { describe, expect, it } from "vitest";
import { reconcile, decide, tripRules, tripSpend, journeyPresence, remainingDays, forecast, purposeOf, type Rule, type Trip } from "@north/domain";

const trip = (over: Partial<Trip> = {}): Trip => ({ id: "t", name: "Synthetic Tour", status: "planned", optional: false, party: 1, currency: "USD", legs: [], stays: [], ...over });
const stay = (id: string, city: string, checkIn: string, checkOut: string, nightly: number) => ({ id, city, zone: "schengen" as const, checkIn, checkOut, nightlyMinor: nightly });
const leg = (id: string, date: string, label: string, fare = 0, toZone: "schengen" | "non-schengen" = "non-schengen") => ({ id, date, fromZone: "unknown" as const, toZone, fareMinor: fare, pricing: "quote" as const, label });
const pay = (id: string, name: string, amount: number, date: string, over: Partial<Rule> = {}): Rule => ({ id, kind: "expense", amountMinor: amount, currency: "USD", accountId: "chk",
  schedule: { type: "once", date }, certainty: "committed", name, category: "travel", linkedTripId: "t", ...over });
// Forecast spend for the trip as the app counts it: payments + trip items not paid by a linked payment.
const spend = (rules: Rule[], t: Trip) => {
  const rec = reconcile(rules, [t]);
  const all = [...rules, ...tripRules(t, "chk", new Set(rec.paidBy.keys()))];
  return forecast({ accounts: [{ id: "chk", kind: "checking", currency: "USD", name: "C" }], transactions: [], rules: all, currency: "USD",
    from: "2027-01-01", to: "2027-12-31", today: "2027-01-01", rates: [], scenario: { name: "s" } }).totals.expenseMinor
    - rules.filter((r) => r.kind === "income").reduce((n, r) => n + r.amountMinor, 0);
};

describe("reconciliation: a shared trip is never enough", () => {
  it("Scenario: Same trip, different cities, no duplicate warning", () => {
    // Case A and G: a lodging payment for one city, a priced stay in another.
    const t = trip({ stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-05", 10_000), stay("s2", "Echo Town", "2027-06-05", "2027-06-09", 0)] });
    const p = pay("p", "Echo Town apartment lodging", 48_000, "2027-03-01");
    expect(reconcile([p], [t]).suggestions).toEqual([]);
    expect(spend([p], t)).toBe(40_000 + 48_000);   // both real costs counted
  });

  it("Scenario: Same city, same dates, same amount is a likely duplicate", () => {
    // Case B: with reasons and the decision that resolves it.
    const t = trip({ stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-05", 12_000)] });
    const p = pay("p", "Hotel Delta City", 48_000, "2027-06-01");
    const [sug] = reconcile([p], [t]).suggestions;
    expect(sug).toMatchObject({ confidence: "high", paymentId: "p", itemIds: ["s1"] });
    expect(sug!.reasons.join(" ")).toMatch(/same city \(delta\).*same amount/);
    expect(spend([p], t)).toBe(96_000);                         // counted twice until decided
    const same = decide(p, { kind: "same", itemIds: ["s1"] });
    expect(reconcile([same], [t]).suggestions).toEqual([]);
    expect(spend([same], t)).toBe(48_000);                      // once
    const both = decide(p, { kind: "both", itemIds: ["s1"] });
    expect(reconcile([both], [t]).suggestions).toEqual([]);
    expect(spend([both], t)).toBe(96_000);                      // the owner says they are different
  });

  it("Scenario: One airfare payment for several flights", () => {
    // Case C: one ticket, several legs; matched as a group when the amounts agree, never forcing extra flights.
    const t = trip({ legs: [leg("l1", "2027-06-02", "Alpha → Beta", 30_000), leg("l2", "2027-06-18", "Beta → Gamma", 40_000), leg("l3", "2027-06-25", "Gamma → Home", 29_321)] });
    const p = pay("p", "AAA-BBB multi-city airfare", 99_321, "2027-02-10", { category: "airfare" });
    const [sug] = reconcile([p], [t]).suggestions;
    expect(sug).toMatchObject({ itemIds: ["l1", "l2", "l3"] });
    const linked = decide(p, { kind: "same", itemIds: sug!.itemIds });
    expect(spend([linked], t)).toBe(99_321);
    expect(t.legs).toHaveLength(3);
    // Itinerary-only legs (no fares) and a ticket payment: nothing to reconcile.
    const free = trip({ legs: [leg("l1", "2027-06-02", "Alpha → Beta"), leg("l2", "2027-06-18", "Beta → Gamma")] });
    expect(reconcile([p], [free]).suggestions).toEqual([]);
    expect(spend([p], free)).toBe(99_321);
  });

  it("Scenario: Partial payments, deposit and balance pay for one stay", () => {
    // Case D and E: both link to the same stay and sum; no collapsing.
    const t = trip({ stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-05", 12_000)] });
    const deposit = decide(pay("d", "Delta City hotel deposit", 10_000, "2027-02-01"), { kind: "same", itemIds: ["s1"] });
    const balance = decide(pay("b", "Delta City hotel balance", 38_000, "2027-06-01"), { kind: "same", itemIds: ["s1"] });
    const rec = reconcile([deposit, balance], [t]);
    expect(rec.paidBy.get("s1")).toEqual(["d", "b"]);
    expect(rec.suggestions).toEqual([]);
    expect(spend([deposit, balance], t)).toBe(48_000);
    // Before linking, a half payment is only a medium-confidence "possibly", never an alarm.
    const half = reconcile([pay("h", "Delta City hotel deposit", 24_000, "2027-02-01")], [t]).suggestions[0];
    expect(half?.confidence).toBe("medium");
  });

  it("Scenario: A refund of a stay nets correctly", () => {
    // Case F: payment linked to the stay, partial refund linked as a refund.
    const t = trip({ stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-05", 12_000)] });
    const p = decide(pay("p", "Hotel Delta City", 48_000, "2027-03-01"), { kind: "same", itemIds: ["s1"] });
    const refund = decide({ ...pay("r", "Hotel Delta City refund", 8_000, "2027-06-10"), kind: "income" }, { kind: "refund", itemIds: ["s1"] });
    const rec = reconcile([p, refund], [t]);
    expect(rec.refunds.get("s1")).toEqual(["r"]);
    expect(rec.suggestions).toEqual([]);
    expect(tripSpend(t, [p, refund], rec).totalMinor).toBe(40_000);
    expect(spend([p, refund], t)).toBe(40_000);
  });

  it("Scenario: A zero-price stay with a separate payment is counted once", () => {
    // Case H and I.
    const zero = trip({ stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-05", 0)] });
    const p = pay("p", "Hotel Delta City", 48_000, "2027-06-01");
    expect(reconcile([p], [zero]).suggestions).toEqual([]);
    expect(spend([p], zero)).toBe(48_000);
    const priced = trip({ stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-05", 12_000)] });
    expect(spend([], priced)).toBe(48_000);
  });

  it("Scenario: An event fee and a hotel in one trip are not duplicates", () => {
    // Case J: different purpose.
    const t = trip({ stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-05", 12_000)] });
    expect(purposeOf("Delta City half marathon entry race")).toBe("other");
    expect(reconcile([pay("e", "Delta City half marathon entry", 48_000, "2027-06-02", { category: "race" })], [t]).suggestions).toEqual([]);
  });

  it("Scenario: Change a relationship after import", () => {
    // Case K: decisions are fields on the payment, so they can be changed or undone at any time.
    const t = trip({ stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-05", 12_000)] });
    const p = decide(pay("p", "Hotel Delta City", 48_000, "2027-06-01"), { kind: "same", itemIds: ["s1"] });
    const undone = decide(p, { kind: "unlink" });
    expect(undone.covers).toBeUndefined();
    expect(reconcile([undone], [t]).suggestions).toHaveLength(1);   // asked again
    expect(decide(undone, { kind: "cost-only" }).relation).toBe("cost-only");
    expect(reconcile([decide(undone, { kind: "cost-only" })], [t]).suggestions).toEqual([]);
  });

  it("Scenario: Reconciliation never changes Schengen days", () => {
    const t = trip({ legs: [leg("l1", "2027-06-01", "Home → Delta", 50_000, "schengen"), leg("l2", "2027-06-10", "Delta → Home", 50_000)],
      stays: [stay("s1", "Delta City", "2027-06-01", "2027-06-10", 12_000)] });
    const p = decide(pay("p", "Delta trip package", 100_000, "2027-01-15"), { kind: "same", itemIds: ["l1", "l2", "s1"] });
    expect(reconcile([p], [t]).paidBy.size).toBe(3);
    expect(90 - remainingDays(journeyPresence([t]), "2027-06-30")).toBe(10);   // flight dates only; the January payment adds nothing
  });
});
