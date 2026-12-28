import { describe, expect, it } from "vitest";
import { applyDoneWhen, goalDoneLine, goalMinutesPreview, goalsNeedingTime, minuteChoices, newEffortGoal, effortReport, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only. Today is Wednesday 3 March 2027.
const T = "2027-03-03", at = "2027-02-01T08:00:00.000Z";
const w230: TimeWindow = { id: "w", date: T, start: `${T}T11:30`, end: `${T}T14:30`, title: "230", category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner", createdAt: at };
const plan = (id: string, goalId: string | undefined, min: number, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text: id, due: T, goalId, durationMin: min, windowId: "w", status: "committed", createdAt: at, ...extra });

describe("slice 123: how many minutes for this goal", () => {
  it("Scenario: A goal's minutes in a window show the share of the 1%, the finish date and the fit, and the real minutes count after ✓", () => {
    const q = newEffortGoal("q", "Quantum Computing", "goal", T, at, { deadline: "2027-06-27", totalMin: 7200 });
    const sail = newEffortGoal("s", "Learn to sail", "goal", T, at);
    const daily = { ...q, id: "d", name: "Spanish", effort: (applyDoneWhen(q.effort!, { unit: "days", amount: 365, dailyMin: 15 }, T) as { effort: NonNullable<typeof q.effort> }).effort };
    const closed = { ...newEffortGoal("c", "Old", "goal", T, at, { totalMin: 60 }), effort: { ...newEffortGoal("c", "Old", "goal", T, at, { totalMin: 60 }).effort!, closed: T } };
    const label = newEffortGoal("l", "Health", "label", T, at, { totalMin: 600 });
    const other = plan("other", undefined, 50);
    const need = goalsNeedingTime([sail, q, daily, closed as never, label], [other], T);
    expect(need.map((n) => [n.goal.name, n.line])).toEqual([
      ["Quantum Computing", "1% today: 1 h 12 min · 0 min so far"], ["Spanish", "Today: 15 min · 0 min so far"], ["Learn to sail", "No target yet"]]);
    expect(minuteChoices(effortReport(q, [], T), false).map((c) => c.label)).toEqual(["15", "72 · your 1%", "30", "45", "60"]);
    expect(minuteChoices(effortReport(daily, [], T), true).map((c) => c.label)).toEqual(["15 · a day", "30", "45", "60"]);
    expect(minuteChoices(effortReport(sail, [], T), false).map((c) => c.label)).toEqual(["15", "30", "45", "60"]);

    // 72 min: 100% of the 1%, finishing 10 June, 17 days early; 230 has 3 h less the 50 min plan.
    expect(goalMinutesPreview(q, [other], w230, 72, T, `${T}T11:30`)).toMatchObject({
      share: "1 h 12 min is 100% of today’s 1% (1 h 12 min).", finish: "At 1 h 12 min a day you finish Thu 10 Jun, 17 days before Sun 27 Jun.", fit: "Fits in 230: 2 h 10 min free after your other plans.", fits: true });
    expect(goalMinutesPreview(q, [other], w230, 30, T, `${T}T11:30`).share).toBe("30 min is 42% of today’s 1% (1 h 12 min).");
    // Later in the window there is less time left.
    expect(goalMinutesPreview(q, [other], w230, 120, T, `${T}T13:00`)).toMatchObject({ fits: false, fit: "230 has 40 min free after your other plans: this runs 1 h 20 min over." });
    // A finish next year shows the year; a goal kept day by day has no finish line.
    expect(goalMinutesPreview(q, [], w230, 15, T, `${T}T11:30`).finish).toBe("At 15 min a day you finish Sat 24 Jun 2028, 363 days after Sun 27 Jun.");
    expect(goalMinutesPreview(daily, [], w230, 15, T, `${T}T11:30`)).toMatchObject({ share: "15 min is 100% of today’s 15 min.", finish: null });

    // After ✓: worked 31 of the planned 30, all 31 count.
    const done = plan("p", "q", 30, { status: "done", done: true, doneAt: `${T}T12:01`, sessions: [{ in: `${T}T11:30`, out: `${T}T12:01` }] });
    expect(goalDoneLine([q], [other, done], "p", T)).toBe("Quantum Computing: worked 31 min (planned 30 min). All 31 count. 43% of today’s 1% · goal now 31 min of 120 h (0%).");
    expect(goalDoneLine([q], [other, done], "other", T)).toBeNull();
    expect(goalDoneLine([q], [{ ...done, status: "committed", done: false }], "p", T)).toBeNull();
  });
});
