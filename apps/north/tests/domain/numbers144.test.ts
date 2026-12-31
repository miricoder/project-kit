import { describe, expect, it } from "vitest";
import {
  incomeOf, expenseOf, moneyView, recordsSince, snapshot, stayPaidByTransactions, tripRules, yearView,
  type Account, type MoneyInput, type Rule, type Transaction, type Trip,
} from "@north/domain";

// Synthetic only (slice 144): made-up accounts, payments and a made-up trip.
const accounts: Account[] = [
  { id: "chk", kind: "checking", currency: "USD", name: "Demo Checking" },
  { id: "card", kind: "card", currency: "USD", name: "Demo Card" },
];
const tx = (id: string, date: string, accountId: string, amountMinor: number, type: Transaction["type"], extra: Partial<Transaction> = {}): Transaction =>
  ({ id, type, date, postings: [{ accountId, amountMinor }], status: "actual", ...extra });
const opening = (id: string, date: string, accountId: string, amountMinor: number) => tx(id, date, accountId, amountMinor, "opening-balance");

describe("slice 144: Money's numbers count each amount once", () => {
  it("Scenario: A balance entered on a date already holds what was paid before it", () => {
    const txns = [
      opening("ob-card", "2027-03-01", "card", -30000),                                   // $300 owed on Mar 1
      tx("t1", "2027-02-20", "card", -5000, "expense", { payee: "Sample Hotel" }),         // before Mar 1: already in the $300
      tx("t2", "2027-03-01", "card", -1000, "expense", { payee: "Example Cafe" }),         // on the day: counts
      tx("t3", "2027-03-05", "card", -2000, "expense", { payee: "Example Grocer" }),       // after: counts
      opening("ob-chk", "2027-03-01", "chk", 100000),
    ];
    const s = snapshot(accounts, txns, "USD");
    expect(s.balances).toEqual({ chk: 100000, card: -33000 });
    expect(s.debtMinor).toBe(33000);
    // Spending is still spending: only the balance ignores what came before it.
    expect(s.newExpenseMinor).toBe(8000);
    // A newer balance replaces an older one, and only payments from its date count.
    const later = [...txns, opening("ob-card-2", "2027-03-10", "card", -10000), tx("t4", "2027-03-12", "card", -500, "expense")];
    expect(snapshot(accounts, later, "USD").balances.card).toBe(-10500);
    // An account with no balance entered keeps adding everything, as before.
    expect(snapshot(accounts, [tx("a", "2027-01-01", "chk", 500, "income"), tx("b", "2027-02-01", "chk", -200, "expense")], "USD").balances.chk).toBe(300);
  });

  it("Scenario: The year starts at my first record on both year screens, and a refund is less spending, not income", () => {
    const refund = tx("r", "2027-03-12", "card", 3000, "income", { payee: "Sample Town Airbnb refund", category: "refund" });
    expect([incomeOf(refund), expenseOf(refund)]).toEqual([0, -3000]);
    expect(incomeOf(tx("p", "2027-03-12", "chk", 3000, "income", { category: "salary" }))).toBe(3000);

    const rules: Rule[] = [
      { id: "pay", kind: "income", amountMinor: 100000, currency: "USD", accountId: "chk", schedule: { type: "every-n-days", anchor: "2027-03-05", interval: 14 }, certainty: "committed", name: "Net pay", effectiveFrom: "2027-03-05" },
      { id: "phone", kind: "expense", amountMinor: 5000, currency: "USD", accountId: "chk", schedule: { type: "monthly", day: 1 }, certainty: "committed", name: "Phone plan", category: "phone", effectiveFrom: "2026-06-01" },
    ];
    const input: MoneyInput = { rules, currency: "USD", today: "2027-03-31", livingPerDayMinor: 0,
      transactions: [tx("a", "2027-02-10", "card", -20000, "expense", { payee: "Sample Town Airbnb", category: "lodging" }), refund] };
    expect(recordsSince(input)).toBe("2027-02-10");
    const v = moneyView({ input, items: [], windows: [], limit: undefined, span: "year" });
    expect(v.from).toBe("2027-02-10");
    // 22 paychecks from Mar 5; the phone bill from Mar 1 (Jan 1 and Feb 1 are before the first record); the trip less its refund.
    expect(v.incomeMinor).toBe(22 * 100000);
    expect(v.ofMinor).toBe(10 * 5000 + 20000 - 3000);
    expect(v.keptMinor).toBe(2200000 - 67000);
    // Your year (the import's figure) agrees month for month.
    const y = yearView(input, [], 12, 0);
    const months = y.months.filter((m) => !m.empty);
    expect(months[0]!.key).toBe("2027-02");
    expect(y.past.inMinor).toBe(2 * 100000);
    expect(y.past.netMinor).toBe(2 * 100000 - sumThrough(v, "2027-03-31"));
  });

  it("Scenario: A stay paid by payments that add up to its price is counted once", () => {
    const trip: Trip = { id: "trip", name: "Spring trip", status: "booked", optional: false, party: 1, currency: "USD", legs: [], stays: [
      { id: "s1", city: "Sample Town", zone: "non-schengen", checkIn: "2027-03-10", checkOut: "2027-03-14", nightlyMinor: 5000 },   // 4 nights, $200
      { id: "s2", city: "Example City", zone: "non-schengen", checkIn: "2027-03-14", checkOut: "2027-03-16", nightlyMinor: 4000 },  // 2 nights, $80
    ] };
    const txns = [
      tx("d1", "2027-02-10", "card", -12000, "expense", { payee: "Sample Town Airbnb deposit", category: "lodging" }),
      tx("d2", "2027-03-01", "card", -8000, "expense", { payee: "Sample Town Airbnb", category: "lodging" }),
      tx("x", "2027-03-15", "card", -5000, "expense", { payee: "Example City hotel", category: "lodging" }),     // $50, not the $80 stay
      tx("g", "2027-03-11", "card", -20000, "expense", { payee: "Sample Town market", category: "groceries" }), // not lodging
    ];
    const paid = stayPaidByTransactions([trip], txns);
    expect([...paid]).toEqual([["s1", ["d1", "d2"]]]);
    // The paid stay adds no cost of its own; the other stay keeps its price, as no payments add up to it.
    const costs = tripRules(trip, "chk", new Set(paid.keys()));
    expect(costs.map((r) => r.amountMinor)).toEqual([8000]);
    // A payment is used for one stay only, and a stay too long ago to be paid by it is never linked.
    expect(stayPaidByTransactions([trip], [tx("old", "2026-12-01", "card", -20000, "expense", { payee: "Sample Town Airbnb", category: "lodging" })]).size).toBe(0);
  });
});

function sumThrough(v: ReturnType<typeof moneyView>, day: string): number {
  return v.kinds.flatMap((k) => k.lines).filter((l) => l.date <= day).reduce((n, l) => n + l.amountMinor, 0);
}
