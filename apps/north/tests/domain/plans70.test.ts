import { describe, expect, it } from "vitest";
import { addCost, approveBudget, budgetRows, budgetTotal, costLine, spanWindow, unapproveBudget, windowRules, type CostLine, type TimeWindow } from "@north/domain";

const at = "2027-03-03T10:00:00.000Z";
const line = (id: string, text: string, amt: number, kind: CostLine["kind"], day?: string, source: CostLine["source"] = "you") => costLine(id, at, text, amt, kind, day, source)!;
const trip = (): TimeWindow => {
  let w: TimeWindow = { ...spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "trip", at), budget: { on: true, lines: [] } };
  for (const l of [line("t", "Race ticket", 190, "event"), line("tp", "Race ticket", 190, "event", undefined, "spent"),
    line("f", "Flights BER-GLA", 420, "flights", "2027-03-10", "estimate"), line("fp", "easyJet", 405, "flights", undefined, "spent"),
    line("h", "Hotel 5 nights", 900, "stay", "2027-03-10"), line("h2", "Late checkout", 40, "stay", "2027-03-15")]) w = addCost(w, l);
  return w;
};

describe("The budget tab and Approve (slice 70)", () => {
  it("Scenario: Plan, spent and left for each line of the budget", () => {
    const { rows, total, estimates } = budgetRows(trip());
    expect(rows.map((r) => [r.label, r.plan, r.spent, r.left, r.estimate])).toEqual([
      ["Event", 190, 190, 0, false], ["Flights", 420, 405, 15, true], ["Stay", 940, 0, 940, false]]);
    expect(total).toEqual({ plan: 1550, spent: 595, left: 955 });
    expect(estimates).toBe(1);
    expect(budgetTotal(trip())).toBe(1550);   // money spent is not added to the plan
    // Spending more than planned leaves nothing, never below zero.
    expect(budgetRows(addCost(trip(), line("x", "Upgrade", 100, "event", undefined, "spent"))).rows[0]!.left).toBe(0);
  });

  it("Scenario: Approve adds what is left to the Forecast", () => {
    expect(windowRules(trip(), "chk")).toEqual([]);   // nothing counts before approval
    const ok = approveBudget(trip(), "2027-03-03T11:00:00.000Z");
    expect(ok.budget!.lines.every((l) => l.source !== "estimate")).toBe(true);
    const rules = windowRules(ok, "chk");
    expect(rules.map((r) => [r.id, r.amountMinor, r.schedule, r.name])).toEqual([
      ["window:trip:flights", 1500, { type: "once", date: "2027-03-10" }, "Hyrox Glasgow · Flights"],
      ["window:trip:stay", 94000, { type: "once", date: "2027-03-10" }, "Hyrox Glasgow · Stay"]]);
    expect(windowRules(unapproveBudget(ok), "chk")).toEqual([]);
    expect(windowRules({ ...ok, budget: { ...ok.budget!, on: false } }, "chk")).toEqual([]);
  });
});
