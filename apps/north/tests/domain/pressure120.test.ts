import { describe, expect, it } from "vitest";
import { dayPressure, hourPressure, pressure, pressureRange, type PlanItem, type SpendLimit, type TimeWindow } from "@north/domain";

// Synthetic data only: Monday 1 to Sunday 7 March 2027.
const at = "2027-03-01T08:00:00.000Z";
const win = (id: string, d: string, start: string, end: string, extra: Partial<TimeWindow> = {}): TimeWindow => ({
  id, date: d, start: `${d}T${start}`, end: `${d}T${end}`, title: id, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner", createdAt: at, ...extra,
});
const plan = (id: string, d: string, done: boolean, extra: Partial<PlanItem> = {}): PlanItem => ({
  id, kind: "task", text: id, due: d, createdAt: at, status: done ? "done" : "committed", ...(done ? { done: true, doneAt: `${d}T12:00` } : {}), ...extra,
});
const cost = (minor: number) => [{ id: "c", text: "Coffee", amountMinor: minor, kind: "food" as const, status: "spent" as const, at }];
const limit: SpendLimit = { limits: [{ from: "2027-01-01", minor: 10000 }] };

describe("slice 120: the pressure calendar", () => {
  it("Scenario: A day's busy time counts overlapping windows once and leaves rest out", () => {
    const D = "2027-03-01";
    const ws = [win("A", D, "09:00", "11:00"), win("B", D, "10:00", "12:00"), win("S", D, "22:00", "23:30", { rest: true }), win("M", D, "00:00", "23:59", { level: "month" as TimeWindow["level"] })];
    const its = [plan("p1", D, true, { goalId: "g1", sessions: [{ in: `${D}T09:00`, out: `${D}T10:35` }] }), plan("p2", D, false), plan("p3", D, true, { costs: cost(4250) })];
    const d = dayPressure(ws, its, its, limit, D, "2027-03-07");
    expect(d).toMatchObject({ busyMin: 180, windows: 2, plans: 3, done: 2, spent: 4250, limit: 10000, future: false });
    expect(d.donePct).toBeCloseTo(2 / 3);
    // Real worked minutes count for the goal, not the plan's planned length.
    expect(d.goals).toEqual([{ goalId: "g1", minutes: 95 }]);
    // A window past midnight counts on each day for its own part.
    expect(dayPressure([win("N", D, "23:00", "23:59", { end: "2027-03-02T01:00" })], [], [], undefined, "2027-03-02", "2027-03-07").busyMin).toBe(60);
    expect(hourPressure(ws, D).slice(8, 13)).toEqual([0, 60, 60, 60, 0]);
  });

  it("Scenario: The busiest days are compared with the others, and heat is against the busiest day", () => {
    const days = ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05"];
    const len = ["17:00", "13:00", "11:00", "10:00", "09:30"];
    const ws = days.map((d, k) => win(`W${k}`, d, "08:00", len[k]!));
    // Busiest (Mon, 9 h): 1 of 4 done. The other days: 2 of 2 done each.
    const its = [
      plan("a1", days[0]!, true), plan("a2", days[0]!, false), plan("a3", days[0]!, false), plan("a4", days[0]!, false, { costs: cost(15000) }),
      ...days.slice(1).flatMap((d, k) => [plan(`b${k}`, d, true), plan(`c${k}`, d, true)]),
    ];
    const r = pressure(ws, its, its, limit, "2027-03-01", "2027-03-07", "2027-03-05");
    expect(r.busiest?.date).toBe("2027-03-01");
    expect(r.days.map((d) => d.heat)).toEqual([4, 3, 2, 1, 1, 0, 0]);
    expect(r.underPressure).toEqual({ days: 1, done: 1, plans: 4 });
    expect(r.otherDays).toEqual({ days: 4, done: 8, plans: 8 });
    // Only days that have happened count toward the limit; Monday went over.
    expect(r).toMatchObject({ within: 4, limited: 5, spent: 15000 });
    expect(r.days[5]!.future).toBe(true);
    expect(pressureRange("week", "2027-03-04")).toEqual({ from: "2027-03-01", to: "2027-03-07" });
    expect(pressureRange("month", "2027-02-10")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(pressureRange("year", "2027-02-10")).toEqual({ from: "2027-01-01", to: "2027-12-31" });
  });
});
