import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { money, parseAmount, add, sum, snapshot, type Account, type Transaction } from "@north/domain";

const accounts: Account[] = [
  { id: "chk", kind: "checking", currency: "USD", name: "Checking (synthetic)" },
  { id: "cash", kind: "cash", currency: "USD", name: "Wallet (synthetic)" },
  { id: "card", kind: "card", currency: "USD", name: "Card (synthetic)" },
];
const opening = (chk: number, cash: number, debt: number): Transaction[] => [
  { id: "o1", type: "opening-balance", date: "2027-01-01", postings: [{ accountId: "chk", amountMinor: chk }] },
  { id: "o2", type: "opening-balance", date: "2027-01-01", postings: [{ accountId: "cash", amountMinor: cash }] },
  { id: "o3", type: "opening-balance", date: "2027-01-01", postings: [{ accountId: "card", amountMinor: -debt }] },
];

describe("ledger", () => {
  it("Scenario: Reconcile a card repayment", () => {
    const before = snapshot(accounts, opening(500_000, 100_000, 80_000), "USD");
    const txns: Transaction[] = [
      ...opening(500_000, 100_000, 80_000),
      { id: "p1", type: "card-payment", date: "2027-01-05",
        postings: [{ accountId: "chk", amountMinor: -80_000 }, { accountId: "card", amountMinor: 80_000 }] },
    ];
    const after = snapshot(accounts, txns, "USD");
    expect(after.checkingMinor).toBe(420_000);
    expect(after.debtMinor).toBe(0);
    expect(before.netLiquidityMinor).toBe(520_000);
    expect(after.netLiquidityMinor).toBe(520_000);
    expect(after.newExpenseMinor).toBe(0);
  });

  it("Scenario: Charge a purchase to a card", () => {
    const base = opening(200_000, 0, 0);
    const before = snapshot(accounts, base, "USD");
    const after = snapshot(accounts, [...base,
      { id: "e1", type: "expense", date: "2027-01-03", category: "groceries",
        postings: [{ accountId: "card", amountMinor: -12_000 }] }], "USD");
    expect(after.debtMinor).toBe(12_000);
    expect(after.checkingMinor).toBe(200_000);
    expect(after.newExpenseMinor).toBe(12_000);
    expect(before.netLiquidityMinor - after.netLiquidityMinor).toBe(12_000);
  });

  it("rejects an unbalanced card payment", () => {
    expect(() => snapshot(accounts, [{ id: "x", type: "card-payment", date: "2027-01-01",
      postings: [{ accountId: "chk", amountMinor: -100 }, { accountId: "card", amountMinor: 90 }] }], "USD"))
      .toThrow(/balance/);
  });
});

describe("money", () => {
  it("Scenario: Store money as integer minor units", () => {
    const total = sum([parseAmount("0.10", "USD"), parseAmount("0.20", "USD"), parseAmount("0.30", "USD")], "USD");
    expect(total.minor).toBe(60);
    expect(Number.isInteger(total.minor)).toBe(true);
    expect(() => parseAmount("0.105", "USD")).toThrow(/decimal places/);
    expect(() => parseAmount("1.5", "JPY")).toThrow(/decimal places/);
    expect(() => money(0.1, "USD")).toThrow(/integer/);
  });

  it("addition is exact and refuses overflow (property)", () => {
    fc.assert(fc.property(fc.integer({ min: -1e12, max: 1e12 }), fc.integer({ min: -1e12, max: 1e12 }), (a, b) => {
      expect(add(money(a, "USD"), money(b, "USD")).minor).toBe(a + b);
    }));
    expect(() => add(money(Number.MAX_SAFE_INTEGER, "USD"), money(1, "USD"))).toThrow(/safe/);
    expect(() => add(money(1, "USD"), money(1, "EUR"))).toThrow(/currency/);
  });
});
