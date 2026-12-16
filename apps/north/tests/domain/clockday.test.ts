import { describe, expect, it } from "vitest";
import { planClockIn, planStop, windowClock, type PlanItem, type TimeWindow } from "@north/domain";

const at = "2026-12-15T06:00:00.000Z";
const win = (date: string, start: string, end: string, extra: Partial<TimeWindow> = {}) =>
  ({ id: "W", date, start: `${date}T${start}`, end: `${date}T${end}`, title: "Work & Personal", category: "growth", criteria: [], itemIds: ["d"], alerts: [], createdAt: at, ...extra }) as unknown as TimeWindow;
const demo = (extra: Partial<PlanItem> = {}): PlanItem => ({ id: "d", kind: "task", text: "Demo Review & Coffee", windowId: "W", due: "2026-12-16", start: "12:30", time: "13:30", status: "in_progress", createdAt: at, ...extra });

/** Owner bug 2026-12-16: "Clocked in Tue 18:19 · 18 h 11 min early · out 00:00 · 22 h 30 min early · 22 h 30 min won · 1 show-up". */
describe("A window's clock only counts work on its own day", () => {
  it("yesterday's session is not today's clock-in, clock-out, minutes won or show-up", () => {
    // As stored on the owner's phone: worked Tue 18:19–Wed 00:00, the window kept that clock-in and an automatic clock-out.
    const w = win("2026-12-16", "12:30", "22:30", { clockIn: "2026-12-15T18:19", clockOut: "2026-12-16T00:00" });
    const d = demo({ clock: { in: "2026-12-15T18:19", out: "2026-12-16T00:00" }, habit: { showUps: ["2026-12-16"] } });
    const c = windowClock(w, [d]);
    expect(c.line).toBe("");
    expect([c.inAt, c.outAt, c.wonMin]).toEqual([undefined, undefined, 0]);
  });
  it("starting again today clocks the window in today, and a session ending at midnight shows up on the day it began", () => {
    const w = win("2026-12-16", "12:30", "22:30");
    const d = demo({ clock: { in: "2026-12-15T18:19", out: "2026-12-16T00:00" } });
    const r = planClockIn([d], [w], "d", "2026-12-16T12:40");
    expect(windowClock(r.windows[0]!, r.items).line).toBe("Clocked in 12:40 · 10 min late · on Demo Review & Coffee since 12:40");
    // A session from 23:00 to 00:00 counts as a show-up on the day it started.
    const late = planStop(planClockIn([demo()], [w], "d", "2026-12-15T23:00").items, "d", "2026-12-16T00:00")[0]!;
    expect(late.habit?.showUps).toEqual(["2026-12-15"]);
  });
});
