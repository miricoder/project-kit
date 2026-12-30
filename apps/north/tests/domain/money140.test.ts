import { describe, expect, it } from "vitest";
import { moneyView, spendItems, type MoneyInput, type PlanItem, type Rule, type Transaction } from "@north/domain";

/**
 * Slice 140 (PBI 44): the redesigned Money tab, one span at a time. Today reads the daily limit's own sums; the
 * month and the year read spendItems, the one source behind the year view, so every screen agrees. Synthetic only.
 */
const T = "2027-03-03";
const tx = (id: string, date: string, amountMinor: number, type: Transaction["type"], extra: Partial<Transaction> = {}): Transaction =>
  ({ id, type, date, status: "actual", postings: [{ accountId: "chk", amountMinor }], ...extra }) as Transaction;
const rule = (o: Partial<Rule> & Pick<Rule, "id" | "kind" | "amountMinor" | "schedule">): Rule => ({ currency: "USD", accountId: "chk", certainty: "committed", ...o }) as Rule;
const store: PlanItem = { id: "p1", kind: "task", text: "Target Run", due: T, windowId: "w1", createdAt: T, storeRun: true, costs: [
  { id: "buy:1", text: "Dish soap", amountMinor: 499, kind: "shopping", status: "spent", at: `${T}T17:40:00.000Z` },
  { id: "buy:2", text: "Glass wipes", amountMinor: 350, kind: "shopping", status: "spent", at: `${T}T17:41:00.000Z` },
  { id: "c3", text: "Parking", amountMinor: 200, kind: "transport", status: "spent", at: `${T}T17:30:00.000Z` },
  { id: "c4", text: "Batteries", amountMinor: 900, kind: "shopping", status: "planned", at: `${T}T17:42:00.000Z` },
] } as PlanItem;
const lunch: PlanItem = { id: "p2", kind: "task", text: "Lunch", due: T, createdAt: T, costs: [{ id: "c5", text: "Lunch", amountMinor: 1_850, kind: "food", status: "spent", at: `${T}T12:00:00.000Z` }] } as PlanItem;
const items = [store, lunch];
const input: MoneyInput = {
  currency: "USD", today: T, livingPerDayMinor: 3_000,
  transactions: [tx("ob", "2027-01-01", 500_000, "opening-balance"), tx("g1", "2027-03-01", -4_000, "expense", { payee: "Grocer", category: "groceries" })],
  rules: [
    rule({ id: "pay", kind: "income", amountMinor: 400_000, schedule: { type: "monthly", day: 25 }, name: "Salary" }),
    rule({ id: "rent", kind: "expense", amountMinor: 120_000, schedule: { type: "monthly", day: 1 }, name: "Rent", category: "rent" }),
    rule({ id: "gym", kind: "expense", amountMinor: 3_900, schedule: { type: "monthly", day: 5 }, name: "Gym", category: "fitness" }),
    rule({ id: "maybe", kind: "expense", amountMinor: 9_900, schedule: { type: "once", date: "2027-03-06" }, name: "Maybe concert", certainty: "optional" }),
  ],
  plans: items,
};
const limit = { limits: [{ from: T, minor: 3_000 }] };
const windows = [{ id: "w1", title: "1730" }];

describe("Money, one span at a time (slice 140)", () => {
  it("Scenario: Today shows spent against the limit, where it went by kind, and the store run's lines", () => {
    const v = moneyView({ input, items, windows, limit, span: "day" });
    expect([v.spentMinor, v.ofMinor, v.overMinor]).toEqual([2_899, 3_000, -101]);
    expect(v.kinds.map((k) => [k.label, k.amountMinor, Math.round(k.share * 100)])).toEqual([["Food", 1_850, 64], ["Shopping", 849, 29], ["Transport", 200, 7]]);
    const shop = v.kinds.find((k) => k.key === "shopping")!;
    expect(shop.note).toBe("Target Run · 2 items");
    expect(shop.lines.map((l) => [l.text, l.where, l.storeRun ?? false])).toEqual([["Dish soap", "Target Run", true], ["Glass wipes", "Target Run", true]]);
    // Planned is not spent: it is listed apart and not in the total.
    expect(v.stillPlanned.map((l) => [l.text, l.amountMinor])).toEqual([["Batteries", 900]]);
    // Coming up: the next 7 days, sure costs only (no daily living, no maybes).
    expect(v.coming).toEqual([{ name: "Gym", date: "2027-03-05", amountMinor: 3_900 }]);
  });

  it("Scenario: No limit set reads as no limit, never as $0", () => {
    const v = moneyView({ input, items, windows, limit: undefined, span: "day" });
    expect([v.spentMinor, v.ofMinor, v.overMinor]).toEqual([2_899, null, null]);
  });

  it("Scenario: This month is spent so far against what the whole month is expected to cost, from the same source", () => {
    const v = moneyView({ input, items, windows, limit, span: "month" });
    const all = spendItems(input, "2027-03-01", "2027-03-31").items.filter((i) => !i.optional);
    expect(v.ofMinor).toBe(all.reduce((s, i) => s + i.amountMinor, 0));
    expect(v.spentMinor).toBe(all.filter((i) => i.date <= T).reduce((s, i) => s + i.amountMinor, 0));
    expect(v.spentMinor).toBe(120_000 + 4_000 + 2_899 + 900);
    expect(v.days!.length).toBe(31);
    expect(v.days!.filter((d) => d.state !== "ahead").map((d) => d.state)).toEqual(["none", "none", "within"]);
    expect(v.coming.map((c) => c.name)).toEqual(["Gym"]);
    expect(v.kinds[0]!.label).toBe("Rent & home");
  });

  it("Scenario: This year is the whole year from the same source: what comes in, goes out, and what you keep", () => {
    const v = moneyView({ input, items, windows, limit, span: "year" });
    expect(v.months!.map((m) => m.kind).slice(0, 4)).toEqual(["past", "past", "now", "ahead"]);
    expect(v.incomeMinor).toBe(12 * 400_000);
    expect(v.keptMinor).toBe(v.incomeMinor! - v.ofMinor!);
    expect(v.keptPerDayMinor).toBe(Math.round(v.keptMinor! / 365));
    // Spent so far is the past part of the same year list.
    const all = spendItems(input, "2027-01-01", "2027-12-31").items.filter((i) => !i.optional);
    expect(v.spentMinor).toBe(all.filter((i) => i.date <= T).reduce((s, i) => s + i.amountMinor, 0));
  });
});
