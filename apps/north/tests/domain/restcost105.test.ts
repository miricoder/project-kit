import { describe, expect, it } from "vitest";
import { budgetStats, budgetStatus, costsBetween, planClean, withWindowCosts, type CleanData, type PlanCost, type PlanItem, type TimeWindow } from "@north/domain";

const cost = (id: string, minor: number, status: "spent" | "planned" = "spent"): PlanCost => ({ id, text: `Cost ${id}`, amountMinor: minor, kind: "shopping", status, at: "2027-03-03T18:05" });
const rest = (id: string, date: string, costs?: PlanCost[]): TimeWindow =>
  ({ id, date, start: `${date}T18:00`, end: `${date}T18:30`, title: "Synthetic shop", itemIds: [], rest: true, reward: { status: "earned", fromBank: 30 }, costs, createdAt: `${date}T15:00` } as unknown as TimeWindow);
const plan: PlanItem = { id: "p1", kind: "task", text: "Lunch", due: "2027-03-03", costs: [cost("a", 1000)], createdAt: "2027-03-03T08:00" };

describe("Slice 105: costs on rest windows count like plan costs", () => {
  it("adds a rest window's costs to the day's spending and the daily limit", () => {
    const items = withWindowCosts([plan], [rest("w1", "2027-03-03", [cost("b", 2727), cost("c", 500, "planned")]), rest("w2", "2027-03-03")]);
    const s = budgetStatus({ limits: [{ from: "2027-01-01", minor: 2000 }] }, items, "2027-03-03");
    expect([s.spent, s.planned, s.state, s.left]).toEqual([3727, 500, "over", -1727]);
    expect(costsBetween(items, "2027-03-01", "2027-03-07").total).toBe(4227);
    expect(budgetStats({ limits: [{ from: "2027-01-01", minor: 2000 }] }, items, "2027-03-03", "2027-03-03", "2027-03-03").over).toBe(1);
  });
  it("changes nothing when no window has costs (old data reads the same)", () => {
    expect(withWindowCosts([plan], [rest("w2", "2027-03-03")])).toEqual([plan]);
    expect(withWindowCosts([plan], undefined)).toEqual([plan]);
  });
  it("removing costs for a period takes the rest window's costs too, and keeps the window", () => {
    const d = { planItems: [], windows: [rest("w1", "2027-03-03", [cost("b", 2727)])], transactions: [], presence: [] } as unknown as CleanData;
    const r = planClean(d, { kinds: ["costs"], from: "2027-03-01", to: "2027-03-31", mode: "remove", includeToday: true, today: "2027-03-10" });
    expect(r.patch.windows?.map((w) => [w.id, w.costs])).toEqual([["w1", undefined]]);
  });
});
