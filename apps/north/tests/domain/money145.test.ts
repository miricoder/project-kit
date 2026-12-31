import { describe, expect, it } from "vitest";
import { balanceAsOf, moneyCalm, type Account, type CardPayment, type MoneyInput, type Rule, type Transaction } from "@north/domain";

/**
 * Slice 145 (asks review step 2, owner 2026-12-31 "Add 3 lines on top"): the numbers behind Left today,
 * Until payday and Watch. Each balance carries the date of its latest record; an account with none is unknown.
 * Synthetic numbers only.
 */
const accounts: Account[] = [
  { id: "chk", kind: "checking", currency: "USD", name: "Demo Checking" },
  { id: "wallet", kind: "cash", currency: "USD", name: "Demo Wallet" },
  { id: "card", kind: "card", currency: "USD", name: "Demo Card", card: { statementMinor: 25_000, dueDay: 4 } },
];
const tx = (id: string, date: string, accountId: string, amountMinor: number, type: Transaction["type"], extra: Partial<Transaction> = {}): Transaction =>
  ({ id, type, date, status: "actual", postings: [{ accountId, amountMinor }], ...extra }) as Transaction;
const rule = (o: Partial<Rule> & Pick<Rule, "id" | "kind" | "amountMinor" | "schedule">): Rule => ({ currency: "USD", accountId: "chk", certainty: "committed", ...o }) as Rule;
const input: MoneyInput = {
  currency: "USD", today: "2027-12-28", livingPerDayMinor: 0,
  transactions: [
    tx("ob-chk", "2027-12-21", "chk", 340_000, "opening-balance"),
    tx("ob-card", "2027-12-01", "card", -25_000, "opening-balance"),
    tx("later", "2027-12-30", "chk", -9_900, "expense", { payee: "Not yet" }),
    tx("proj", "2027-12-27", "chk", -100, "expense", { status: "projected" }),
  ],
  rules: [
    rule({ id: "pay", kind: "income", amountMinor: 300_000, schedule: { type: "monthly", day: 1 }, name: "Pay" }),
    rule({ id: "rent", kind: "expense", amountMinor: 180_000, schedule: { type: "monthly", day: 31 }, name: "Rent" }),
    rule({ id: "gym", kind: "expense", amountMinor: 3_900, schedule: { type: "monthly", day: 29 }, name: "Gym" }),
    rule({ id: "maybe", kind: "expense", amountMinor: 50_000, schedule: { type: "monthly", day: 30 }, name: "Maybe", certainty: "optional" }),
  ],
};

describe("slice 145: three answers on top of Money", () => {
  it("Scenario: Until payday is cash as of its date less each bill due before payday, and tapping shows the sum", () => {
    const c = moneyCalm({ input, accounts });
    expect(c.safe.state).toBe("ok");
    if (c.safe.state !== "ok") return;
    // Payday Jan 1, so the sum runs to Dec 31: $3,400 as of Dec 21, less the gym (Dec 29) and rent (Dec 31). The maybe bill is not counted.
    expect(c.safe.until).toBe("2027-12-31");
    expect(c.safe.payday).toBe(true);
    expect(c.safe.cash).toEqual([
      { id: "chk", name: "Demo Checking", amountMinor: 340_000, asOf: "2027-12-21" },
      { id: "wallet", name: "Demo Wallet", amountMinor: 0, asOf: null },
    ]);
    expect(c.safe.bills).toEqual([{ name: "Gym", amountMinor: 3_900, date: "2027-12-29" }, { name: "Rent", amountMinor: 180_000, date: "2027-12-31" }]);
    expect(c.safe.cashMinor - c.safe.billsMinor).toBe(156_100);
    expect(c.safe.bills.reduce((s, b) => s + b.amountMinor, 0)).toBe(c.safe.billsMinor);
    // A planned card payment is one more line in the sum, named for its card.
    const p: CardPayment = { id: "p", cardId: "card", fromId: "chk", amountMinor: 25_000, date: "2027-12-30", basis: "statement", status: "planned", createdAt: "2027-12-28T08:00:00Z" };
    const withPay = moneyCalm({ input, accounts, payments: [p] }).safe;
    expect(withPay.state === "ok" && withPay.bills.map((b) => `${b.name} ${b.date}`)).toEqual(["Gym 2027-12-29", "Demo Card payment 2027-12-30", "Rent 2027-12-31"]);
    expect(withPay.state === "ok" && withPay.bills.reduce((s, b) => s + b.amountMinor, 0)).toBe(withPay.state === "ok" && withPay.billsMinor);
  });
  it("Scenario: Each balance says how old it is, and one with no record is unknown, never $0", () => {
    // The latest real record up to today; a projected row and one after today don't count.
    expect(balanceAsOf(accounts, input.transactions, input.today)).toEqual({ chk: "2027-12-21", wallet: null, card: "2027-12-01" });
    const later = [...input.transactions, tx("t", "2027-12-26", "chk", -1_000, "expense"), tx("c", "2027-12-27", "card", -500, "expense")];
    expect(balanceAsOf(accounts, later, input.today)).toEqual({ chk: "2027-12-26", wallet: null, card: "2027-12-27" });
    // No checking record at all: every cash balance is unknown, so Until payday shows "—", not $0.
    const none = moneyCalm({ input: { ...input, transactions: [] }, accounts });
    expect(none.safe.state === "ok" && none.safe.cash.every((c) => c.asOf === null)).toBe(true);
    expect(moneyCalm({ input, accounts: accounts.filter((a) => a.kind !== "checking") }).safe).toEqual({ state: "unknown" });
  });
});
