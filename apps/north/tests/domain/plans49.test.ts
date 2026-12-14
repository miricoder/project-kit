import { describe, expect, it } from "vitest";
import { isClockedIn, planClockIn, planClockOut, rollOver, runningNow, windowClock, type PlanItem, type TimeWindow } from "@north/domain";

const NOW = "2027-03-03T06:00:00.000Z";
const WED = "2027-03-03";
const plan = (pid: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id: pid, kind: "task", text, createdAt: NOW, status: "committed", ...extra });
const win = (wid: string, start: string, end: string, itemIds: string[]) =>
  ({ id: wid, date: WED, start: `${WED}T${start}`, end: `${WED}T${end}`, title: `Window ${wid}`, category: "growth", criteria: [], itemIds, alerts: [], createdAt: NOW }) as unknown as TimeWindow;

describe("Several windows at once (slice 49)", () => {
  it("Scenario: Clock in to plans in several windows at once", () => {
    const ws = [win("w1", "15:00", "16:00", ["a", "b"]), win("w2", "16:00", "17:00", ["c"])];
    const items = [plan("a", "Write report", { windowId: "w1", due: WED }), plan("b", "Reply to Sam", { windowId: "w1", due: WED }), plan("c", "Gym", { windowId: "w2", due: WED })];
    let r = planClockIn(items, ws, "a", `${WED}T15:05`);
    r = planClockIn(r.items, r.windows, "c", `${WED}T15:30`);   // a plan in a later window, before it starts
    expect(r.items.filter(isClockedIn).map((i) => i.id)).toEqual(["a", "c"]);
    // Each window keeps its own clock.
    expect(windowClock(r.windows[0]!, r.items).line).toBe("Clocked in 15:05 · 5 min late · on Write report since 15:05");
    expect(windowClock(r.windows[1]!, r.items).line).toBe("Clocked in 15:30 · 30 min early · on Gym since 15:30");
    expect(r.windows[1]!.clockIn).toBe(`${WED}T15:30`);
    // Running now lists both, earliest first, with their windows.
    expect(runningNow(r.items, r.windows).map((x) => [x.item.id, x.window?.id])).toEqual([["a", "w1"], ["c", "w2"]]);
    // The first window ends: the running plan stays put; the one not clocked in rolls on.
    const ro = rollOver(r.windows, r.items, `${WED}T16:10`);
    expect(ro.items.find((i) => i.id === "a")).toMatchObject({ windowId: "w1", clock: { in: `${WED}T15:05` } });
    expect(ro.items.find((i) => i.id === "b")!.windowId).toBe("w2");
    expect(ro.moved).toBe(1);
    // Clocking out of one leaves the other running.
    const o = planClockOut(ro.items, ro.windows, "a", `${WED}T16:20`);
    expect(o.items.filter(isClockedIn).map((i) => i.id)).toEqual(["c"]);
    expect(runningNow(o.items, o.windows).map((x) => x.item.id)).toEqual(["c"]);
  });
});
