import { describe, expect, it } from "vitest";
import { planClockIn, planClockOut, planSessions, startFromNudge, startNudge, workedBetween, type PlanItem, type TimeWindow } from "@north/domain";

/**
 * Slice 147 (asks review step 4, owner 2026-12-31 "Start step 4"): a nudge when a window is under way and nothing is
 * timing, and real minutes worked beside planned ones. Synthetic plans and windows only.
 */
const win = { id: "w1", title: "Deep work", date: "2027-03-03", start: "2027-03-03T09:00", end: "2027-03-03T12:00", itemIds: ["p1", "p2"], createdAt: "2027-03-03T08:00" } as unknown as TimeWindow;
const p1 = { id: "p1", kind: "task", text: "Write the report", windowId: "w1", due: "2027-03-03", minutes: 30, createdAt: "2027-03-03T08:00" } as unknown as PlanItem;
const p2 = { id: "p2", kind: "task", text: "Read the notes", windowId: "w1", due: "2027-03-03", minutes: 30, createdAt: "2027-03-03T08:01" } as unknown as PlanItem;

describe("slice 147: real time worked", () => {
  it("Scenario: A window under way for 10 minutes with nothing timing asks which plan I am working on", () => {
    expect(startNudge([win], [p1, p2], "2027-03-03T09:09")).toBeNull();
    const n = startNudge([win], [p1, p2], "2027-03-03T09:10");
    expect(n?.window.id).toBe("w1");
    expect(n?.plans.map((p) => p.id)).toEqual(["p1", "p2"]);
    // Not yet for this window, after it ends, or once something runs: no nudge.
    expect(startNudge([win], [p1, p2], "2027-03-03T09:30", ["w1"])).toBeNull();
    expect(startNudge([win], [p1, p2], "2027-03-03T12:00")).toBeNull();
    const running = planClockIn([p1, p2], [win], "p2", "2027-03-03T09:05");
    expect(startNudge(running.windows, running.items, "2027-03-03T09:30")).toBeNull();
    // Timed earlier in this window and stopped: it was answered, no nudge.
    const stopped = planClockOut(running.items, running.windows, "p2", "2027-03-03T09:20");
    expect(startNudge(stopped.windows, stopped.items, "2027-03-03T09:40")).toBeNull();
    // A rest or a window with every plan done asks nothing.
    expect(startNudge([{ ...win, rest: true } as TimeWindow], [p1, p2], "2027-03-03T09:30")).toBeNull();
    expect(startNudge([win], [{ ...p1, done: true } as PlanItem, { ...p2, done: true } as PlanItem], "2027-03-03T09:30")).toBeNull();
  });
  it("Scenario: Started at the window's start counts from then, marked as set by me; Just now is timed", () => {
    const now = "2027-03-03T09:25";
    const a = startFromNudge([p1, p2], [win], "p1", "2027-03-03T09:00", now);
    expect(planSessions(a.items[0]!)).toEqual([{ in: "2027-03-03T09:00", edited: now }]);
    expect(a.windows[0]!.clockIn).toBe("2027-03-03T09:00");
    const b = startFromNudge([p1, p2], [win], "p1", now, now);
    expect(planSessions(b.items[0]!)).toEqual([{ in: now }]);
  });
  it("Scenario: Worked counts real minutes, timed and set by me, beside planned", () => {
    // Planned 30 min, worked 70 by ▶ and ✓; another plan's 40 min was set by hand; a dropped plan and another day don't count.
    const items = [
      { ...p1, clock: { in: "2027-03-03T09:00", out: "2027-03-03T10:10" }, done: true },
      { ...p2, clock: { in: "2027-03-03T10:15", out: "2027-03-03T10:55", edited: "2027-03-03T11:00" } },
      { ...p2, id: "p3", dropped: true, clock: { in: "2027-03-03T11:00", out: "2027-03-03T11:30" } },
      { ...p2, id: "p4", sessions: [{ in: "2027-03-02T09:00", out: "2027-03-02T10:00" }], clock: { in: "2027-03-03T11:00" } },
    ] as unknown as PlanItem[];
    expect(workedBetween(items, "2027-03-03", "2027-03-03", "2027-03-03T11:20")).toEqual({ workedMin: 130, timedMin: 90, setMin: 40, plans: 3 });
    expect(workedBetween(items, "2027-03-01", "2027-03-07", "2027-03-03T11:20").workedMin).toBe(190);
    expect(workedBetween([p1, p2], "2027-03-03", "2027-03-03", "2027-03-03T11:20")).toEqual({ workedMin: 0, timedMin: 0, setMin: 0, plans: 0 });
  });
});
