import { describe, expect, it } from "vitest";
import {
  applyDoneWhen, daysMoved, defaultRoutine, effortReport, goalNowMinutes, goalNowPlan, goalStreak, leftToday, newEffortGoal, nextFreeSlot, planGoalNext,
  undoGoalPlan, type PlanItem, type TimeWindow,
} from "@north/domain";

// Synthetic data only. Today is Sunday 27 December 2026; the goal is 120 h, so its 1% is 72 min a day.
const T = "2026-12-27", at = "2026-12-14T08:00:00.000Z";
const routine = defaultRoutine();
const win = (id: string, title: string, start: string, end: string, extra: Partial<TimeWindow> = {}, date = T): TimeWindow =>
  ({ id, date, start: `${date}T${start}`, end: `${date}T${end}`, title, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner", createdAt: at, ...extra });
const done = (id: string, day: string, min: number, goalId = "q"): PlanItem =>
  ({ id, kind: "task", text: "Quantum Computing", due: day, goalId, durationMin: min, status: "done", doneAt: `${day}T12:00:00.000Z`, createdAt: at });
const open = (id: string, windowId: string, min: number): PlanItem => ({ id, kind: "task", text: id, due: T, durationMin: min, windowId, status: "committed", createdAt: at });
const q = newEffortGoal("q", "Quantum Computing", "goal", "2026-12-14", at, { deadline: "2027-06-27", totalMin: 7200 });
let n = 0; const ids = () => `id${++n}`;
/** Met (78 min) every day from 14 Dec to 26 Dec but the days given; 31 min today. */
const history = (missed: string[]) => {
  const out: PlanItem[] = [];
  for (let d = 14; d <= 26; d++) { const day = `2026-12-${d}`; if (!missed.includes(day)) out.push(done(`p${d}`, day, 78)); }
  return [...out, done("today", T, 31)];
};

describe("slice 124: the last pieces of the 1% rule", () => {
  it("Scenario: Do it now starts what is left of today's 1% in the window that is running, or in a new window", () => {
    const items = history([]);
    const r = effortReport(q, items, T);
    expect(leftToday(r)).toBe(41);
    expect(goalNowMinutes(r)).toBe(41);
    const w230 = win("w230", "230", "11:30", "14:30");
    const inWin = goalNowPlan(q, [w230], items, routine, w230, `${T}T12:42`, 41, ids, at);
    expect(inWin.made).toBe(false);
    expect(inWin.windowId).toBe("w230");
    expect(inWin.items.find((i) => i.id === inWin.planId)).toMatchObject({ text: "Quantum Computing", goalId: "q", durationMin: 41, windowId: "w230", due: T });
    expect(inWin.windows[0]!.itemIds).toContain(inWin.planId);
    // No window running: a new one of 41 minutes from now, named after the goal and clocked in.
    const fresh = goalNowPlan(q, [], items, routine, null, `${T}T12:42`, 41, ids, at);
    expect(fresh.made).toBe(true);
    expect(fresh.windows[0]).toMatchObject({ title: "Quantum Computing", start: `${T}T12:42`, end: `${T}T13:23`, clockIn: `${T}T12:42`, itemIds: [fresh.planId] });
    // Met already today: the strip's usual size is used (the pace needed, 73.5 min, up to 75).
    expect(leftToday(effortReport(q, [...items, done("more", T, 60)], T))).toBe(0);
    expect(goalNowMinutes(effortReport(q, [...items, done("more", T, 60)], T))).toBe(75);
  });

  it("Scenario: Plan it puts the minutes in the next free slot, today or else tomorrow", () => {
    const w230 = win("w230", "230", "11:30", "14:30"), evening = win("ev", "Evening study", "17:30", "19:30");
    const busy = open("busy", "w230", 170);
    w230.itemIds.push("busy");
    // 230 is full, so the gap 14:30–17:30 comes before the room in Evening study.
    expect(nextFreeSlot([w230, evening], [busy], routine, `${T}T12:42`, 41)).toEqual({ date: T, start: `${T}T14:30`, freeEnd: `${T}T17:30` });
    const placed = planGoalNext(q, [w230, evening], [busy], routine, `${T}T12:42`, 41, ids, at)!;
    expect(placed.message).toBe("Planned: 41 min at 14:30 today. Your next free slot is 14:30–17:30, so a window “Quantum Computing” 14:30–15:11 is in your day.");
    const made = placed.windows.find((w) => w.id === placed.windowId)!;
    expect(made).toMatchObject({ title: "Quantum Computing", start: `${T}T14:30`, end: `${T}T15:11`, scheduled: true });
    expect(placed.items.find((i) => i.id === placed.planId)).toMatchObject({ goalId: "q", durationMin: 41, windowId: made.id, due: T });
    // Undo takes away only the plan and the window it made; anything changed since stays.
    const edited = placed.items.map((i) => (i.id === "busy" ? { ...i, text: "changed later" } : i));
    expect(undoGoalPlan(placed.windows, edited, placed.planId, placed.windowId)).toEqual({ windows: [w230, evening], items: [{ ...busy, text: "changed later" }] });
    // A window with room comes first when it starts first: the plan goes into it.
    const study = win("st", "Study", "14:30", "17:30", { itemIds: ["s1"] });
    const into = planGoalNext(q, [w230, study, evening], [busy, open("s1", "st", 60)], routine, `${T}T12:42`, 41, ids, at)!;
    expect(into.windowId).toBe("st");
    expect(into.message).toBe("Planned: 41 min at 14:30 in Study, today.");
    expect(into.windows.length).toBe(3);
    expect(undoGoalPlan(into.windows, into.items, into.planId, null).windows.find((w) => w.id === "st")!.itemIds).toEqual(["s1"]);
    // Rest, must-have and closed windows take no plans, and their time is not free.
    const must = win("m", "Chores", "14:30", "17:30", { must: true });
    expect(nextFreeSlot([w230, must, evening], [busy], routine, `${T}T12:42`, 41)).toMatchObject({ start: `${T}T17:30`, windowId: "ev" });
    // Too late today (the waking day ends at 22:00): the first free slot tomorrow.
    expect(nextFreeSlot([], [], routine, `${T}T21:50`, 41)).toEqual({ date: "2026-12-28", start: "2026-12-28T05:30", freeEnd: "2026-12-28T22:00" });
    expect(planGoalNext(q, [], [], routine, `${T}T21:50`, 41, ids, at)!.message).toMatch(/^Planned: 41 min at 05:30 tomorrow\./);
  });

  it("Scenario: The first day missed in a week keeps the streak as its pause day; a second miss that week ends it", () => {
    // Thu 24 Dec missed: the week's pause day keeps the 12 met days in the streak.
    expect(goalStreak(q, history(["2026-12-24"]), T)).toEqual({ streak: 12, pauses: ["2026-12-24"], line: "12-day streak · Thu 24 Dec was your pause day" });
    expect(effortReport(q, history(["2026-12-24"]), T).streak).toBe(12);
    // Sat 26 Dec missed too, in the same week: the streak ends.
    expect(goalStreak(q, history(["2026-12-24", "2026-12-26"]), T).streak).toBe(0);
    // One pause in each week: Wed 16 Dec and Thu 24 Dec.
    expect(goalStreak(q, history(["2026-12-16", "2026-12-24"]), T)).toMatchObject({ streak: 11, pauses: ["2026-12-24", "2026-12-16"] });
    // Two misses in the week of 14 Dec: the streak runs back to the second one only.
    expect(goalStreak(q, history(["2026-12-15", "2026-12-17"]), T)).toMatchObject({ streak: 9, pauses: [] });
    // Nothing missed: no pause day.
    expect(goalStreak(q, history([]), T).line).toBe("13-day streak");
  });

  it("Scenario: Met N of 14 days says what those days really moved", () => {
    // Today is not met yet, so it is not counted: 12 of 13 days met, 12 × 78 = 936 min (15.6 h) of 120 h.
    expect(daysMoved(q, history(["2026-12-24"]), T)).toMatchObject({ met: 12, days: 13, min: 936, line: "Met 12 of 13 days", detail: "those 13 days moved you 13% of the way: 15.6 h of 120 h" });
    // Once today is met it counts, with its minutes.
    expect(daysMoved(q, [...history(["2026-12-24"]), done("more", T, 60)], T)).toMatchObject({ met: 13, days: 14, min: 1027 });
    // A goal kept day by day reads its minutes worked.
    const daily = { ...q, effort: (applyDoneWhen(q.effort!, { unit: "days", amount: 365, dailyMin: 15 }, "2026-12-14") as { effort: NonNullable<typeof q.effort> }).effort };
    const d = daysMoved(daily, history(["2026-12-24"]), T)!;
    expect(d.line).toBe("Met 13 of 14 days");
    expect(d.detail).toBe("16.1 h worked");
    // No target: no line.
    expect(daysMoved(newEffortGoal("s", "Sail", "goal", T, at), [], T)).toBeNull();
  });
});
