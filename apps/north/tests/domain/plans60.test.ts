import { describe, expect, it } from "vitest";
import { assignToWindow, autoPlace, closeWindow, defaultRoutine, fitTimes, plannedMinutes, windowLoad, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only: Wednesday 3 March 2027.
const at = "2027-03-03T09:00:00.000Z";
const win = (id: string, start: string, end: string, itemIds: string[] = [], endDate = "2027-03-03"): TimeWindow => ({
  id, date: "2027-03-03", start: `2027-03-03T${start}`, end: `${endDate}T${end}`, title: id, category: "growth", must: false, criteria: [], itemIds, alerts: [], source: "owner", createdAt: at,
});
const plan = (p: Partial<PlanItem>): PlanItem => ({ id: "p", kind: "task", text: "Write the report", status: "committed", due: "2027-03-03", createdAt: at, ...p });

describe("slice 60: outside the window is true and says which", () => {
  it("Scenario: Only plans really outside the window are warned about, and each is named", () => {
    // A morning plan in an evening window is that morning, not tomorrow; nor is a 00:30 plan in an afternoon window.
    expect(windowLoad(win("w", "20:00", "22:00"), [plan({ start: "07:00", time: "07:30" })], "2027-03-03T20:30").outside).toHaveLength(0);
    expect(windowLoad(win("w", "13:00", "17:00"), [plan({ start: "00:30", time: "01:00" })], "2027-03-03T14:00").outside).toHaveLength(0);
    // A window past midnight still reads 01:00 as the night after (22:00–02:00).
    const night = win("n", "22:00", "02:00", [], "2027-03-04");
    expect(windowLoad(night, [plan({ start: "01:00", time: "01:30" })], "2027-03-03T22:30")).toMatchObject({ minutes: 30, outside: [] });
    expect(windowLoad(night, [plan({ start: "01:30", time: "02:30" })], "2027-03-03T22:30").outside).toHaveLength(1);

    // Placed from the tray: times wholly outside the window are left over, so they go and the length stays.
    const w3 = win("w3", "08:00", "10:00");
    const d = assignToWindow([w3], [plan({ start: "17:00", time: "18:00" })], "p", "w3");
    expect(d.items[0]).toMatchObject({ windowId: "w3", durationMin: 60 });
    expect(d.items[0]!.start).toBeUndefined();
    expect(d.items[0]!.time).toBeUndefined();
    expect(windowLoad(w3, d.items, "2027-03-03T08:30")).toMatchObject({ minutes: 60, outside: [] });
    // Times that touch the window are kept (and a real overrun is still warned about).
    const e = assignToWindow([w3], [plan({ start: "09:30", time: "10:30" })], "p", "w3");
    expect(e.items[0]).toMatchObject({ start: "09:30", time: "10:30" });
    expect(windowLoad(w3, e.items, "2027-03-03T08:30").outside.map((i) => i.text)).toEqual(["Write the report"]);
    expect(fitTimes(plan({ time: "17:00" }), w3)).toMatchObject({ time: "17:00" });   // a "by" time alone is a deadline: kept

    // Close-out to the next window: the old window's times go, the length stays.
    const w1 = win("w1", "09:00", "10:00", ["p"]), w2 = win("w2", "16:00", "18:00");
    const c = closeWindow([w1, w2], [plan({ windowId: "w1", start: "09:10", time: "09:50" })], "w1", { criteria: {}, carry: { p: "next" } }, "2027-03-03T10:05");
    expect(c.items[0]).toMatchObject({ windowId: "w2", durationMin: 40, carried: 1 });
    expect(c.items[0]!.start).toBeUndefined();
    expect(plannedMinutes(c.items[0]!)).toBe(40);
    expect(windowLoad(w2, c.items, "2027-03-03T10:05")).toMatchObject({ minutes: 40, outside: [] });
    // …and "later today" leaves the plan with its length but none of the old times.
    const l = closeWindow([w1], [plan({ windowId: "w1", start: "09:10", time: "09:50" })], "w1", { criteria: {}, carry: { p: "later" } }, "2027-03-03T10:05");
    expect(l.items[0]).toMatchObject({ durationMin: 40 });
    expect(l.items[0]!.windowId).toBeUndefined();

    // Auto-placed at a window's start: a plan with old evening times lands without them.
    const a = autoPlace(defaultRoutine(), [win("w4", "14:00", "16:00")], [plan({ id: "q", start: "14:00", time: "14:45" }), plan({ id: "r", text: "Ring", time: "08:00" })], "2027-03-03T14:01", "x", at, { now: true });
    expect(a.items.find((i) => i.id === "q")).toMatchObject({ windowId: "w4", start: "14:00", time: "14:45" });
  });
});
