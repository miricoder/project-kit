import { describe, expect, it } from "vitest";
import { budgetStatus, costsBetween, newDayCost, withWindowCosts, type PlanItem } from "@north/domain";

// Synthetic: coffee $5.25 on a plan, a $69 bill on the day with no window or plan, limit $100.
const coffee = { id: "p1", kind: "task", text: "Quantum", due: "2027-03-03", createdAt: "2027-03-03T09:00",
  costs: [{ id: "c1", text: "Coffee", amountMinor: 525, kind: "food", status: "spent", at: "2027-03-03T09:30" }] } as unknown as PlanItem;
const bill = newDayCost({ id: "d1", day: "2027-03-03", text: "Mobile data", amountMinor: 6900, status: "spent", at: "2027-03-03T10:00" });
const limit = { limits: [{ from: "2027-03-01", minor: 10000 }] };

describe("slice 114: expenses outside windows", () => {
  it("counts a day's own expense with plan costs, on that day only", () => {
    const all = withWindowCosts([coffee], [], [bill]);
    const s = budgetStatus(limit, all, "2027-03-03");
    expect([s.spent, s.left, s.count]).toEqual([7425, 2575, 2]);
    expect(budgetStatus(limit, all, "2027-03-04").spent).toBe(0);
    expect(costsBetween(all, "2027-03-01", "2027-03-31").total).toBe(7425);
  });
  it("refuses an expense with no amount or no day", () => {
    expect(() => newDayCost({ ...bill, amountMinor: 0 })).toThrow(/above zero/);
    expect(() => newDayCost({ ...bill, day: "" })).toThrow(/day/);
  });
  it("leaves totals as they were when there are none", () => {
    expect(withWindowCosts([coffee], [], undefined)).toEqual([coffee]);
  });
});
