import { describe, expect, it } from "vitest";
import { fromRecords, toRecords } from "@north/storage";
import { classOf, incomeStreams, moneyNeeds, moneyPeriod, pastNowNext, streamRule, takeHome, tierOf, yearBounds, yearlyOf, type MoneyInput, type Rule, type Transaction } from "@north/domain";

// SYNTHETIC data only: invented amounts and names.
const today = "2027-12-10";
const rule = (id: string, kind: "income" | "expense", amountMinor: number, schedule: Rule["schedule"], extra: Partial<Rule> = {}): Rule =>
  ({ id, kind, amountMinor, currency: "USD", accountId: "chk", schedule, certainty: "committed", ...extra });
const pay = rule("pay", "income", 200_000, { type: "every-n-days", anchor: "2027-01-08", interval: 14 }, { name: "Paycheck", category: "income" });
const rent = rule("rent", "expense", 150_000, { type: "monthly", day: 1 }, { name: "Rent", category: "housing" });
const phone = rule("phone", "expense", 5_000, { type: "monthly", day: 5 }, { name: "Phone plan", category: "phone" });
const app = rule("app", "expense", 1_000, { type: "monthly", day: 9 }, { name: "Music app", category: "subscription" });
const tax = rule("tax", "expense", 90_000, { type: "once", date: "2027-12-20" }, { name: "Car tax", category: "tax" });
const race = rule("race", "expense", 30_000, { type: "once", date: "2028-02-04" }, { name: "Sand race entry", category: "race", linkedTripId: "t1" });
const flight = rule("fl", "expense", 40_000, { type: "once", date: "2028-02-03" }, { name: "Sand race flight", category: "airfare", linkedTripId: "t1" });
const maybe = rule("mb", "expense", 120_000, { type: "once", date: "2028-03-11" }, { name: "Maybe race", category: "race", linkedTripId: "t2", certainty: "optional" });
const hotel: Transaction = { id: "x1", type: "expense", date: "2027-06-02", payee: "Lake Hotel", category: "lodging", postings: [{ accountId: "card", amountMinor: -60_000 }] };
const input = (rules: Rule[], extra: Partial<MoneyInput> = {}): MoneyInput =>
  ({ rules, transactions: [hotel], currency: "USD", today, livingPerDayMinor: 5_000, tripNames: { t1: "Sand race", t2: "Maybe race" }, ...extra });

describe("Compass money story (slice 80)", () => {
  it("Scenario: The money story says what you keep this year", () => {
    const y = moneyPeriod(input([pay, rent, phone, app, tax]), ...yearBounds(2027));
    // 26 paydays from Jan 8 (every 14 days): 26 × $2,000; living only after today (21 days).
    expect(y.incomeMinor).toBe(26 * 200_000);
    expect(y.spendMinor).toBe(12 * 150_000 + 12 * 5_000 + 12 * 1_000 + 90_000 + 60_000 + 21 * 5_000);
    expect(y.keptMinor).toBe(y.incomeMinor - y.spendMinor);
    expect(y.keptPerDayMinor).toBe(Math.round(y.keptMinor / 365));
    expect(y.classes.map((c) => c.cls)).toEqual(["Rent & home", "Day-to-day", "Taxes", "Trips & events", "Phone & data", "Subscriptions"]);
    expect(y.classes[0]!.tier).toBe("most");
    expect(y.classes.at(-1)!.tier).toBe("least");
    // An optional trip is never in the total; it is listed as maybe.
    const next = moneyPeriod(input([pay, race, flight, maybe]), ...yearBounds(2028));
    expect(next.maybeMinor).toBe(120_000);
    expect(next.maybe[0]!.name).toBe("Maybe race");
    expect(next.classes.find((c) => c.cls === "Trips & events")!.groups[0]).toEqual({ name: "Sand race", amountMinor: 70_000, first: "2028-02-03" });
  });

  it("Scenario: Income streams show their type and every rate", () => {
    const s = incomeStreams([pay, rent], [{ id: "a", ruleId: "pay", type: "W-2" }], today);
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0]!.type).toBe("W-2");
    // A normal year is 26 two-weekly pays even when the calendar year has 27.
    expect(yearlyOf(pay)).toBe(26 * 200_000);
    expect(s.rows[0]!.rates).toEqual({ year: 5_200_000, month: 433_333, week: 100_000, day: 14_247, hour: 2_500 });
    // A side hustle paid by the hour, before tax, adds a weekly rule of its take-home pay.
    const entry = { amountMinor: 4_000, per: "hour" as const, hoursPerWeek: 10, tax: "before" as const, setAsidePct: 30 };
    expect(takeHome(entry)).toBe(2_800);
    const side = streamRule({ id: "s1", name: "Tutoring", entry, start: "2027-12-13", accountId: "chk", currency: "USD" });
    expect(side).toMatchObject({ id: "inc:s1", kind: "income", amountMinor: 28_000, schedule: { type: "every-n-days", interval: 7 }, certainty: "estimate" });
    const both = incomeStreams([pay, side], [{ id: "a", ruleId: "pay", type: "W-2" }, { id: "s1", ruleId: "inc:s1", type: "Side hustle", entered: entry }], today);
    expect(both.rows.map((r) => r.type)).toEqual(["W-2", "Side hustle"]);
    expect(both.rows[1]!.rates.hour).toBe(2_800);
    expect(both.total.year).toBe(5_200_000 + 28_000 * 52);
    expect(() => streamRule({ id: "z", name: "x", entry: { ...entry, amountMinor: 0 }, start: today, accountId: "chk", currency: "USD" })).toThrow(/above zero/);
  });

  it("Scenario: Spending past, now and next", () => {
    const p = pastNowNext(input([pay, rent, tax, race, flight, maybe]));
    expect(p.past.to).toBe(today);
    expect(p.now!.from).toBe("2027-12-11");
    expect(p.now!.spendMinor).toBe(90_000 + 21 * 5_000);   // car tax and living to Dec 31
    expect(p.next.from).toBe("2028-01-01");
    expect(p.trips[0]).toMatchObject({ name: "Sand race", first: "2028-02-03", amountMinor: 70_000, optional: false });
    expect(p.trips[1]).toMatchObject({ name: "Maybe race", optional: true });
    const needs = moneyNeeds({ checkingMinor: 300_000, reserveMinor: 500_000, rules: [tax, race], today });
    expect(needs).toEqual([{ kind: "reserve", text: "Checking is under your reserve", amountMinor: 200_000 },
      { kind: "due", text: "Car tax", amountMinor: 90_000, date: "2027-12-20" }]);
  });

  it("classes and tiers", () => {
    expect(classOf({ category: "vehicle", name: "Lease" })).toBe("Car");
    expect(classOf({ category: "living", name: "Trip living", linkedTripId: "t" })).toBe("Trips & events");
    expect(classOf({ category: "living" })).toBe("Day-to-day");
    expect(classOf({ category: "utilities", name: "Phone plan" })).toBe("Phone & data");
    expect(classOf({ category: "utilities", name: "Power" })).toBe("Rent & home");
    expect(classOf({ category: "tax", name: "Car tax" })).toBe("Taxes");
    expect(classOf({ category: "connectivity" })).toBe("Phone & data");
    expect(classOf({ category: "refund", name: "Hotel refund" })).toBe("Trips & events");
    expect(classOf({ id: "window:w:food", category: "food" })).toBe("Trips & events");
    expect([tierOf(0.2), tierOf(0.05), tierOf(0.01)]).toEqual(["most", "medium", "least"]);
  });

  it("income stream labels survive the encrypted store, even in a build that does not list them", () => {
    const doc = { schemaVersion: 1, rules: [pay], incomeStreams: [{ id: "a", ruleId: "pay", type: "W-2" }] };
    expect(fromRecords(toRecords(doc), ["rules", "incomeStreams"])).toEqual(doc);
    expect(fromRecords(toRecords(doc), ["rules"])).toEqual(doc);   // used to throw: Cannot read properties of undefined (reading 'push')
  });
});
