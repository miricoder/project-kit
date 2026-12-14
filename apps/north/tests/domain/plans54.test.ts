import { describe, expect, it } from "vitest";
import { windowLoad, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only: a Personal window 08:30–12:30 on Tuesday 15 December 2026.
const at = "2026-12-14T09:00:00.000Z";
const w = { start: "2026-12-15T08:30", end: "2026-12-15T12:30" } as Pick<TimeWindow, "start" | "end" | "level">;
const plan = (p: Partial<PlanItem>): PlanItem => ({ id: p.text ?? "p", kind: "task", text: "Plan", status: "committed", due: "2026-12-15", createdAt: at, ...p });

describe("slice 54: plans that share time are counted once", () => {
  it("Scenario: Plans whose times overlap inside the window are not over", () => {
    const wod = plan({ text: "WOD", start: "08:30", time: "09:30" }), bcf = plan({ text: "BCF", start: "09:20", time: "12:30" });
    // 1 h + 3 h 10 min, but they share 10 minutes: 4 h of clock time, the window's 4 h.
    expect(windowLoad(w, [wod, bcf])).toEqual({ minutes: 240, outside: [] });
    // Before the change BCF ran to 14:30: past the window, so it is over and named.
    const late = windowLoad(w, [wod, { ...bcf, time: "14:30" }]);
    expect(late.minutes).toBe(360);
    expect(late.outside.map((i) => i.text)).toEqual(["BCF"]);
    // A plan with no time adds its length; one with a start and a length runs that long.
    expect(windowLoad(w, [wod, plan({ text: "Read", durationMin: 45 })]).minutes).toBe(105);
    expect(windowLoad(w, [plan({ text: "Run", start: "12:00", durationMin: 60 })]).outside.map((i) => i.text)).toEqual(["Run"]);
    // Week, month and year windows still add lengths.
    expect(windowLoad({ ...w, level: "week" }, [wod, bcf]).minutes).toBe(250);
    // A window past midnight.
    expect(windowLoad({ start: "2026-12-15T22:00", end: "2026-12-16T01:00" }, [plan({ start: "23:30", time: "00:30" }), plan({ text: "x", start: "00:15", time: "00:45" })])).toEqual({ minutes: 75, outside: [] });
  });
});

describe("slice 55: the clock line says the day when it is another day", () => {
  it("Scenario: Clocked in the day before a window says which day", async () => {
    const { windowClock } = await import("@north/domain");
    const win = { id: "P", date: "2026-12-15", start: "2026-12-15T08:30", end: "2026-12-15T12:30", title: "Personal", category: "growth", must: false, criteria: [], itemIds: ["b"], alerts: [], source: "owner", createdAt: at } as TimeWindow;
    const bcf = plan({ id: "b", text: "BCF", windowId: "P", status: "waiting", clock: { in: "2026-12-14T15:47", out: "2026-12-14T18:12" } });
    expect(windowClock(win, [bcf]).line).toBe("Clocked in Mon 15:47 · 16 h 43 min early");
    const { clockTime } = await import("@north/domain");
    expect([clockTime("2026-12-14T15:47", "2026-12-15"), clockTime("2026-12-15T09:00", "2026-12-15")]).toEqual(["Mon 15:47", "09:00"]);
    // The same day keeps the short form.
    expect(windowClock({ ...win, date: "2026-12-14", start: "2026-12-14T15:30", end: "2026-12-14T19:30" }, [bcf]).line).toBe("Clocked in 15:47 · 17 min late");
  });
});
