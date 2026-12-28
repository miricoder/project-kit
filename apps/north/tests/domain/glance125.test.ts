import { describe, expect, it } from "vitest";
import { budgetStatus, glanceMoney, glanceNext, glanceOne, glanceTime, ledger, newEffortGoal, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only. Today is Monday 1 March 2027.
const T = "2027-03-01", at = "2027-02-01T08:00:00.000Z";
const win = (id: string, title: string, start: string, end: string, extra: Partial<TimeWindow> = {}): TimeWindow =>
  ({ id, date: T, start: `${T}T${start}`, end: `${T}T${end}`, title, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner", createdAt: at, ...extra });
const plan = (id: string, windowId: string, min: number, extra: Partial<PlanItem> = {}): PlanItem =>
  ({ id, kind: "task", text: id, due: T, durationMin: min, windowId, status: "committed", createdAt: at, ...extra });

describe("slice 125: the glance row on Today", () => {
  it("Scenario: The glance row shows time left, money left, today's 1% and the next window, and each tile opens its details", () => {
    // Time left: planned work left, out of what is planned today.
    const w230 = win("w230", "230", "11:30", "14:30", { itemIds: ["qc", "mail"] });
    const evening = win("ev", "Evening study", "19:00", "21:00");
    const items = [plan("qc", "w230", 72, { text: "Quantum Computing", status: "done", doneAt: `${T}T12:40:00.000Z` }), plan("mail", "w230", 15, { text: "Email the landlord" })];
    const book = ledger([w230, evening], items, T, `${T}T12:42`);
    const t = glanceTime(book);
    expect(t.planned).toBe(book.scheduled);
    expect(t.left).toBe(Math.max(0, book.left));
    expect(glanceTime({ scheduled: 137, done: 31, left: 106 })).toEqual({ planned: 137, done: 31, left: 106 });
    expect(glanceTime({ scheduled: 60, done: 70, left: -10 }).left).toBe(0);

    // Money left: no limit is unknown, never $0; within; over says by how much.
    expect(glanceMoney(budgetStatus(undefined, [], T))).toEqual({ state: "none" });
    const lunch = [plan("lunch", "w230", 0, { costs: [{ id: "c1", text: "Lunch", amountMinor: 2400, kind: "food", status: "spent", at }] })];
    const limit = { limits: [{ from: T, minor: 6000 }] };
    const within = glanceMoney(budgetStatus(limit, lunch, T));
    expect(within).toEqual({ state: "within", left: 3600, limit: 6000 });
    const over = glanceMoney({ state: "over", limit: 6000, left: -800 });
    expect(over).toEqual({ state: "over", over: 800, limit: 6000 });

    // Next: the next window to start; while one runs, the one after it; none left: free until the day ends.
    expect(glanceNext([w230, evening], T, `${T}T09:00`, "22:00")).toEqual({ windowId: "w230", title: "230", start: "11:30" });
    expect(glanceNext([w230, evening], T, `${T}T12:42`, "22:00")).toEqual({ windowId: "ev", title: "Evening study", start: "19:00" });
    expect(glanceNext([w230, evening], T, `${T}T19:30`, "22:00")).toEqual({ free: true, until: "22:00" });
    expect(glanceNext([w230, evening], T, `${T}T22:30`, "22:00")).toEqual({ free: true, until: null });
    // A closed window, or one on another day, is not next.
    expect(glanceNext([{ ...evening, closed: { at: `${T}T12:00`, score: 3 } } as TimeWindow, { ...evening, id: "tm", date: "2027-03-02", start: "2027-03-02T09:00", end: "2027-03-02T10:00" }], T, `${T}T12:42`, "22:00"))
      .toEqual({ free: true, until: "22:00" });
  });

  it("Scenario: 1% today counts goals met and the minutes still to go", () => {
    // 120 h by 27 June: 72 min a day. 31 min done today: 0/1 met, 41 min to go.
    const q = newEffortGoal("q", "Quantum Computing", "goal", "2027-02-01", at, { deadline: "2027-06-27", totalMin: 7200 });
    expect(glanceOne([], [], T)).toBeNull();
    const part = [plan("p1", "w230", 31, { text: "Quantum Computing", goalId: "q", status: "done", doneAt: `${T}T12:00:00.000Z` })];
    const one = glanceOne([q], part, T)!;
    expect(one.goals).toBe(1);
    expect(one.met).toBe(0);
    expect(one.toGo).toBeGreaterThan(0);
    expect(one.pct).toBeGreaterThan(0);
    expect(one.pct).toBeLessThan(1);
    const full = [plan("p2", "w230", 200, { text: "Quantum Computing", goalId: "q", status: "done", doneAt: `${T}T12:00:00.000Z` })];
    expect(glanceOne([q], full, T)).toMatchObject({ goals: 1, met: 1, toGo: 0, pct: 1 });
  });
});
