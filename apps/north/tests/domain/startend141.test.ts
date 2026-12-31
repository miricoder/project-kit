import { describe, expect, it } from "vitest";
import { addSession, addSessionProblem, editSession, planClockIn, planClockOut, planSessions, statusOf, workedMin, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic plan and window only (slice 141, PBI 47 and 48).
const win = { id: "w1", title: "Deep work", date: "2027-03-03", start: "2027-03-03T09:00", end: "2027-03-03T12:00", itemIds: ["p1"], createdAt: "2027-03-03T08:00" } as unknown as TimeWindow;
const plan = { id: "p1", kind: "task", text: "Write the report", windowId: "w1", createdAt: "2027-03-03T08:00" } as unknown as PlanItem;

describe("slice 141: when a plan really started and ended", () => {
  it("Scenario: Completing a plan later, I set the real end and the time worked follows it", () => {
    const a = planClockIn([plan], [win], "p1", "2027-03-03T09:00");
    const done = planClockOut(a.items, a.windows, "p1", "2027-03-03T12:30");
    expect(done.items[0]!.doneAt).toBe("2027-03-03T12:30");
    expect(done.windows[0]!.clockOut).toBe("2027-03-03T12:30");
    // The work really ended at 11:15.
    const r = editSession(done.items, done.windows, "p1", 0, { in: "2027-03-03T09:00", out: "2027-03-03T11:15" }, "2027-03-03T12:31");
    const it = r.items[0]!;
    expect(planSessions(it)).toEqual([{ in: "2027-03-03T09:00", out: "2027-03-03T11:15", edited: "2027-03-03T12:31" }]);
    expect(workedMin(it, "2027-03-03T12:31")).toBe(135);
    expect(it.doneAt).toBe("2027-03-03T11:15");
    expect(r.windows[0]!.clockOut).toBe("2027-03-03T11:15");
    expect(statusOf(it)).toBe("done");
  });
  it("Scenario: A plan on a past day gets its time with Started and Ended, never in the future or overlapping", () => {
    const now = "2027-03-04T08:06";
    expect(addSessionProblem(plan, { in: "2027-03-03T10:00", out: "2027-03-03T09:00" }, now)).toMatch(/after the start/);
    expect(addSessionProblem(plan, { in: "2027-03-04T08:00", out: "2027-03-04T09:00" }, now)).toMatch(/end can't be in the future/);
    const r = addSession([plan], [win], "p1", { in: "2027-03-03T09:30", out: "2027-03-03T11:00" }, now);
    const it = r.items[0]!;
    expect(planSessions(it)).toEqual([{ in: "2027-03-03T09:30", out: "2027-03-03T11:00", edited: now }]);
    expect(workedMin(it, now)).toBe(90);
    expect(statusOf(it)).toBe("in_progress");
    expect(r.windows[0]!.clockIn).toBeUndefined();
    expect(addSessionProblem(it, { in: "2027-03-03T10:30", out: "2027-03-03T11:30" }, now)).toMatch(/overlaps a session already logged \(09:30–11:00\)/);
    // An earlier session is kept in time order; the latest stays the plan's last session.
    const two = addSession(r.items, r.windows, "p1", { in: "2027-03-03T08:00", out: "2027-03-03T08:45" }, now).items[0]!;
    expect(planSessions(two).map((s) => s.in)).toEqual(["2027-03-03T08:00", "2027-03-03T09:30"]);
    expect(workedMin(two, now)).toBe(135);
  });
});
