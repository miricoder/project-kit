import { describe, expect, it } from "vitest";
import { costLabel, editPlanCost, moneyPeriod, newPlanCost, planCostCounted, planCostSum, sumCosts, yearBounds, type PlanItem } from "@north/domain";

// SYNTHETIC data only. Owner bug 2026-12-18: a planned meal and a spent ride on one plan read "spent of planned".
const at = "2027-03-03T12:00:00.000Z";
const fmt = (m: number) => `$${(m / 100).toFixed(2)}`;
const meal = newPlanCost({ id: "m", text: "Brunch", amountMinor: 1_800, kind: "food", status: "planned", at });
const ride = newPlanCost({ id: "r", text: "Bus there", amountMinor: 350, kind: "transport", status: "spent", at });
const plan: PlanItem = { id: "p", kind: "task", text: "Brunch with friends", due: "2027-03-03", createdAt: at, costs: [meal, ride] };

describe("Cost lines add up (slice 83)", () => {
  it("Scenario: Each cost line adds to the plan's total", () => {
    expect(planCostSum(plan)).toEqual({ spent: 350, planned: 1_800, total: 2_150, count: 2 });
    expect(costLabel(planCostSum(plan), fmt)).toBe("$3.50 spent + $18.00 planned = $21.50");
    expect(planCostCounted(plan)).toBe(2_150);                       // the planned brunch is not dropped once the bus is spent
    expect(sumCosts([plan, plan])).toEqual({ spent: 700, planned: 3_600, total: 4_300, count: 4 });
    // Compass counts both lines.
    const base = { rules: [], transactions: [], currency: "USD", today: "2027-03-03", livingPerDayMinor: 0 };
    expect(moneyPeriod({ ...base, plans: [plan] }, ...yearBounds(2027)).spendMinor).toBe(2_150);
  });

  it("Scenario: Mark a planned cost spent with what it really cost", () => {
    const paid = editPlanCost(plan.costs!, "m", { amountMinor: 1_640, status: "spent" });
    expect(paid.find((c) => c.id === "m")).toMatchObject({ amountMinor: 1_640, status: "spent", text: "Brunch", kind: "food" });
    expect(costLabel(planCostSum({ costs: paid }), fmt)).toBe("$19.90 spent");
    const back = editPlanCost(paid, "r", { amountMinor: 350, status: "planned" });
    expect(back.find((c) => c.id === "r")!.status).toBe("planned");
    expect(back.find((c) => c.id === "m")!.status).toBe("spent");   // only that line changes
    expect(() => editPlanCost(paid, "m", { amountMinor: 0, status: "spent" })).toThrow(/above zero/);
  });
});
