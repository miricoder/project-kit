import { describe, expect, it } from "vitest";
import { budgetStatus, daySpendLines, dayCostItems, windowCostItems, type PlanCost, type PlanItem } from "@north/domain";

const T = "2027-03-03";
const cost = (id: string, text: string, minor: number, status: "spent" | "planned", at?: string) => ({ id, text, amountMinor: minor, kind: "other" as const, status, ...(at ? { at } : {}) }) as PlanCost;

describe("What the day's money went on (slice 137)", () => {
  it("Scenario: Each cost on the day is listed with its plan, its window and its time, earliest first, and adds up to the total", () => {
    const plan: PlanItem = { id: "p1", kind: "task", text: "Quantum", due: T, windowId: "w330", createdAt: `${T}T09:00`, costs: [cost("c1", "Coffee", 525, "spent", `${T}T15:10`), cost("c2", "Snack", 400, "planned", `${T}T15:12`)] } as PlanItem;
    const win = windowCostItems([{ id: "w330", title: "330", start: `${T}T13:30`, createdAt: `${T}T09:00`, costs: [cost("c3", "Parking", 1200, "spent", `${T}T13:31:00.000Z`)] } as never]);
    const day = dayCostItems([{ ...cost("c4", "Mobile data", 6900, "spent", `${T}T08:05`), day: T } as never]);
    const other: PlanItem = { id: "p2", kind: "task", text: "Yesterday", due: "2027-03-02", createdAt: T, costs: [cost("c5", "Lunch", 900, "spent", "2027-03-02T12:00")] } as PlanItem;
    const dropped: PlanItem = { id: "p3", kind: "task", text: "Dropped", due: T, dropped: true, createdAt: T, costs: [cost("c6", "Taxi", 900, "spent", `${T}T10:00`)] } as PlanItem;
    const items = [plan, ...win, ...day, other, dropped];
    const lines = daySpendLines(items, T, [{ id: "w330", title: "330" }]);
    expect(lines.map((l) => [l.text, l.from, l.plan ?? null, l.window ?? null, l.status])).toEqual([
      ["Mobile data", "day", null, null, "spent"],
      ["Parking", "window", null, "330", "spent"],
      ["Coffee", "plan", "Quantum", "330", "spent"],
      ["Snack", "plan", "Quantum", "330", "planned"],
    ]);
    // The lines add up to the day's totals, so the breakdown and the limit always agree.
    const s = budgetStatus({ limits: [{ from: T, minor: 6000 }] }, items, T);
    expect(lines.filter((l) => l.status === "spent").reduce((n, l) => n + l.amountMinor, 0)).toBe(s.spent);
    expect(lines.filter((l) => l.status === "planned").reduce((n, l) => n + l.amountMinor, 0)).toBe(s.planned);
    expect(s.left).toBe(6000 - 8625);
    // A cost with no time sorts last; a plan in no window has no window.
    const loose = daySpendLines([{ id: "p4", kind: "task", text: "Errand", due: T, createdAt: T, costs: [cost("c7", "Stamps", 300, "spent")] } as PlanItem, plan], T);
    expect(loose.map((l) => [l.text, l.window ?? null])).toEqual([["Coffee", null], ["Snack", null], ["Stamps", null]]);
  });
});
