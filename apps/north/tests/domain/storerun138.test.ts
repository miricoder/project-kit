import { describe, expect, it } from "vitest";
import { addActions, budgetStatus, daySpendLines, spentByKind, purchaseCosts, purchaseTotals, setActionPrice, toggleAction, withPurchases, type PlanCost, type PlanItem } from "@north/domain";

const T = "2027-03-03";
let n = 0;
const id = () => `a${++n}`;

describe("A store run: things to buy with their prices (slice 138)", () => {
  it("Scenario: Each priced item on a store run counts as a Shopping cost, planned until bought, then spent", () => {
    let list = addActions([], "Dish soap\nGlass wipes\nParchment paper", `${T}T09:00:00.000Z`, id);
    list = setActionPrice(list, list[0]!.id, 499);
    list = setActionPrice(list, list[1]!.id, 350);
    // Not a number or zero clears the price; no price is never counted as $0.
    expect(setActionPrice(list, list[1]!.id, 0)[1]!.priceMinor).toBeUndefined();
    list = toggleAction(list, list[0]!.id, `${T}T14:20:00.000Z`);
    expect(purchaseTotals(list)).toEqual({ items: 3, bought: 1, paidMinor: 499, toBuyMinor: 350, unpriced: 1 });

    const mine: PlanCost = { id: "c1", text: "Parking", amountMinor: 200, kind: "transport", status: "spent", at: `${T}T14:00:00.000Z` };
    const plan: PlanItem = { id: "p1", kind: "task", text: "Store run", due: T, windowId: "w1", createdAt: T, costs: [mine] } as PlanItem;
    const run = withPurchases(plan, list, true, `${T}T15:00:00.000Z`);
    expect(run.storeRun).toBe(true);
    expect(run.costs!.map((c) => [c.text, c.amountMinor, c.status, c.kind])).toEqual([
      ["Parking", 200, "spent", "transport"], ["Dish soap", 499, "spent", "shopping"], ["Glass wipes", 350, "planned", "shopping"]]);
    // The bought time is when it was ticked.
    expect(run.costs![1]!.at).toBe(`${T}T14:20:00.000Z`);
    // It counts in the day's limit and in Spent today, marked as a store run.
    const s = budgetStatus({ limits: [{ from: T, minor: 1000 }] }, [run], T);
    expect([s.spent, s.planned]).toEqual([699, 350]);
    const lines = daySpendLines([run], T, [{ id: "w1", title: "1730" }]);
    expect(lines.filter((l) => l.storeRun).map((l) => [l.text, l.plan, l.window, l.status])).toEqual([["Glass wipes", "Store run", "1730", "planned"], ["Dish soap", "Store run", "1730", "spent"]]);

    // By kind, spent only, largest first: Shopping apart from Transport.
    expect(spentByKind(lines)).toEqual([{ kind: "shopping", minor: 499 }, { kind: "transport", minor: 200 }]);
    // Unticking keeps the price and makes it planned again; editing again never counts an item twice.
    const back = toggleAction(list, list[0]!.id);
    expect(back[0]!.priceMinor).toBe(499);
    const again = withPurchases(run, back, true, `${T}T16:00:00.000Z`);
    expect(again.costs!.filter((c) => c.id.startsWith("buy:")).map((c) => [c.text, c.status])).toEqual([["Dish soap", "planned"], ["Glass wipes", "planned"]]);
    // Removing an item removes its cost; turning the store run off removes the list's costs, never yours.
    expect(purchaseCosts(run.costs, list.slice(1), true, T).map((c) => c.text)).toEqual(["Parking", "Glass wipes"]);
    const off = withPurchases(run, list, false, T);
    expect([off.storeRun, off.costs!.map((c) => c.text)]).toEqual([undefined, ["Parking"]]);
    expect(off.actions![0]!.priceMinor).toBe(499);
  });
});
