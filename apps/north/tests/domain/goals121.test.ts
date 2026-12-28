import { describe, expect, it } from "vitest";
import { dayWord, fullDate, goalList, goalsWeek, newEffortGoal, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only. Today is Wednesday 3 March 2027.
const T = "2027-03-03", at = "2027-02-01T08:00:00.000Z";
const win = (id: string, d: string, itemIds: string[] = []): TimeWindow => ({
  id, date: d, start: `${d}T11:30`, end: `${d}T14:30`, title: id, category: "growth", must: false, criteria: [], itemIds, alerts: [], source: "owner", createdAt: at,
});
const plan = (id: string, d: string, goalId: string, inAt: string, out: string, extra: Partial<PlanItem> = {}): PlanItem => ({
  id, kind: "task", text: id, due: d, goalId, createdAt: at, status: "done", done: true, doneAt: `${d}T${out}`, durationMin: 30,
  sessions: [{ in: `${d}T${inAt}`, out: `${d}T${out}` }], windowId: "w230", ...extra,
});

describe("slice 121: the Goals list", () => {
  it("Scenario: A goal's card counts its done sessions, and goals with no plan in a window are listed apart", () => {
    const q = newEffortGoal("q", "Quantum Computing", "goal", "2027-02-01", at, { deadline: "2027-06-27", totalMin: 7200 });
    const sail = newEffortGoal("s", "Learn to sail", "goal", T, at);
    const done = { ...newEffortGoal("d", "Old course", "goal", "2027-01-01", at, { totalMin: 60 }) };
    const items = [
      plan("p1", T, "q", "11:09", "11:40"),
      plan("p2", "2027-03-01", "q", "19:00", "20:35", { windowId: undefined }),
      plan("p3", "2027-02-10", "q", "07:30", "07:55"),
      // Planned but not done: never counts.
      { ...plan("p4", T, "q", "12:00", "12:30"), status: "committed", done: false, doneAt: undefined, sessions: undefined },
      plan("p5", "2027-01-05", "d", "09:00", "10:00", { windowId: undefined }),
    ] as PlanItem[];
    const windows = [win("w230", T), { ...win("Evening", "2027-03-01", ["p2"]), title: "Evening study" }];
    const cards = goalList([sail, q, done], items, windows, T);
    const qc = cards.find((c) => c.goal.id === "q")!;
    expect(qc.group).toBe("active");
    expect(qc.report.doneMin).toBe(31 + 95 + 25);
    // Latest first; a plan is in a window by its windowId or by the window's own list.
    expect(qc.sessions.map((s) => [s.day, s.from, s.to, s.min, s.windowTitle])).toEqual([
      [T, "11:09", "11:40", 31, "w230"], ["2027-03-01", "19:00", "20:35", 95, "Evening study"], ["2027-02-10", "07:30", "07:55", 25, "w230"],
    ]);
    // 14 days, today last; 10 Feb is out of range.
    expect(qc.days14.slice(-3)).toEqual([95, 0, 31]);
    expect(qc.days14.reduce((a, b) => a + b, 0)).toBe(126);
    expect(cards.find((c) => c.goal.id === "s")!.group).toBe("nowindow");
    expect(cards.find((c) => c.goal.id === "d")!.group).toBe("done");
    // Week figures: Monday 1 March to today; days every goal with a target met its 1% (72 min for Quantum).
    const wk = goalsWeek(cards, items, T);
    // 151 min since 1 Feb is behind the straight line to 27 Jun, so it is not on pace.
    expect(qc.report.status).toBe("behind");
    expect(wk).toEqual({ weekMin: 126, daysMet: 1, onPace: 0, withTarget: 1 });
    expect(dayWord(T, T)).toBe("Today");
    expect(dayWord("2027-03-02", T)).toBe("Yesterday");
    expect(dayWord("2027-03-01", T)).toBe("Mon");
    expect(dayWord("2027-02-20", T)).toBe("Sat 20 Feb");
    expect(fullDate("2027-06-27")).toBe("Sun 27 Jun 2027");
  });
});
