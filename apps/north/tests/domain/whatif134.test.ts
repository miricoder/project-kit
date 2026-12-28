import { describe, expect, it } from "vitest";
import { applyPath, cardLines, monthEnd, snapshot, whatIfChoices, type Account, type Goal, type Transaction, type WhatIfState } from "@north/domain";

/**
 * Slice 134 (PBI 8.2, deck slide 17, dashboard B "What-if: open a box"): the choices waiting, and a path written in
 * only on Apply. Synthetic numbers only.
 */
const TODAY = "2027-04-10";
const accounts: Account[] = [
  { id: "chk", kind: "checking", currency: "USD", name: "Checking" },
  { id: "sav", kind: "savings", currency: "USD", name: "Savings" },
  { id: "travel", kind: "card", currency: "USD", name: "Travel card", card: { statementMinor: 86_000, dueDay: 9, minimumMinor: 3_500 } },
];
const tx = (id: string, accountId: string, amountMinor: number): Transaction =>
  ({ id, type: "opening-balance", date: "2027-03-01", status: "actual", postings: [{ accountId, amountMinor }] }) as Transaction;
const goal = (id: string, name: string, o: Partial<Goal>): Goal => ({ id, name, decision: "undecided", costs: { flight: 40_000 }, inPlan: false, order: 0,
  createdAt: "2027-01-01T00:00:00Z", updatedAt: "2027-01-01T00:00:00Z", ...o }) as Goal;
const state: WhatIfState = {
  accounts,
  transactions: [tx("ob-chk", "chk", 200_000), tx("ob-sav", "sav", 150_000), tx("ob-card", "travel", -91_000)],
  goals: [
    goal("spring", "spring trip", { from: "2027-04-20", to: "2027-04-24", decision: "waiting", inPlan: true }),
    goal("course", "course", { from: "2027-06-01", to: "2027-06-05" }),
    goal("done", "race", { from: "2027-05-01", decision: "booked", inPlan: true }),
    goal("nodate", "someday", {}),
    goal("free", "walk", { from: "2027-05-02", costs: {} }),
    goal("old", "last year", { from: "2027-03-01" }),
  ],
  cardPayments: [],
};
const lines = (s: WhatIfState) => cardLines(s.accounts, snapshot(s.accounts, s.transactions, "USD").balances, s.cardPayments, TODAY);
const AT = "2027-04-10T09:00:00.000Z";

describe("Try a what-if (slice 134)", () => {
  it("Scenario: The choices waiting are open goals with a cost, a card due with nothing planned, and moving $200 to savings", () => {
    const c = whatIfChoices(state, lines(state), TODAY);
    expect(c.map((x) => [x.id, x.title, x.date, x.now])).toEqual([
      ["save", "Move $200 to savings?", "2027-04-10", false],
      ["goal:spring", "Take the spring trip?", "2027-04-24", true],
      ["card:travel", "Pay the Travel card in full?", "2027-05-07", false],
      ["goal:course", "Take the course?", "2027-06-05", false],
    ]);
    // In full is what is owed now, not the statement.
    expect(c.find((x) => x.kind === "card")).toMatchObject({ amountMinor: 91_000, fromId: "chk" });
    // A payment already planned, or no savings account, takes that box away.
    const planned = { ...state, cardPayments: [{ id: "p", cardId: "travel", fromId: "chk", amountMinor: 86_000, date: "2027-05-07", basis: "statement" as const, status: "planned" as const, createdAt: AT }] };
    expect(whatIfChoices(planned, lines(planned), TODAY).map((x) => x.id)).not.toContain("card:travel");
    const noSav = { ...state, accounts: accounts.filter((a) => a.kind !== "savings"), transactions: state.transactions.filter((t) => t.id !== "ob-sav") };
    expect(whatIfChoices(noSav, lines(noSav), TODAY).map((x) => x.id)).not.toContain("save");
  });

  it("Scenario: Trying a path changes nothing until it is applied, then writes each choice", () => {
    const c = whatIfChoices(state, lines(state), TODAY);
    // Keeping every choice as it is now is the same state.
    const same = applyPath(state, c, { "goal:spring": true, "card:travel": false, save: false }, TODAY, AT);
    expect(same.goals).toEqual(state.goals);
    expect(same.cardPayments).toEqual([]);
    expect(same.transactions).toEqual(state.transactions);

    const path = { "goal:spring": false, "goal:course": true, "card:travel": true, save: true };
    const next = applyPath(state, c, path, TODAY, AT);
    expect(next.goals.filter((g) => g.id === "spring" || g.id === "course").map((g) => [g.id, g.inPlan])).toEqual([["spring", false], ["course", true]]);
    expect(next.cardPayments).toEqual([{ id: "whatif-travel-2027-05-07", cardId: "travel", fromId: "chk", amountMinor: 91_000, date: "2027-05-07", basis: "full", status: "planned", createdAt: AT }]);
    const move = next.transactions.at(-1)!;
    expect(move).toMatchObject({ type: "transfer", date: TODAY, status: "actual", postings: [{ accountId: "chk", amountMinor: -20_000 }, { accountId: "sav", amountMinor: 20_000 }] });
    expect(snapshot(accounts, next.transactions, "USD").balances).toMatchObject({ chk: 180_000, sav: 170_000 });
    // The input is untouched: playing never changes your money.
    expect(state.goals.find((g) => g.id === "spring")!.inPlan).toBe(true);
    expect(state.cardPayments).toEqual([]);
  });

  it("Scenario: Each box measures cash at the end of the month the choice lands in", () => {
    expect(monthEnd("2027-04-24")).toBe("2027-04-30");
    expect(monthEnd("2027-02-03")).toBe("2027-02-28");
    expect(monthEnd("2028-02-03")).toBe("2028-02-29");
    expect(monthEnd("2027-12-31")).toBe("2027-12-31");
  });
});
