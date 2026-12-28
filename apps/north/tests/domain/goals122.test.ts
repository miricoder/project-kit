import { describe, expect, it } from "vitest";
import { applyDoneWhen, burnUp, doneWhenWords, effortReport, fullDate, goalActions, goalList, goalPace, newEffortGoal, spanEnd, type PlanItem } from "@north/domain";

// Synthetic data only. Today is Wednesday 3 March 2027.
const T = "2027-03-03", at = "2027-02-01T08:00:00.000Z";
const plan = (id: string, d: string, goalId: string, inAt: string, out: string): PlanItem => ({
  id, kind: "task", text: id, due: d, goalId, createdAt: at, status: "done", done: true, doneAt: `${d}T${out}`, durationMin: 30, sessions: [{ in: `${d}T${inAt}`, out: `${d}T${out}` }],
});

describe("slice 122: one goal's page", () => {
  it("Scenario: Done when sets the target, real minutes count past the 1%, and a goal keeps its own action items", () => {
    // Hours: 120 h by 27 Jun. 1% a day is 72 min; 1 h 35 min counts in full, 23 min past the 1%.
    const q = newEffortGoal("q", "Quantum Computing", "goal", T, at);
    const h = applyDoneWhen(q.effort!, { unit: "hours", amount: 120, by: "2027-06-27" }, T);
    expect(h.ok && h.effort.totalMin).toBe(7200);
    const qg = { ...q, effort: (h as { effort: typeof q.effort }).effort };
    const items = [plan("a", T, "q", "11:30", "12:01"), plan("b", T, "q", "12:05", "13:40")];
    const [c] = goalList([qg], items, [], T);
    expect(c!.report.floor).toBe(72);
    expect(c!.report.doneMin).toBe(126);
    expect(c!.report.surplusMin).toBe(54);
    const p = goalPace(c!, T);
    expect(p.leftMin).toBe(7074);
    expect(Math.round(p.avg7)).toBe(18);
    expect(p.finish).toBe("2028-03-30");
    expect(p.early).toBe(-277);
    const b = burnUp(c!, T);
    expect([b.from, b.to, b.worked.at(-1)!.min, b.needed]).toEqual([T, "2027-06-27", 126, [{ day: T, min: 0 }, { day: "2027-06-27", min: 7200 }]]);

    // Keep at it 365 days, 15 min a day: the day is met by 15 min, done only when the span is over.
    expect(spanEnd("2027-01-01", "days", 365)).toBe("2027-12-31");
    expect(spanEnd("2027-01-31", "months", 1)).toBe("2027-02-28");
    const d = applyDoneWhen(qg.effort!, { unit: "days", amount: 365, dailyMin: 15 }, T);
    if (!d.ok) throw new Error(d.error);
    expect([d.effort.totalMin, d.effort.deadline]).toEqual([365 * 15, "2028-03-01"]);
    expect(doneWhenWords(d.effort, fullDate)).toBe("365 days of 15 min a day");
    const dg = { ...qg, effort: d.effort };
    const [dc] = goalList([dg], items, [], T);
    expect([dc!.report.floor, dc!.report.day.met]).toEqual([15, true]);
    expect(goalPace(dc!, T)).toMatchObject({ daysMet: 1, spanDays: 365 });
    // All minutes in early is not done before the span ends.
    const lots = Array.from({ length: 10 }, (_, k) => plan(`x${k}`, T, "q", "00:00", "23:59"));
    expect(effortReport(dg, lots, T).status).not.toBe("done");
    expect(effortReport(dg, lots, "2028-03-01").status).toBe("done");
    // By a date, so many minutes a day.
    const bd = applyDoneWhen(qg.effort!, { unit: "date", by: "2027-03-12", dailyMin: 20 }, T);
    expect(bd.ok && [bd.effort.totalMin, doneWhenWords(bd.effort, fullDate)]).toEqual([200, "20 min a day to Fri 12 Mar 2027"]);
    // Bad entries change nothing.
    expect(applyDoneWhen(qg.effort!, { unit: "days", amount: 365, dailyMin: 0 }, T)).toEqual({ ok: false, error: "Minutes a day must be between 1 and 1440." });
    expect(applyDoneWhen(qg.effort!, { unit: "date", by: "2027-03-02", dailyMin: 15 }, T).ok).toBe(false);
    expect(applyDoneWhen(qg.effort!, { unit: "hours", amount: 0 }, T).ok).toBe(false);

    // Action items: add, tick, remove; a blank one is not added.
    let g = goalActions(qg, { add: "  Build a 2-qubit circuit " }, "i1", at);
    g = goalActions(g, { add: "   " }, "i2", at);
    g = goalActions(g, { add: "Read chapter 2" }, "i3", at);
    g = goalActions(g, { toggle: "i1" }, "", at);
    expect(g.effort!.actions!.map((a) => [a.text, !!a.done])).toEqual([["Build a 2-qubit circuit", true], ["Read chapter 2", false]]);
    expect(goalActions(g, { remove: "i3" }, "", at).effort!.actions!.length).toBe(1);
    // The 1% rule is unchanged for hours goals with no Done when set.
    const old = newEffortGoal("o", "Old", "goal", T, at, { totalMin: 7200 });
    expect(effortReport(old, items, T).floor).toBe(72);
  });
});
