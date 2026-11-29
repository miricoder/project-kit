import { describe, expect, it } from "vitest";
import {
  forecast, occurrences, convert, addDays, epochDay, fromEpochDay, type Account, type Rule, type Transaction, type ForecastInput,
} from "@north/domain";

const accounts: Account[] = [
  { id: "chk", kind: "checking", currency: "USD", name: "Checking", reserveMinor: 100_000 },
  { id: "card", kind: "card", currency: "USD", name: "Card" },
];
const open = (chk: number): Transaction[] => [
  { id: "o", type: "opening-balance", date: "2026-12-31", postings: [{ accountId: "chk", amountMinor: chk }], status: "actual" },
];
const base = (over: Partial<ForecastInput> = {}): ForecastInput => ({
  accounts, transactions: open(1_000_000), rules: [], currency: "USD",
  from: "2027-01-01", to: "2027-12-31", today: "2027-01-01", scenario: { name: "base" }, rates: [], ...over,
});

describe("forecast", () => {
  it("Scenario: Forecast arbitrary periods", () => {
    const rules: Rule[] = [
      { id: "pay", kind: "income", amountMinor: 300_000, currency: "USD", accountId: "chk", schedule: { type: "monthly", day: 15 }, certainty: "committed" },
      { id: "rent", kind: "expense", amountMinor: 120_000, currency: "USD", accountId: "chk", schedule: { type: "monthly", day: 31 }, certainty: "committed" },
    ];
    const txns: Transaction[] = [...open(1_000_000),
      { id: "a1", type: "expense", date: "2027-01-02", postings: [{ accountId: "chk", amountMinor: -5_000 }], status: "actual" }];
    for (const [from, to, today] of [["2027-01-01", "2027-09-30", "2027-01-10"], ["2027-02-10", "2027-08-20", "2027-01-10"]] as const) {
      for (const daily of [2_000, 3_500]) {
        const f = forecast(base({ rules, transactions: txns, from, to, today, scenario: { name: "s", dailyLivingMinor: daily } }));
        const sumDays = (k: "incomeMinor" | "expenseMinor") => f.days.reduce((s, d) => s + d[k], 0);
        const sumP = (ps: typeof f.months, k: "incomeMinor" | "expenseMinor") => ps.reduce((s, p) => s + p[k], 0);
        expect(sumP(f.months, "expenseMinor")).toBe(sumDays("expenseMinor"));
        expect(sumP(f.quarters, "expenseMinor")).toBe(sumDays("expenseMinor"));
        expect(sumP(f.quarters, "incomeMinor")).toBe(sumDays("incomeMinor"));
        expect(f.totals.expenseMinor).toBe(sumDays("expenseMinor"));
        expect(f.days.length).toBe(epochDay(to) - epochDay(from) + 1);
        // closing balance = opening + income - expense
        expect(f.days.at(-1)!.checkingEndMinor).toBe(f.openingCheckingMinor + sumDays("incomeMinor") - sumDays("expenseMinor"));
        // partial periods are labelled
        expect(f.quarters[0]!.partial).toBe(from !== "2027-01-01");
      }
      const f = forecast(base({ rules, transactions: txns, from, to, today }));
      for (const d of f.days) {
        if (d.date <= today) expect(d.projectedExpenseMinor).toBe(0);
        else expect(d.actualExpenseMinor).toBe(0);
      }
    }
    const jan = forecast(base({ rules, transactions: txns, today: "2027-01-10" })).days.find((d) => d.date === "2027-01-02")!;
    expect(jan.actualExpenseMinor).toBe(5_000);
  });

  it("Scenario: Forecast only the unfulfilled remainder of a commitment", () => {
    const rules: Rule[] = [{ id: "rent", kind: "expense", amountMinor: 60_000, currency: "USD", accountId: "chk", schedule: { type: "monthly", day: 1 }, certainty: "committed" }];
    const paid = (amt: number): Transaction => ({ id: "r3", type: "expense", date: "2027-03-01", matchedCommitmentId: "rent",
      postings: [{ accountId: "chk", amountMinor: -amt }], status: "actual" });
    const march = (amt: number) => forecast(base({ rules, transactions: [...open(1_000_000), paid(amt)], from: "2027-03-01", to: "2027-03-31", today: "2027-03-02" })).months[0]!;
    const full = march(60_000);
    expect(full.expenseMinor).toBe(60_000);
    expect(full.projectedExpenseMinor).toBe(0);
    const partial = march(40_000);
    expect(partial.actualExpenseMinor).toBe(40_000);
    expect(partial.projectedExpenseMinor).toBe(20_000);
    expect(partial.expenseMinor).toBe(60_000);
  });

  it("Scenario: Schedule a three-paycheck month", () => {
    const pay: Rule = { id: "pay", kind: "income", amountMinor: 200_000, currency: "USD", accountId: "chk", schedule: { type: "every-n-days", anchor: "2027-01-01", interval: 14 }, certainty: "committed" };
    const f = forecast(base({ rules: [pay], today: "2026-12-31" }));
    const three = f.months.filter((m) => m.incomeMinor === 600_000).map((m) => m.label);
    expect(three).toEqual(["2027-01", "2027-07", "2027-12"]);
    for (const q of f.quarters) {
      const daily = f.days.filter((d) => d.date >= q.from && d.date <= q.to).reduce((s, d) => s + d.incomeMinor, 0);
      expect(q.incomeMinor).toBe(daily);
    }
    expect(occurrences(pay, "2027-01-01", "2027-12-31")).toHaveLength(27);
  });

  it("Scenario: Report a funding gap instead of a negative balance", () => {
    const rules: Rule[] = [{ id: "big", kind: "expense", amountMinor: 90_000, currency: "USD", accountId: "chk", schedule: { type: "once", date: "2027-01-08" }, certainty: "committed" }];
    const f = forecast(base({ rules, transactions: open(30_000), from: "2027-01-01", to: "2027-01-31", today: "2027-01-01" }));
    expect(f.reserveBreach).toEqual({ accountId: "chk", date: "2027-01-01", reserveMinor: 100_000 });
    expect(f.fundingGap).toEqual({ date: "2027-01-08", amountMinor: 60_000, label: "funding gap" });
    expect(f.days.find((d) => d.date === "2027-01-08")!.checkingEndMinor).toBe(-60_000);
  });

  it("Scenario: Convert currency with a dated rate", () => {
    const rates = [{ base: "EUR", quote: "USD", rate: "1.0850", date: "2027-01-01", source: "ECB reference (synthetic)" }];
    const c = convert({ minor: 10_000, currency: "EUR" }, "USD", rates, { today: "2027-01-11", offline: true });
    expect(c.money).toEqual({ minor: 10_850, currency: "USD" });
    expect(c.rateDate).toBe("2027-01-01");
    expect(c.source).toMatch(/ECB/);
    expect(c.stale).toBe(true);
    expect(c.label).toMatch(/stale.*2027-01-01/i);
    const fresh = convert({ minor: 10_000, currency: "EUR" }, "USD", [{ ...rates[0]!, date: "2027-01-11" }], { today: "2027-01-11", offline: false });
    expect(fresh.stale).toBe(false);
    expect(() => convert({ minor: 1, currency: "GBP" }, "USD", rates, { today: "2027-01-11", offline: true })).toThrow(/no rate/);
    // forecast surfaces the stale conversion rather than hiding it
    const f = forecast(base({ rates, today: "2027-01-11", offline: true, from: "2027-01-11", to: "2027-01-31",
      rules: [{ id: "eur", kind: "expense", amountMinor: 10_000, currency: "EUR", accountId: "chk", schedule: { type: "once", date: "2027-01-20" }, certainty: "estimate" }] }));
    expect(f.totals.expenseMinor).toBe(10_850);
    expect(f.fx).toEqual([expect.objectContaining({ ruleId: "eur", stale: true, rateDate: "2027-01-01" })]);
  });

  it("plain dates survive DST and leap years", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-13", 2)).toBe("2027-03-15");
    expect(fromEpochDay(epochDay("2027-11-07"))).toBe("2027-11-07");
    expect(epochDay("2028-03-01") - epochDay("2028-02-01")).toBe(29);
  });

  it("reports per-day rates including surplus per hour", () => {
    const f = forecast(base({ from: "2027-01-01", to: "2027-01-10", today: "2026-12-31",
      rules: [{ id: "i", kind: "income", amountMinor: 48_000, currency: "USD", accountId: "chk", schedule: { type: "daily" }, certainty: "committed" }],
      scenario: { name: "s", dailyLivingMinor: 24_000 } }));
    expect(f.totals.incomePerDayMinor).toBe(48_000);
    expect(f.totals.costPerDayMinor).toBe(24_000);
    expect(f.totals.surplusPerDayMinor).toBe(24_000);
    expect(f.totals.surplusPerHourMinor).toBe(1_000);
  });
});
