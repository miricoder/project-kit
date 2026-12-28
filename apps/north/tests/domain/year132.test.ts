import { describe, expect, it } from "vitest";
import { yearView, type MoneyInput, type Rule, type Transaction, type Trip } from "@north/domain";

/**
 * Slice 132 (PBI 39.2 and 39.3, deck slide 23, "Both: past solid, ahead faded"): your year month by month,
 * everyday, bills and trips kept apart; a tapped month names what changed most; trips listed with days and a day rate.
 * Synthetic numbers only.
 */
const rule = (o: Partial<Rule> & Pick<Rule, "id" | "kind" | "amountMinor" | "schedule">): Rule =>
  ({ currency: "USD", accountId: "chk", certainty: "committed", ...o }) as Rule;
const spend = (id: string, date: string, amountMinor: number, payee: string, category: string): Transaction =>
  ({ id, type: "expense", date, payee, category, status: "actual", postings: [{ accountId: "chk", amountMinor: -amountMinor }] }) as Transaction;
const trip: Trip = { id: "t1", name: "Spring trip", status: "booked", optional: false, party: 1, currency: "USD",
  legs: [{ id: "l1", date: "2027-03-10", fromZone: "non-schengen", toZone: "schengen", fareMinor: 0, pricing: "quote" }],
  stays: [{ id: "s1", city: "Lisbon", zone: "schengen", checkIn: "2027-03-10", checkOut: "2027-03-18", nightlyMinor: 0 }] } as Trip;
const input: MoneyInput = {
  currency: "USD", today: "2027-04-01", livingPerDayMinor: 0, tripNames: { t1: "Spring trip" },
  rules: [
    rule({ id: "phone", kind: "expense", amountMinor: 4_500, schedule: { type: "monthly", day: 20 }, name: "Phone", category: "Phone" }),
    rule({ id: "pay", kind: "income", amountMinor: 310_000, schedule: { type: "monthly", day: 1 }, name: "Salary" }),
    rule({ id: "trip", kind: "expense", amountMinor: 142_000, schedule: { type: "once", date: "2027-03-10" }, name: "Spring trip · stay", linkedTripId: "t1" }),
    rule({ id: "maybe", kind: "expense", amountMinor: 99_000, schedule: { type: "once", date: "2027-06-05" }, name: "Maybe a course", certainty: "optional" }),
  ],
  transactions: [spend("g1", "2027-02-12", 30_000, "Eating out", "dining"), spend("g2", "2027-03-14", 44_000, "Eating out", "dining")],
};

describe("Your year (slice 132)", () => {
  it("Scenario: The year shows twelve months back solid and six ahead faded", () => {
    const v = yearView(input, [trip]);
    expect(v.months).toHaveLength(18);
    expect(v.months[0]!.key).toBe("2026-05");
    expect(v.months.filter((m) => m.kind === "past")).toHaveLength(11);
    expect(v.months.find((m) => m.kind === "now")!.key).toBe("2027-04");
    expect(v.months.filter((m) => m.kind === "ahead").map((m) => m.key)).toEqual(["2027-05", "2027-06", "2027-07", "2027-08", "2027-09", "2027-10"]);
  });
  it("Scenario: Everyday, bills and trips are kept apart in each month", () => {
    const march = yearView(input, [trip]).months.find((m) => m.key === "2027-03")!;
    expect(march.everydayMinor).toBe(44_000);
    expect(march.billsMinor).toBe(4_500);
    expect(march.tripsMinor).toBe(142_000);
    expect(march.incomeMinor).toBe(310_000);
    expect(march.biggestChange).toEqual({ name: "Eating out", deltaMinor: 14_000 });
  });
  it("Scenario: Months before your first record stay empty", () => {
    const v = yearView(input, [trip]);
    const jan = v.months.find((m) => m.key === "2027-01")!;
    expect(jan.empty).toBe(true);
    expect(jan.billsMinor + jan.incomeMinor).toBe(0);
    const feb = v.months.find((m) => m.key === "2027-02")!;
    expect(feb.empty).toBeUndefined();
    expect([feb.everydayMinor, feb.billsMinor, feb.incomeMinor]).toEqual([30_000, 4_500, 0]);
  });
  it("Scenario: Maybe-money ahead is never counted", () => {
    const june = yearView(input, [trip]).months.find((m) => m.key === "2027-06")!;
    expect(june.billsMinor + june.everydayMinor + june.tripsMinor).toBe(4_500);
  });
  it("Scenario: Trips are listed apart with their days and cost a day", () => {
    const v = yearView(input, [trip]);
    expect(v.trips).toEqual([{ name: "Spring trip", from: "2027-03-10", to: "2027-03-18", days: 9, totalMinor: 142_000, perDayMinor: 15_778, ahead: false }]);
    expect(v.past.tripsMinor).toBe(142_000);
    expect(v.past.netMinor).toBe(v.past.inMinor - v.past.outMinor);
  });
});
