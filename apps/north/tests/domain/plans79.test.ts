import { describe, expect, it } from "vitest";
import { addCost, costLine, measuresOfWindow, spanWindow, velocitySummary, windowVelocity, type PlanItem, type TimeWindow } from "@north/domain";

const at = "2027-03-03T10:00:00.000Z";
let w: TimeWindow = { ...spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "trip", at), budget: { on: true, lines: [] } };
w = addCost(w, costLine("h", at, "Hotel", 900, "stay", "2027-03-10")!);
w = addCost(w, costLine("t", at, "Tesco", 18.4, "living", "2027-03-10", "spent")!);
const task = (id: string, text: string, mins: number, due: string, doneAt?: string, windowId = "trip"): PlanItem => ({ id, kind: "task", text, windowId, createdAt: at, due, durationMin: mins,
  ...(doneAt ? { done: true, doneAt } : { status: "committed" as const }) });
// A 2-hour plan done and a 5-minute one not: velocity sees 1 of 2 tasks, time as currency 2 h of 2 h 5 min.
const items = [task("a", "Race", 120, "2027-03-10", "2027-03-10T12:00"), task("b", "Stretch", 5, "2027-03-11")];

describe("Velocity and time as currency side by side (slice 79)", () => {
  it("Scenario: Velocity and time as currency side by side", () => {
    const v = windowVelocity(w, items, "2027-03-10");
    expect(v.minutes).toEqual({ planned: 125, earned: 120 });
    expect(measuresOfWindow(v)).toEqual({ velocity: "On track · 1 of 2 tasks · $18 of $900", currency: "2 h earned of 2 h 5 min planned (96%)" });
    expect(measuresOfWindow(windowVelocity(w, [], "2027-03-03"))).toEqual({ velocity: "Not started · 0 of 0 tasks · $18 of $900", currency: "No planned minutes in this window yet" });

    const behind: TimeWindow = spanWindow("span", "2027-03-01", "2027-03-05", "Work week", "work", at);
    const more = [...items, task("c", "Report", 60, "2027-03-02", undefined, "work")];
    expect(velocitySummary([w, behind], more, "2027-03-03")).toBe("2 windows: 1 behind, 1 not started");
    expect(velocitySummary([], more, "2027-03-03")).toBe("No trip or event windows ahead");
    // Ended windows are not counted, as on Compass.
    expect(velocitySummary([behind], more, "2027-03-09")).toBe("No trip or event windows ahead");
  });
});
