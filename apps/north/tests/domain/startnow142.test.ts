import { describe, expect, it } from "vitest";
import { isClockedIn, startNowFrom, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic only (slice 142): a plan in tomorrow's window, started now.
const today = { id: "w1", title: "Evening", date: "2027-03-03", start: "2027-03-03T21:00", end: "2027-03-03T23:00", itemIds: [], createdAt: "2027-03-03T20:00" } as unknown as TimeWindow;
const later = { id: "w2", title: "Morning", date: "2027-03-04", start: "2027-03-04T09:00", end: "2027-03-04T11:00", itemIds: ["p1"], createdAt: "2027-03-03T20:00" } as unknown as TimeWindow;
const plan = { id: "p1", kind: "task", text: "Draft the talk", windowId: "w2", due: "2027-03-04", createdAt: "2027-03-03T20:00" } as unknown as PlanItem;

describe("slice 142: start a later day's plan now", () => {
  it("Scenario: Starting tomorrow's plan now moves it into the window running now and clocks in", () => {
    const r = startNowFrom([plan], [today, later], "p1", "2027-03-03T21:05");
    const it = r.items[0]!;
    expect(r.from).toBe("2027-03-04");
    expect(r.window?.id).toBe("w1");
    expect(it.windowId).toBe("w1");
    expect(it.due).toBe("2027-03-03");
    expect(isClockedIn(it)).toBe(true);
    expect(it.clock).toEqual({ in: "2027-03-03T21:05" });
    expect(r.windows.find((w) => w.id === "w2")!.itemIds).toEqual([]);
    expect(r.windows.find((w) => w.id === "w1")!.clockIn).toBe("2027-03-03T21:05");
    expect(it.log?.at(-1)).toMatchObject({ outcome: "moved", to: "2027-03-03T21:05" });
  });
  it("Scenario: With no window running, it moves to today without a window and still clocks in", () => {
    const r = startNowFrom([plan], [later], "p1", "2027-03-03T19:00");
    expect(r.window).toBeUndefined();
    expect(r.items[0]!.windowId).toBeUndefined();
    expect(r.items[0]!.due).toBe("2027-03-03");
    expect(isClockedIn(r.items[0]!)).toBe(true);
  });
});
