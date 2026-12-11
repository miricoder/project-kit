import { describe, expect, it } from "vitest";
import { buildDay, defaultRoutine, newGoal, planSnapshot, pushNudges, closeWindow, type PlanItem } from "@north/domain";

// Synthetic data only.
const AT = "2026-12-14T07:00:00.000Z";
let n = 0;
const id = () => `id${++n}`;

describe("What NORTH sends to its server (slice 33)", () => {
  it("Reminders sent to the server carry no costs", () => {
    const goal = newGoal("g1", "Synthetic City 10K", AT, 0, { decision: "decided", inPlan: true, costs: { event: 15000, flight: 25000 }, place: "Sample City", from: "2026-12-20", alerts: [1440] });
    const plan: PlanItem = { id: "p1", kind: "task", text: "Pay the deposit", due: "2026-12-14", time: "18:00", alerts: [60], createdAt: AT };
    const windows = buildDay(defaultRoutine(), "2026-12-14", id, AT);
    const list = pushNudges([plan], [goal], windows, "2026-12-14T08:00");
    const goalNudge = list.find((x) => x.id.startsWith("goal:"))!;
    expect(goalNudge).toMatchObject({ at: "2026-12-19T09:00", title: "⚑ Synthetic City 10K · in 1 day", route: "#/goals" });
    expect(JSON.stringify(list)).not.toMatch(/\$|400|Sample City/);
    expect(list.find((x) => x.id.startsWith("plan:"))).toMatchObject({ at: "2026-12-14T17:00", body: expect.stringContaining("due 18:00") });
    // Window close alerts are included, 15 and 5 minutes before each open window closes.
    const work = windows.find((w) => w.title === "Work 9–5")!;
    expect(list.filter((x) => x.id.startsWith(`window:${work.id}:`)).map((x) => x.at)).toEqual(["2026-12-14T16:45", "2026-12-14T16:55"]);
    expect(list.every((x) => /^[\w:.-]{1,160}$/.test(x.id))).toBe(true);
    // Nothing more than 30 days out.
    expect(pushNudges([], [{ ...goal, from: "2027-03-01" }], [], "2026-12-14T08:00")).toEqual([]);
  });

  it("Claude's snapshot holds plans, windows and scores only", () => {
    const r = defaultRoutine();
    let windows = buildDay(r, "2026-12-14", id, AT);
    const growth = windows.find((w) => w.category === "growth")!;
    windows = windows.map((w) => (w.id === growth.id ? { ...w, title: "Deep work", itemIds: ["p1"], criteria: [{ id: "c1", text: "Descriptions", target: 3, count: 2 }] } : w));
    let items: PlanItem[] = [{ id: "p1", kind: "task", text: "Export project photos", due: "2026-12-14", windowId: growth.id, carried: 3, status: "committed", createdAt: AT }];
    ({ windows, items } = closeWindow(windows, items, growth.id, { criteria: { c1: { outcome: "partly", count: 2 } }, focus: 4, carry: { p1: "tomorrow" } }, "2026-12-14T12:00"));
    const s = planSnapshot(r, windows, items, "2026-12-14", AT);
    expect(s).toMatchObject({ version: 1, today: "2026-12-14", weekday: "Mon", routine: { style: "score12", growthWindowMin: 120 } });
    expect(s.routine.mustHaves.find((m) => m.title === "Sleep")).toMatchObject({ start: "22:00", end: "05:30" });
    const deep = s.windows.find((w) => w.title === "Deep work")!;
    expect(deep).toMatchObject({ kind: "growth", criteria: [{ text: "Descriptions", target: 3, count: 2 }], plans: ["Export project photos"], closed: { focus: 4 } });
    expect(s.windows.find((w) => w.title === "Sleep")).toMatchObject({ start: "22:00", end: "05:30", endsNextDay: true });
    expect(s.last7Days.score).toBeCloseTo(0.67, 2);
    expect(s.stuck).toEqual([{ text: "Export project photos", carried: 4 }]);
    expect(Object.keys(s)).not.toEqual(expect.arrayContaining(["transactions", "accounts", "trips", "goals"]));
  });
});
