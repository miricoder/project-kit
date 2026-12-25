import { describe, expect, it } from "vitest";
import {
  addStopNote, aheadBy, isClockedIn, windowClock, lastStop, needsStopNote, planClockIn, planComplete, planSessions, planStop, rollOver, statusOf, workedMin,
  type PlanItem, type TimeWindow,
} from "@north/domain";

const NOW = "2027-03-03T06:00:00.000Z";
const WED = "2027-03-03";
const plan = (pid: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id: pid, kind: "task", text, createdAt: NOW, status: "committed", ...extra });
const win = (wid: string, start: string, end: string, itemIds: string[]) =>
  ({ id: wid, date: WED, start: `${WED}T${start}`, end: `${WED}T${end}`, title: `Window ${wid}`, category: "growth", criteria: [], itemIds, alerts: [], createdAt: NOW }) as unknown as TimeWindow;

describe("Start, Stop and Complete a plan (slice 63)", () => {
  it("Scenario: Stop a plan without completing it and leave a note", () => {
    const ws = [win("w1", "15:00", "17:00", ["a", "b"])];
    const items = [plan("a", "Write report", { windowId: "w1", due: WED, start: "15:00", time: "16:00" }), plan("b", "Reply to Sam", { windowId: "w1", due: WED })];
    const r = planClockIn(items, ws, "a", `${WED}T15:10`);
    let its = planStop(r.items, "a", `${WED}T15:40`);
    const a = () => its.find((i) => i.id === "a")!;
    // Not done, not running, In progress, the session recorded.
    expect(statusOf(a())).toBe("in_progress");
    expect(a().done).toBeFalsy();
    expect(isClockedIn(a())).toBe(false);
    expect(planSessions(a())).toEqual([{ in: `${WED}T15:10`, out: `${WED}T15:40` }]);
    expect(workedMin(a(), `${WED}T16:00`)).toBe(30);
    // It stays in its window; stopping does not close the window.
    expect(a().windowId).toBe("w1");
    // A note is due until one is saved.
    expect(needsStopNote(a())).toBe(true);
    expect(lastStop(a())).toBeUndefined();
    its = addStopNote(its, "a", { why: " Blocked ", next: "Ask Sam for the numbers", by: `${WED}T16:30` }, `${WED}T15:41`);
    expect(needsStopNote(a())).toBe(false);
    expect(lastStop(a())).toEqual({ at: `${WED}T15:41`, why: "Blocked", next: "Ask Sam for the numbers", by: `${WED}T16:30` });
    // A completion time on the plan's own day becomes its finish time.
    expect(a().time).toBe("16:30");
    // A time in the past is not kept; another day stays in the note only.
    const past = addStopNote(its, "a", { why: "Break", by: `${WED}T15:00` }, `${WED}T15:42`).find((i) => i.id === "a")!;
    expect(lastStop(past)).toEqual({ at: `${WED}T15:42`, why: "Break" });
    const later = addStopNote(its, "a", { by: "2027-03-05T10:00" }, `${WED}T15:42`).find((i) => i.id === "a")!;
    expect(lastStop(later)?.by).toBe("2027-03-05T10:00");
    expect(later.time).toBe("16:30");
    expect(later.due).toBe(WED);
    // When the window ends, a stopped plan is unfinished: it rolls on like any other open plan (slice 59).
    expect(rollOver(r.windows, its, `${WED}T17:05`).items.find((i) => i.id === "a")!.dropped).toBeFalsy();
  });

  it("Scenario: Complete a plan to cross it out, and resume a stopped one", () => {
    const ws = [win("w1", "15:00", "17:00", ["a"])];
    let r = planClockIn([plan("a", "Write report", { windowId: "w1", due: WED })], ws, "a", `${WED}T15:10`);
    let its = planStop(r.items, "a", `${WED}T15:40`);
    its = addStopNote(its, "a", { why: "Interrupted" }, `${WED}T15:40`);
    // Start it again: the first session moves into the history and no note is due while it runs.
    r = planClockIn(its, r.windows, "a", `${WED}T16:00`);
    const a = () => r.items.find((i) => i.id === "a")!;
    expect(a().sessions).toEqual([{ in: `${WED}T15:10`, out: `${WED}T15:40` }]);
    expect(a().clock).toEqual({ in: `${WED}T16:00` });
    expect(needsStopNote(a())).toBe(false);
    expect(workedMin(a(), `${WED}T16:10`)).toBe(40);
    // Complete: now it is done, and both sessions are kept.
    const c = planComplete(r.items, r.windows, "a", `${WED}T16:20`);
    const done = c.items.find((i) => i.id === "a")!;
    expect(statusOf(done)).toBe("done");
    expect(planSessions(done)).toEqual([{ in: `${WED}T15:10`, out: `${WED}T15:40` }, { in: `${WED}T16:00`, out: `${WED}T16:20` }]);
    expect(workedMin(done, `${WED}T18:00`)).toBe(50);
    expect(needsStopNote(done)).toBe(false);
    // The window was clocked in at the first session, and 50 minutes is not faster than planned.
    expect(windowClock(c.windows[0]!, c.items).inAt).toBe(`${WED}T15:10`);
    expect(aheadBy({ ...done, durationMin: 45 }, c.windows[0]!).faster).toBe(0);
    // Slice 110: faster runs from the first start to the finish, breaks included: 15:10 → 16:20 is 70 min, so a
    // 60-min plan is not faster (it was 10 by summed sessions). Done 40 min before the window ends, it is still early.
    expect(aheadBy({ ...done, durationMin: 60 }, c.windows[0]!)).toMatchObject({ faster: 0, early: 40, kind: "early" });
    expect(aheadBy({ ...done, durationMin: 90 }, c.windows[0]!).faster).toBe(20);
    // Its only plan is complete, so the window clocks out.
    expect(c.windows[0]!.clockOut).toBe(`${WED}T16:20`);
  });
});
