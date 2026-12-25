import { describe, expect, it } from "vitest";
import { aheadBy, bankedOn, type PlanItem, type TimeWindow } from "@north/domain";

const D = "2027-03-03";
const win = { id: "w", date: D, start: `${D}T07:30`, end: `${D}T11:30`, title: "1130", category: "growth", criteria: [], itemIds: ["p"], alerts: [], createdAt: `${D}T06:00` } as unknown as TimeWindow;
// The owner's case: planned 08:00–10:20 (2 h 20 min), two sessions of 1 h 53 min in all, completed at 10:35.
const workout = (out: string): PlanItem => ({
  id: "p", kind: "task", text: "Workout", createdAt: `${D}T06:00`, status: "done", done: true, windowId: "w", due: D,
  start: "08:00", time: "10:20", durationMin: 140,
  sessions: [{ in: `${D}T08:00`, out: `${D}T09:10` }], clock: { in: `${D}T${out === "10:35" ? "09:52" : "09:17"}`, out: `${D}T${out}` }, doneAt: `${D}T${out}`,
} as unknown as PlanItem);

describe("A plan finished after its planned finish is late, not faster (slice 110)", () => {
  it("says 15 min late and banks nothing, though fewer minutes were clocked", () => {
    const a = aheadBy(workout("10:35"), win);
    // 70 + 43 = 113 min clocked of 140 planned, but 08:00 → 10:35 is 155 min: breaks count.
    expect(a.faster).toBe(0);
    expect(a.late).toBe(15);
    expect(a.kind).toBeNull();          // not "27 min faster"
    expect(a.minutes).toBe(0);
    expect(bankedOn([win], [workout("10:35")], D)).toBe(0);
  });
  it("still counts a plan that started late and was done quickly as faster", () => {
    const quick = { ...workout("10:35"), sessions: [], clock: { in: `${D}T10:00`, out: `${D}T10:35` }, doneAt: `${D}T10:35` } as PlanItem;
    expect(aheadBy(quick, win)).toMatchObject({ faster: 105, late: 0, kind: "faster" });
  });
  it("still counts a plan done before its planned finish as ahead", () => {
    const a = aheadBy(workout("10:00"), win);
    expect(a.late).toBe(0);
    expect(a.kind).not.toBeNull();
    expect(a.minutes).toBeGreaterThan(0);
  });
});
