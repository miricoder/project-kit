import { describe, expect, it } from "vitest";
import { addCost, costLine, spanWindow, windowVelocity, windowWhenLabel, type PlanItem, type TimeWindow } from "@north/domain";

const at = "2027-03-03T10:00:00.000Z";
let w: TimeWindow = { ...spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "trip", at), budget: { on: true, lines: [] } };
for (const l of [costLine("h", at, "Hotel", 900, "stay", "2027-03-10")!, costLine("f", at, "Food", 60, "living", "2027-03-12")!,
  { ...costLine("e", at, "easyJet", 405, "flights", undefined, "spent")!, paidOn: "2027-01-18" }, costLine("t", at, "Tesco", 18.4, "living", "2027-03-12", "spent")!]) w = addCost(w, l);
const task = (id: string, text: string, due?: string, doneAt?: string): PlanItem => ({ id, kind: "task", text, windowId: "trip", createdAt: at,
  ...(due ? { due } : {}), ...(doneAt ? { done: true, doneAt } : { status: "committed" as const }) });
const items = [task("a", "Fly to Glasgow", "2027-03-10", "2027-03-10T08:00"), task("b", "Check in", "2027-03-11"), task("c", "Race", "2027-03-12", "2027-03-11T19:00"), task("d", "Pack")];

describe("Velocity and Compass (slice 73)", () => {
  it("Scenario: Velocity shows the plan against what is done and spent", () => {
    const v = windowVelocity(w, items, "2027-03-12");
    expect(v.at).toBe(2);
    expect(v.tasks).toEqual({ plan: [1, 2, 3, 3, 3, 4], done: [1, 2, 2, null, null, null], total: 4, planNow: 3, doneNow: 2 });
    expect(v.money).toEqual({ plan: [900, 900, 960, 960, 960, 960], spent: [405, 405, 423.4, null, null, null], total: 960, planNow: 960, spentNow: 423.4 });
    expect(v.status).toBe("behind");
    expect(v.advice).toBe('Behind by 1 task, $537 under plan so far. Do "Check in" next.');
    // Spending ahead of the plan says how much a day is left.
    const over = windowVelocity(addCost(w, costLine("x", at, "Dinner", 700, "living", "2027-03-12", "spent")!), [task("a", "Fly", "2027-03-10", "2027-03-10T08:00")], "2027-03-12");
    expect(over.advice).toBe("Tasks on plan, $163 over plan so far: keep the next 4 days to $0 a day.");
  });

  it("Scenario: Compass lists every window with its velocity and money", () => {
    const before = windowVelocity(w, [task("a", "Book hotel", "2027-03-10")], "2027-03-03");
    expect(before.status).toBe("not started");
    expect(before.advice).toBe("Starts in 7 days. 0 of 1 tasks done, $423 of $960 paid so far. Next: Book hotel.");
    expect(windowVelocity(w, items, "2027-03-20").status).toBe("ended");
    expect([windowWhenLabel(w, "2027-03-03"), windowWhenLabel(w, "2027-03-09"), windowWhenLabel(w, "2027-03-11"), windowWhenLabel(w, "2027-03-16"), windowWhenLabel(w, "2027-04-01")])
      .toEqual(["in 7 days", "tomorrow", "day 2 of 6", "ended yesterday", "ended"]);
  });
});
