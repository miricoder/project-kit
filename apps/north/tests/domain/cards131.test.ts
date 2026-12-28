import { describe, expect, it } from "vitest";
import { cardChecks, cardLines, movePayment, nudgesDue, payNow, payTargets, paymentWindow, paymentsOn, payWhen, snapshot, type Account, type CardPayment, type Transaction } from "@north/domain";

/**
 * Slice 131 (PBI 38.4 and 38.5, deck slide 21, design A): the payment lands on its day in its window (or on Today),
 * a note comes the day before and on the day, and Paid records it (checking down, owed down) with undo.
 * Synthetic numbers only: $860 from Checking to the Travel card on 7 Jan, due 9 Jan.
 */
const accounts: Account[] = [
  { id: "chk", kind: "checking", currency: "USD", name: "Checking" },
  { id: "travel", kind: "card", currency: "USD", name: "Travel card", card: { statementMinor: 86_000, dueDay: 9, minimumMinor: 3_500 } },
];
const txns: Transaction[] = [
  { id: "ob-chk", type: "opening-balance", date: "2026-12-01", postings: [{ accountId: "chk", amountMinor: 218_000 }], status: "actual" },
  { id: "ob-travel", type: "opening-balance", date: "2026-12-01", postings: [{ accountId: "travel", amountMinor: -109_000 }], status: "actual" },
];
const plan: CardPayment = { id: "p1", cardId: "travel", fromId: "chk", amountMinor: 86_000, date: "2027-01-07", basis: "statement", status: "planned", createdAt: "2026-12-28T10:00:00Z" };
const wins = [
  { id: "rest", date: "2027-01-07", start: "2027-01-07T08:00", rest: true },
  { id: "gym", date: "2027-01-07", start: "2027-01-07T07:00", closed: true },
  { id: "admin", date: "2027-01-07", start: "2027-01-07T09:00" },
  { id: "deep", date: "2027-01-07", start: "2027-01-07T11:00" },
  { id: "next", date: "2027-01-08", start: "2027-01-08T09:00" },
];

describe("Card payment on its day (slice 131)", () => {
  it("Scenario: The payment lands on top of the first open window that day, or on Today if there is none", () => {
    expect(paymentWindow(plan, wins, "2027-01-02")).toBe("admin");
    expect(paymentWindow({ ...plan, date: "2027-01-09" }, wins, "2027-01-02")).toBeNull();
    // Still planned after its day: it shows on Today, not in a past window.
    expect(paymentsOn([plan], "2027-01-08", "2027-01-08").map((p) => p.id)).toEqual(["p1"]);
    expect(paymentWindow(plan, wins, "2027-01-08")).toBeNull();
    expect(paymentsOn([plan], "2027-01-06", "2027-01-02")).toEqual([]);
    expect(paymentsOn([{ ...plan, status: "paid" }], "2027-01-07", "2027-01-07")).toEqual([]);
    expect([payWhen("2027-01-07", "2027-01-07"), payWhen("2027-01-07", "2027-01-06"), payWhen("2027-01-07", "2027-01-08"), payWhen("2027-01-07", "2027-01-02")]).toEqual(["today", "tomorrow", "overdue", "later"]);
  });

  it("Scenario: A note comes the day before and on the day", () => {
    const targets = payTargets([plan, { ...plan, id: "old", date: "2027-01-01" }, { ...plan, id: "done", status: "paid" }], accounts, "2027-01-02");
    expect(targets).toHaveLength(1);
    const due = nudgesDue([], [], "2027-01-02T00:00", "2027-01-08T00:00", targets);
    expect(due.map((n) => [n.at, n.title])).toEqual([
      ["2027-01-06T09:00", "$ Card payment $860.00 → Travel card · tomorrow"],
      ["2027-01-07T09:00", "$ Card payment $860.00 → Travel card · today"],
    ]);
    expect(due[0]!.body).toBe("From Checking on 2027-01-07.");
    expect(due[0]!.route).toBe("#/plan");
  });

  it("Scenario: Paid records the payment, checking down and owed down, and Undo puts it back", () => {
    const r = payNow([plan], txns, "p1", "2027-01-07", "2027-01-07T10:00:00Z")!;
    expect(r.payments[0]).toMatchObject({ status: "paid", txId: "cardpay-paid-p1", paidAt: "2027-01-07T10:00:00Z" });
    const after = snapshot(accounts, r.transactions, "USD");
    expect([after.balances.chk, after.balances.travel]).toEqual([132_000, -23_000]);
    // Paid twice does nothing; the card is no longer listed in Check before its due date.
    expect(payNow(r.payments, r.transactions, "p1", "2027-01-07", "x")).toBeNull();
    const lines = cardLines(accounts, after.balances, r.payments, "2027-01-07");
    expect(lines[0]!.planned).toBeUndefined();
    expect(cardChecks(lines, r.payments, "2027-01-07")).toEqual([]);
    // Undo is the lists as they were.
    expect(snapshot(accounts, txns, "USD").balances.chk).toBe(218_000);
  });

  it("Scenario: Move date moves a planned payment and never a paid one", () => {
    expect(movePayment([plan], "p1", "2027-01-08")[0]!.date).toBe("2027-01-08");
    expect(movePayment([{ ...plan, status: "paid" }], "p1", "2027-01-08")[0]!.date).toBe("2027-01-07");
  });
});
