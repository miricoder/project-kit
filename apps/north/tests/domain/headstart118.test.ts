import { describe, expect, it } from "vitest";
import { headStart, startsEarly, windowClock, windowLoad, workedMin, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only: Wednesday 3 March 2027.
const at = "2027-03-03T09:00:00.000Z";
const win = (id: string, start: string, end: string, extra: Partial<TimeWindow> = {}): TimeWindow => ({
  id, date: "2027-03-03", start: `2027-03-03T${start}`, end: `2027-03-03T${end}`, title: id, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner", createdAt: at, ...extra,
});
const plan = (p: Partial<PlanItem>): PlanItem => ({ id: "p", kind: "task", text: "Write the report", status: "committed", due: "2027-03-03", windowId: "w", createdAt: at, ...p });

describe("slice 118: head start, work begun before its window", () => {
  it("Scenario: A plan planned to start before its window is a planned head start, not a warning", () => {
    const w = win("w", "11:30", "14:30", { title: "Deep work" });
    const p = plan({ start: "11:09", time: "11:40" });
    expect(startsEarly(p, w)).toBe(true);
    expect(windowLoad(w, [p], "2027-03-03T10:00").outside).toEqual([]);
    expect(headStart(w, [p], [w], "2027-03-03T10:00")).toMatchObject({ minutes: 21, from: "2027-03-03T11:09", to: "2027-03-03T11:30", worked: false });
    // Ending before the window starts is still outside it, and is no head start.
    const q = plan({ start: "10:00", time: "11:00" });
    expect(startsEarly(q, w)).toBe(false);
    expect(windowLoad(w, [q], "2027-03-03T09:00").outside).toHaveLength(1);
    expect(headStart(w, [q], [w], "2027-03-03T09:00")).toBeNull();
    // Running past the window's end is outside too.
    expect(windowLoad(w, [plan({ start: "11:09", time: "15:00" })], "2027-03-03T10:00").outside).toHaveLength(1);
  });

  it("Scenario: Real work before the window counts as a head start, in free time only", () => {
    const w = win("w", "11:30", "14:30");
    const p = plan({ sessions: [{ in: "2027-03-03T11:09", out: "2027-03-03T11:40" }], status: "done", doneAt: "2027-03-03T11:40" });
    expect(headStart(w, [p], [w], "2027-03-03T12:00")).toMatchObject({ minutes: 21, from: "2027-03-03T11:09", to: "2027-03-03T11:30", worked: true });
    // The minutes are worked for the plan, and the window reads clocked in 21 min early.
    expect(workedMin(p, "2027-03-03T12:00")).toBe(31);
    expect(windowClock(w, [p]).line).toContain("Clocked in 11:09 · 21 min early");
    // Minutes inside another window stay that window's: 11:00–11:15 is taken, so 11:15–11:30 is the head start.
    const before = win("b", "10:00", "11:15");
    expect(headStart(w, [p], [w, before], "2027-03-03T12:00")).toMatchObject({ minutes: 15, from: "2027-03-03T11:15" });
    // Wholly inside another window: no head start.
    expect(headStart(w, [p], [w, win("c", "11:00", "11:30")], "2027-03-03T12:00")).toBeNull();
    // A running plan counts up to now; a session from another day does not count.
    expect(headStart(w, [plan({ clock: { in: "2027-03-03T11:20" } })], [w], "2027-03-03T11:25")?.minutes).toBe(5);
    expect(headStart(w, [plan({ sessions: [{ in: "2027-03-02T11:09", out: "2027-03-02T11:40" }] })], [w], "2027-03-03T12:00")).toBeNull();
  });

  it("Scenario: Rest, week and multi-day windows have no head start", () => {
    const p = plan({ start: "11:09", time: "11:40", sessions: [{ in: "2027-03-03T11:09", out: "2027-03-03T11:40" }] });
    expect(headStart(win("w", "11:30", "14:30", { rest: true }), [p], [], "2027-03-03T12:00")).toBeNull();
    expect(headStart(win("w", "11:30", "14:30", { level: "week" }), [p], [], "2027-03-03T12:00")).toBeNull();
    expect(headStart(win("w", "11:30", "14:30", { end: "2027-03-04T14:30" }), [p], [], "2027-03-03T12:00")).toBeNull();
  });
});
