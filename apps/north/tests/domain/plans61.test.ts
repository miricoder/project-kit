import { describe, expect, it } from "vitest";
import { multitaskWins, multitaskWith, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only: Wednesday 3 March 2027.
const at = "2027-03-03T09:00:00.000Z";
const win = (id: string, start: string, end: string, extra: Partial<TimeWindow> = {}): TimeWindow => ({
  id, date: "2027-03-03", start: `2027-03-03T${start}`, end: `2027-03-03T${end}`, title: id, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner", createdAt: at, ...extra,
});
const plan = (id: string, windowId: string, done: boolean): PlanItem => ({ id, kind: "task", text: id, status: done ? "done" : "committed", ...(done ? { done: true } : {}), due: "2027-03-03", windowId, createdAt: at });

describe("slice 61: overlapping windows both done are a multitasking win", () => {
  it("Scenario: Overlapping windows both done are a multitasking win", () => {
    const a = win("A", "15:00", "16:00"), b = win("B", "15:30", "16:30"), c = win("C", "17:00", "18:00");
    const all = [a, b, c];
    // Both done, sharing 30 minutes: one win, seen from either side.
    const done = [plan("p", "A", true), plan("q", "B", true), plan("r", "C", true)];
    expect(multitaskWins(all, done, "2027-03-03", "2027-03-03")).toEqual([{ a, b, minutes: 30 }]);
    expect(multitaskWith(a, all, done)).toEqual([{ other: b, minutes: 30 }]);
    expect(multitaskWith(b, all, done)).toEqual([{ other: a, minutes: 30 }]);
    expect(multitaskWith(c, all, done)).toEqual([]);                 // no overlap: no win
    // One plan still open in B: no win yet.
    expect(multitaskWins(all, [plan("p", "A", true), plan("q", "B", false)], "2027-03-03", "2027-03-03")).toEqual([]);
    // A window with no plans, a rest window, or one outside the days asked for never counts.
    expect(multitaskWins([a, win("E", "15:00", "16:00")], [plan("p", "A", true)], "2027-03-03", "2027-03-03")).toEqual([]);
    expect(multitaskWins([a, win("R", "15:00", "16:00", { rest: true, category: "sleep" })], [plan("p", "A", true), plan("s", "R", true)], "2027-03-03", "2027-03-03")).toEqual([]);
    expect(multitaskWins(all, done, "2027-03-04", "2027-03-10")).toEqual([]);
    // Closed windows count by the plans they held.
    const ca = { ...a, closed: { at: "2027-03-03T16:00", score: 1, criteria: [] } } as TimeWindow;
    expect(multitaskWins([ca, b], [plan("p", "A", true), plan("q", "B", true)], "2027-03-03", "2027-03-03")).toHaveLength(1);
  });
});
