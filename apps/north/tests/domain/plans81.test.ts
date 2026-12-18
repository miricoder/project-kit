import { describe, expect, it } from "vitest";
import { addPlanCost, costLabel, costsBetween, guessCostKind, moneyPeriod, newPlanCost, planCostCounted, planCostSum, setPlanCostStatus, sumCosts, yearBounds, type PlanItem } from "@north/domain";

// SYNTHETIC data only.
const at = "2027-03-03T12:00:00.000Z";
const fmt = (m: number) => `$${(m / 100).toFixed(2)}`;
const lunch = newPlanCost({ id: "c1", text: "Lunch", amountMinor: 1_450, kind: "food", status: "spent", at });
const plan = (id: string, text: string, due: string, costs = [lunch]): PlanItem => ({ id, kind: "task", text, due, createdAt: at, costs });

describe("Costs on plans (slice 81)", () => {
  it("Scenario: Add a cost to a plan in a window", () => {
    expect(guessCostKind("Eat")).toBe("food");
    expect(guessCostKind("Work")).toBe("work");
    expect(guessCostKind("Pack Up")).toBe("other");
    expect(() => newPlanCost({ id: "x", text: "", amountMinor: 0, kind: "food", status: "spent", at })).toThrow(/above zero/);
    const planned = newPlanCost({ id: "c2", text: "", amountMinor: 1_600, kind: "food", status: "planned", at });
    expect(planned.text).toBe("Food");
    const costs = addPlanCost([lunch], planned);
    expect(planCostSum({ costs })).toEqual({ spent: 1_450, planned: 1_600, total: 3_050, count: 2 });
    expect(costLabel(planCostSum({ costs }), fmt)).toBe("$14.50 spent + $16.00 planned = $30.50");   // slice 83: each line adds
    expect(costLabel(planCostSum({ costs: [lunch] }), fmt)).toBe("$14.50 spent");
    expect(costLabel(planCostSum({ costs: [planned] }), fmt)).toBe("$16.00 planned");
    expect(planCostCounted({ costs: [planned] })).toBe(1_600);
    expect(planCostCounted({ costs })).toBe(3_050);                                     // slice 83: spent and still planned both count
    expect(setPlanCostStatus([planned], "c2", "spent")[0]!.status).toBe("spent");
    // A window adds up its plans.
    const work = plan("w", "Work", "2027-03-03", [newPlanCost({ id: "c3", text: "Coffee", amountMinor: 420, kind: "work", status: "spent", at })]);
    expect(sumCosts([plan("e", "Eat", "2027-03-03"), work])).toEqual({ spent: 1_870, planned: 0, total: 1_870, count: 2 });
  });

  it("Scenario: Plan costs add up on Timeline and in Compass", () => {
    const items = [plan("a", "Eat", "2027-03-03"), plan("b", "Eat", "2027-03-04"), plan("c", "Eat", "2027-04-01"), { ...plan("d", "Eat", "2027-03-05"), dropped: true }];
    expect(costsBetween(items, "2027-03-01", "2027-03-31")).toMatchObject({ spent: 2_900, count: 2 });
    const base = { rules: [], transactions: [], currency: "USD", today: "2027-03-03", livingPerDayMinor: 5_000 };
    const without = moneyPeriod(base, ...yearBounds(2027));
    const withPlans = moneyPeriod({ ...base, plans: items }, ...yearBounds(2027));
    // Mar 3 is today (no daily living yet): its lunch adds. Mar 4 and Apr 1 lunches are part of that day's $50 living, not on top.
    expect(withPlans.spendMinor - without.spendMinor).toBe(1_450);
    const dd = withPlans.classes.find((c) => c.cls === "Day-to-day")!;
    expect(dd.groups.map((g) => g.name)).toContain("Plans · Eat");
    // On a trip window's days the cost is a trip cost; with an approved budget the budget already counts it.
    const trip = { ...base, plans: [plan("t", "Eat", "2027-03-11")], livingPerDayMinor: 0 };
    expect(moneyPeriod({ ...trip, spans: [{ from: "2027-03-10", to: "2027-03-15", title: "Hyrox Glasgow", budgeted: false }] }, ...yearBounds(2027)).classes[0])
      .toMatchObject({ cls: "Trips & events", groups: [{ name: "Hyrox Glasgow", amountMinor: 1_450 }] });
    expect(moneyPeriod({ ...trip, spans: [{ from: "2027-03-10", to: "2027-03-15", title: "Hyrox Glasgow", budgeted: true }] }, ...yearBounds(2027)).spendMinor).toBe(0);
  });
});
