import { describe, expect, it } from "vitest";
import { basisAmount, cardChecks, cardLines, forecast, nextDue, plannedPaymentTxns, type Account, type CardPayment, type Transaction } from "@north/domain";

/**
 * Slice 130 (PBI 38.1 to 38.3): cards as of today, planning a card payment and the Check line.
 * Synthetic numbers only (deck slide 20): a travel card owing $1,090 with a statement of $860 due on the 9th.
 */
const accounts: Account[] = [
  { id: "chk", kind: "checking", currency: "USD", name: "Checking", card: { debitName: "Checking card" } },
  { id: "travel", kind: "card", currency: "USD", name: "Travel card", card: { statementMinor: 86_000, dueDay: 9, minimumMinor: 3_500 } },
  { id: "every", kind: "card", currency: "USD", name: "Everyday card", card: { statementMinor: 0, dueDay: 21 } },
  { id: "old", kind: "card", currency: "USD", name: "Old card" },
];
const balances = { chk: 218_000, travel: -109_000, every: -24_000, old: 0 };
const today = "2026-12-28";
const plan = (o: Partial<CardPayment> = {}): CardPayment => ({ id: "p1", cardId: "travel", fromId: "chk", amountMinor: 86_000, date: "2027-01-07", basis: "statement", status: "planned", createdAt: "2026-12-28T10:00:00Z", ...o });

describe("Cards (slice 130)", () => {
  it("Scenario: Each card says what it is, what you owe and when it's due", () => {
    expect(nextDue(9, "2026-12-28")).toBe("2027-01-09");
    expect(nextDue(31, "2027-02-03")).toBe("2027-02-28");
    expect(nextDue(28, "2026-12-28")).toBe("2026-12-28");
    const lines = cardLines(accounts, balances, [plan()], today);
    expect(lines.map((l) => [l.type, l.name, l.balanceMinor, l.statementMinor ?? null, l.due ?? null, l.minimumMinor ?? null, l.planned?.date ?? null, l.setUp])).toEqual([
      ["debit", "Checking card", 218_000, null, null, null, null, true],
      ["credit", "Travel card", 109_000, 86_000, "2027-01-09", 3_500, "2027-01-07", true],
      ["credit", "Everyday card", 24_000, 0, "2027-01-21", null, null, true],
      ["credit", "Old card", 0, null, null, null, null, false],
    ]);
    expect(lines.find((l) => l.type === "debit")?.fromName).toBe("Checking");
  });

  it("Scenario: Plan a card payment of the full amount, the statement, the minimum or your own", () => {
    const travel = cardLines(accounts, balances, [], today).find((l) => l.id === "travel")!;
    expect([basisAmount(travel, "full"), basisAmount(travel, "statement"), basisAmount(travel, "minimum"), basisAmount(travel, "own")]).toEqual([109_000, 86_000, 3_500, null]);
  });

  it("Scenario: A card due with nothing planned is listed in Check and offers a payment 2 days before", () => {
    const lines = cardLines(accounts, balances, [], today);
    // The travel card's statement is due 9 Jan: offer $860 on 7 Jan. The everyday card's statement is $0: nothing to check.
    expect(cardChecks(lines, [], today)).toEqual([{ cardId: "travel", name: "Travel card", due: "2027-01-09", offer: { amountMinor: 86_000, date: "2027-01-07", basis: "statement" } }]);
    // Planned: no check. Planned after the due date: still listed.
    expect(cardChecks(lines, [plan()], today)).toEqual([]);
    expect(cardChecks(lines, [plan({ date: "2027-01-12" })], today).map((c) => c.cardId)).toEqual(["travel"]);
    // Due tomorrow: the offer is today, never in the past.
    expect(cardChecks(lines, [], "2027-01-08")[0]!.offer.date).toBe("2027-01-08");
  });

  it("Scenario: A planned card payment counts like a bill on its date and is never paid by itself", () => {
    const opening: Transaction[] = [
      { id: "ob-chk", type: "opening-balance", date: "2026-12-01", postings: [{ accountId: "chk", amountMinor: 218_000 }], status: "actual" },
      { id: "ob-travel", type: "opening-balance", date: "2026-12-01", postings: [{ accountId: "travel", amountMinor: -109_000 }], status: "actual" },
    ];
    const extra = plannedPaymentTxns([plan(), plan({ id: "p2", status: "paid" })], accounts, "2026-12-29");
    expect(extra).toHaveLength(1);
    const f = forecast({ accounts, transactions: [...opening, ...extra], rules: [], currency: "USD", from: "2026-12-29", to: "2027-01-31", today, scenario: { id: "base", name: "Base" } as never, rates: [] });
    const on = (d: string) => f.days.find((x) => x.date === d)!;
    expect([on("2027-01-06").checkingEndMinor, on("2027-01-07").checkingEndMinor]).toEqual([218_000, 132_000]);
    expect(on("2027-01-07").debtEndMinor).toBe(23_000);
    // Not spending: a card payment moves money, it is not an expense.
    expect(f.totals.expenseMinor).toBe(0);
  });
});
