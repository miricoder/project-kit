import { describe, expect, it } from "vitest";
import { addCost, budgetTotal, costLine, dayCosts, dayTasks, removeCost, spanWindow, usd, wholeTasks, windowDays, type PlanItem } from "@north/domain";

const AT = "2026-12-16T10:00:00.000Z";
const trip = spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "w1", AT);
const plan = (id: string, text: string, due?: string, windowId = "w1"): PlanItem => ({ id, kind: "task", text, ...(due ? { due } : {}), windowId, status: "committed", createdAt: AT });

describe("A window's days with tasks and budget (slice 66)", () => {
  it("Scenario: Create a window from the calendar and plan each day", () => {
    expect(windowDays(trip)).toEqual(["2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13", "2027-03-14", "2027-03-15"]);
    // A window ending at a time on its last day still covers that day.
    expect(windowDays(spanWindow("span", "2027-03-10", "2027-03-15", "T", "w2", AT, { start: "09:00", end: "18:00" }))).toHaveLength(6);
    const items = [plan("a", "Race 10:00", "2027-03-12"), plan("b", "Buy ticket"), plan("c", "Other window", "2027-03-12", "w9")];
    expect(dayTasks(trip, items, "2027-03-12").map((i) => i.text)).toEqual(["Race 10:00"]);
    expect(wholeTasks(trip, items).map((i) => i.text)).toEqual(["Buy ticket"]);
    const line = costLine("c1", AT, " Hotel night ", "$180", "stay", "2027-03-12")!;
    expect(line).toEqual({ id: "c1", kind: "stay", text: "Hotel night", amount: 180, day: "2027-03-12", source: "you", at: AT });
    const w = addCost(trip, line);
    expect(w.budget?.on).toBe(true);
    expect(budgetTotal(w)).toBe(180);
    expect(usd(budgetTotal(w))).toBe("$180");
    expect(usd(1234.5)).toBe("$1,234.50");
  });

  it("Scenario: Each day of the window keeps its own tasks and costs", () => {
    let w = addCost(trip, costLine("c1", AT, "Hotel night", 180, "stay", "2027-03-12")!);
    w = addCost(w, costLine("c2", AT, "Race ticket", "190", "event")!);
    expect(dayCosts(w, "2027-03-12").map((l) => l.text)).toEqual(["Hotel night"]);
    expect(dayCosts(w, "2027-03-11")).toEqual([]);
    expect(dayCosts(w).map((l) => l.text)).toEqual(["Race ticket"]);
    expect(budgetTotal(w)).toBe(370);
    w = removeCost(w, "c1");
    expect(budgetTotal(w)).toBe(190);
    // Nothing is added without a reason and an amount above 0.
    expect(costLine("x", AT, "", 10, "other")).toBeNull();
    expect(costLine("x", AT, "Taxi", "", "travel")).toBeNull();
    expect(costLine("x", AT, "Taxi", "-5", "travel")).toBeNull();
    expect(costLine("x", AT, "Taxi", "1,250.50", "travel")?.amount).toBe(1250.5);
    expect(costLine("x", AT, "Taxi", "abc", "travel")).toBeNull();
    expect(costLine("x", AT, "Taxi", 0, "travel")).toBeNull();
  });
});
