import { describe, expect, it } from "vitest";
import { editSession, planClockIn, planPause, planSessions, sessionProblem, startChoices, workedMin, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic plan and window: the owner started work at 09:10 but pressed ▶ at 10:15.
const win = { id: "w1", title: "Deep work", date: "2027-03-03", start: "2027-03-03T09:10", end: "2027-03-03T10:50", itemIds: ["p1"], createdAt: "2027-03-03T09:00" } as unknown as TimeWindow;
const plan = { id: "p1", kind: "task", text: "Quantum review", windowId: "w1", createdAt: "2027-03-03T09:00" } as unknown as PlanItem;

describe("slice 113: the real start of a session", () => {
  it("Scenario: I set the real start after pressing play late, and the time worked counts from it", () => {
    const a = planClockIn([plan], [win], "p1", "2027-03-03T10:15");
    expect(a.windows[0]!.clockIn).toBe("2027-03-03T10:15");
    const r = editSession(a.items, a.windows, "p1", 0, { in: "2027-03-03T09:10" }, "2027-03-03T10:20");
    const it = r.items[0]!;
    expect(it.clock).toEqual({ in: "2027-03-03T09:10", edited: "2027-03-03T10:20" });
    expect(r.windows[0]!.clockIn).toBe("2027-03-03T09:10");
    // Stopped at 10:30: 80 minutes, not 15, and the fix is kept on the finished session.
    const s = planPause(r.items, "p1", "2027-03-03T10:30");
    expect(workedMin(s[0]!, "2027-03-03T10:30")).toBe(80);
    expect(planSessions(s[0]!)[0]!.edited).toBe("2027-03-03T10:20");
  });
  it("Scenario: A session's times can't be in the future, backwards or overlap another session", () => {
    const one = planPause(planClockIn([plan], [win], "p1", "2027-03-03T09:20").items, "p1", "2027-03-03T09:40");
    const two = planClockIn(one, [win], "p1", "2027-03-03T10:00").items;
    const it = two[0]!;
    expect(sessionProblem(it, 1, { in: "2027-03-03T10:30" }, "2027-03-03T10:05")).toMatch(/future/);
    expect(sessionProblem(it, 1, { in: "2027-03-03T09:30" }, "2027-03-03T10:05")).toMatch(/last session ended \(09:40\)/);
    expect(sessionProblem(it, 0, { in: "2027-03-03T09:20", out: "2027-03-03T09:10" }, "2027-03-03T10:05")).toMatch(/after the start/);
    expect(sessionProblem(it, 0, { in: "2027-03-03T09:20", out: "2027-03-03T10:01" }, "2027-03-03T10:05")).toMatch(/next session started \(10:00\)/);
    expect(sessionProblem(it, 0, { in: "2027-03-03T09:12", out: "2027-03-03T09:55" }, "2027-03-03T10:05")).toBeNull();
    expect(() => editSession(two, [win], "p1", 1, { in: "2027-03-03T11:00" }, "2027-03-03T10:05")).toThrow(/future/);
    // A finished session is fixed in the history, the running one stays running.
    const r = editSession(two, [win], "p1", 0, { in: "2027-03-03T09:12", out: "2027-03-03T09:55" }, "2027-03-03T10:05");
    expect(r.items[0]!.sessions).toEqual([{ in: "2027-03-03T09:12", out: "2027-03-03T09:55", edited: "2027-03-03T10:05" }]);
    expect(r.items[0]!.clock).toEqual({ in: "2027-03-03T10:00" });
  });
  it("offers the window's start and 15, 30 and 60 minutes back, only where the rules allow", () => {
    const a = planClockIn([plan], [win], "p1", "2027-03-03T10:15").items[0]!;
    expect(startChoices(a, win, "2027-03-03T10:15").map((c) => c.at)).toEqual(["2027-03-03T09:10", "2027-03-03T10:00", "2027-03-03T09:45", "2027-03-03T09:15"]);
    // Clocked in at 10:15 after a session that ended at 09:50: nothing before 09:50 is offered.
    const b = planClockIn(planPause(planClockIn([plan], [win], "p1", "2027-03-03T09:20").items, "p1", "2027-03-03T09:50"), [win], "p1", "2027-03-03T10:15").items[0]!;
    expect(startChoices(b, win, "2027-03-03T10:15").map((c) => c.at)).toEqual(["2027-03-03T10:00"]);
  });
});
