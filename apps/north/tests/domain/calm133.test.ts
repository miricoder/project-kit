import { describe, expect, it } from "vitest";
import { moneyCalm, type Account, type CardPayment, type MoneyInput, type Rule, type Transaction } from "@north/domain";

/**
 * Slice 133 (PBI 8, deck slide 16, dashboard A "Calm: one answer first"): safe to spend today, this month against
 * the plan, the next bill on the day it's paid, and what needs a check. Synthetic numbers only.
 */
const accounts: Account[] = [
  { id: "chk", kind: "checking", currency: "USD", name: "Checking" },
  { id: "sav", kind: "savings", currency: "USD", name: "Savings" },
  { id: "travel", kind: "card", currency: "USD", name: "Travel card", card: { statementMinor: 86_000, dueDay: 9, minimumMinor: 3_500 } },
];
const tx = (id: string, date: string, accountId: string, amountMinor: number, type: Transaction["type"], extra: Partial<Transaction> = {}): Transaction =>
  ({ id, type, date, status: "actual", postings: [{ accountId, amountMinor }], ...extra }) as Transaction;
const rule = (o: Partial<Rule> & Pick<Rule, "id" | "kind" | "amountMinor" | "schedule">): Rule => ({ currency: "USD", accountId: "chk", certainty: "committed", ...o }) as Rule;
const input: MoneyInput = {
  currency: "USD", today: "2027-04-10", livingPerDayMinor: 2_000,
  transactions: [
    tx("ob-chk", "2027-03-01", "chk", 200_000, "opening-balance"),
    tx("ob-sav", "2027-03-01", "sav", 150_000, "opening-balance"),
    tx("ob-card", "2027-03-01", "travel", -86_000, "opening-balance"),
    tx("g1", "2027-04-03", "chk", -4_000, "expense", { payee: "Grocer", category: "groceries" }),
    tx("chk-in", "2027-04-08", "chk", 0, "transfer"),
  ],
  rules: [
    rule({ id: "pay", kind: "income", amountMinor: 310_000, schedule: { type: "monthly", day: 26 }, name: "Salary" }),
    rule({ id: "gig", kind: "income", amountMinor: 50_000, schedule: { type: "once", date: "2027-04-12" }, name: "Maybe gig", certainty: "optional" }),
    rule({ id: "rent", kind: "expense", amountMinor: 120_000, schedule: { type: "monthly", day: 15 }, name: "Rent", category: "rent" }),
    rule({ id: "phone", kind: "expense", amountMinor: 4_500, schedule: { type: "monthly", day: 20 }, name: "Phone", category: "phone" }),
  ],
};

describe("Money dashboard A (slice 133)", () => {
  it("Scenario: Safe to spend today is cash less the bills due before payday, over the days left", () => {
    const c = moneyCalm({ input, accounts });
    // $1,960 cash; rent $1,200 and phone $45 before payday (26 Apr); 16 days from 10 to 25 Apr. The maybe gig is not a payday.
    expect(c.safe).toEqual({ state: "ok", cashMinor: 196_000, billsMinor: 124_500, until: "2027-04-25", payday: true, days: 16, perDayMinor: 4_468,
      // Slice 145: the sum behind it, each balance with the date of its latest record.
      cash: [{ id: "chk", name: "Checking", amountMinor: 196_000, asOf: "2027-04-08" }],
      bills: [{ name: "Rent", amountMinor: 120_000, date: "2027-04-15" }, { name: "Phone", amountMinor: 4_500, date: "2027-04-20" }] });
    const planned: CardPayment = { id: "p", cardId: "travel", fromId: "chk", amountMinor: 86_000, date: "2027-05-07", basis: "statement", status: "planned", createdAt: "2027-04-10T08:00:00Z" };
    expect(moneyCalm({ input, accounts, payments: [{ ...planned, date: "2027-04-20" }] }).safe).toMatchObject({ billsMinor: 210_500, perDayMinor: -907 });
    expect(moneyCalm({ input, accounts: accounts.filter((a) => a.kind !== "checking") }).safe).toEqual({ state: "unknown" });
  });
  it("Scenario: This month compares what you planned to spend so far with everyday spending", () => {
    expect(moneyCalm({ input, accounts, limit: { limits: [{ from: "2027-01-01", minor: 3_000 }] } }).pace).toEqual({ plannedMinor: 30_000, spentMinor: 4_000, aheadMinor: 26_000 });
    expect(moneyCalm({ input, accounts }).pace).toEqual({ plannedMinor: 20_000, spentMinor: 4_000, aheadMinor: 16_000 });
    expect(moneyCalm({ input: { ...input, livingPerDayMinor: 0 }, accounts }).pace).toBeNull();
  });
  it("Scenario: The next bill shows on the day it is paid, and where from", () => {
    expect(moneyCalm({ input, accounts }).next).toEqual({ name: "Rent", amountMinor: 120_000, date: "2027-04-15", from: "Checking" });
  });
  it("Scenario: Check lists a balance older than two weeks and a card due with nothing planned", () => {
    const c = moneyCalm({ input, accounts });
    expect(c.checks.map((x) => x.kind === "stale" ? `${x.name} ${x.ageDays}` : `${x.name} ${x.due}`)).toEqual(["Savings 40", "Travel card 2027-05-09"]);
    const planned: CardPayment = { id: "p", cardId: "travel", fromId: "chk", amountMinor: 86_000, date: "2027-05-07", basis: "statement", status: "planned", createdAt: "2027-04-10T08:00:00Z" };
    expect(moneyCalm({ input, accounts, payments: [planned] }).checks.map((x) => x.kind)).toEqual(["stale"]);
  });
});
