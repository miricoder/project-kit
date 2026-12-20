import { describe, expect, it } from "vitest";
import {
  applyTarget, closeGoal, effortReport, extendGoal, habitWeeks, linkedPlans, newEffortGoal, parseTarget, planEffortMin, promoteLabel, targetMessage, todayGoals,
  type PlanItem,
} from "@north/domain";

const AT = "2027-03-01T08:00:00.000Z";
const TODAY = "2027-03-10";
const plan = (id: string, extra: Partial<PlanItem>): PlanItem => ({ id, kind: "task", text: id, status: "committed", createdAt: AT, ...extra });
const done = (id: string, goalId: string, day: string, min: number, extra: Partial<PlanItem> = {}) => plan(id, { goalId, due: day, durationMin: min, status: "done", done: true, doneAt: `${day}T18:00`, ...extra });

describe("Goals with the 1% rule (slice 92)", () => {
  it("counts only finished work, clocked minutes over planned ones", () => {
    expect(planEffortMin(plan("a", { durationMin: 60 }))).toBe(60);
    expect(planEffortMin(plan("b", { start: "09:00", time: "10:30" }))).toBe(90);
    expect(planEffortMin(plan("c", { durationMin: 60, sessions: [{ in: "2027-03-10T09:00", out: "2027-03-10T09:40" }] }))).toBe(40);
    const g = newEffortGoal("g", "Finish an online course", "goal", "2027-03-01", AT, { totalMin: 180 * 60, deadline: "2027-08-31" });
    const r = effortReport(g, [done("d1", "g", TODAY, 60), plan("p1", { goalId: "g", due: TODAY, durationMin: 120, status: "tbd" })], TODAY);
    expect(r.doneMin).toBe(60);
  });
  it("a day is met at 1% of the target, with pace needed shown beside it", () => {
    const g = newEffortGoal("g", "Finish an online course", "goal", "2027-03-01", AT, { totalMin: 180 * 60, deadline: "2027-08-31" });
    const r = effortReport(g, [done("d1", "g", TODAY, 108)], TODAY);
    expect(r.floor).toBe(108);
    expect(r.day).toEqual({ min: 108, target: 108, met: true });
    expect(r.week.target).toBeCloseTo(756);
    expect(r.week.met).toBe(false);
    expect(r.pacePct).toBeGreaterThan(0.005);
    expect(r.streak).toBe(1);
  });
  it("a short deadline needs far more than 1% a day and says behind", () => {
    const g = newEffortGoal("b", "Update the résumé and apply", "goal", "2027-03-08", AT, { totalMin: 10 * 60, deadline: "2027-03-14" });
    const r = effortReport(g, [done("x", "b", "2027-03-09", 60)], TODAY);
    expect(r.day.met).toBe(false);
    expect(r.status).toBe("behind");
    expect(Math.round((r.pacePct ?? 0) * 100)).toBe(18);
  });
  it("ahead shows the surplus over the floor; past the deadline is overdue until extended or closed", () => {
    const g = newEffortGoal("g", "Course", "goal", "2027-03-01", AT, { totalMin: 6000, deadline: "2027-04-30" });
    const items = Array.from({ length: 10 }, (_, k) => done(`d${k}`, "g", `2027-03-${String(k + 1).padStart(2, "0")}`, 150));
    const r = effortReport(g, items, TODAY);
    expect(r.status).toBe("ahead");
    expect(r.todayPct).toBeCloseTo(0.025);
    expect(r.surplusMin).toBe(90);
    expect(r.streak).toBe(10);
    const late = effortReport(g, items, "2027-05-05");
    expect(late.status).toBe("overdue");
    expect(effortReport(extendGoal(g, "2027-06-10", AT), items, "2027-05-05").status).not.toBe("overdue");
    expect(effortReport(closeGoal(g, "2027-05-05", AT), items, "2027-05-05").status).toBe("closed");
  });
  it("a goal measured in steps adds up its steps, and a goal with no target asks for one", () => {
    const c = newEffortGoal("c", "Sort out a family housing matter", "goal", TODAY, AT);
    expect(effortReport(c, [], TODAY).status).toBe("no-target");
    const steps = { ...c, effort: { ...c.effort!, milestones: [{ date: "2027-03-20", text: "Call the council", minutes: 60 }, { date: "2027-04-01", text: "Forms", minutes: 120 }] } };
    expect(effortReport(steps, [], TODAY).total).toBe(180);
  });
  it("labels count plans carrying their name, and promoting one keeps its done minutes", () => {
    const l = newEffortGoal("l", "Errands", "label", TODAY, AT, { totalMin: 180 });
    const items = [done("e1", "", TODAY, 60, { goalId: undefined, category: "errands" }), done("e2", "", "2027-03-09", 60, { goalId: undefined, category: "Errands" }), plan("o", { category: "Other" })];
    expect(linkedPlans(l, items).map((i) => i.id)).toEqual(["e1", "e2"]);
    expect(effortReport(l, items, TODAY).doneMin).toBe(120);
    const p = promoteLabel(l, items, AT);
    expect(p.goal.effort!.kind).toBe("goal");
    expect(effortReport(p.goal, p.items, TODAY).doneMin).toBe(120);
  });
  it("the Claude message carries names, dates and hours only, and a valid reply is read", () => {
    const g = newEffortGoal("g", "Finish an online course", "goal", "2027-03-01", AT, { deadline: "2027-08-31" });
    const m = targetMessage(g, [], TODAY);
    expect(m).toContain("Goal: Finish an online course · Kind: long term · Deadline: 2027-08-31");
    expect(m).toContain("NORTH-TARGET v1");
    expect(m).not.toMatch(/\$|balance|account/i);
    const reply = "Sure!\n```\nNORTH-TARGET v1\ntotal_hours: 180\nweekly_hours: 7\nmilestones:\n- 2027-04-30 | Modules 1–3 | 40\nfirst_plans:\n- Module 1 reading | 60\nnotes: steady pace\n```";
    const r = parseTarget(reply);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.reply).toEqual({ totalMin: 10800, weeklyMin: 420, milestones: [{ date: "2027-04-30", text: "Modules 1–3", minutes: 2400 }], firstPlans: [{ text: "Module 1 reading", minutes: 60 }], notes: "steady pace" });
    const a = applyTarget(g, r.reply, TODAY, () => "np", AT);
    expect(a.goal.effort).toMatchObject({ totalMin: 10800, weeklyMin: 420, source: "claude" });
    expect(a.plans[0]).toMatchObject({ text: "Module 1 reading", durationMin: 60, goalId: "g", due: TODAY });
  });
  it("a broken or edited reply is refused with the reason", () => {
    expect(parseTarget("total_hours: 10")).toEqual({ ok: false, error: expect.stringMatching(/No NORTH-TARGET v1 block/) });
    expect(parseTarget("NORTH-TARGET v1\nweekly_hours: 5")).toEqual({ ok: false, error: "total_hours is missing." });
    expect(parseTarget("NORTH-TARGET v1\ntotal_hours: lots")).toMatchObject({ ok: false });
    expect(parseTarget("NORTH-TARGET v1\ntotal_hours: 5\nmilestones:\n- next week | x | 2")).toMatchObject({ ok: false, error: expect.stringMatching(/Milestone line/) });
    expect(parseTarget("NORTH-TARGET v1\ntotal_hours: 5\nbudget: 900")).toMatchObject({ ok: false, error: expect.stringMatching(/Unknown line "budget"/) });
  });
  it("Plan mode's strip shows today's goals first and folds the rest", () => {
    const a = newEffortGoal("a", "Course", "goal", "2027-03-01", AT, { totalMin: 6000 });
    const b = newEffortGoal("b", "Résumé", "goal", "2027-03-08", AT, { totalMin: 600, deadline: "2027-03-14" });
    const items = Array.from({ length: 7 }, (_, k) => done(`d${k}`, "a", `2027-03-${String(k + 4).padStart(2, "0")}`, 120));
    const s = todayGoals([a, b], items, TODAY);
    expect(s.due.map((x) => x.goal.id)).toEqual(["b"]);
    expect(s.rest.map((x) => x.goal.id)).toEqual(["a"]);
  });
  it("a habit aims 1% better than last week", () => {
    const h = (id: string, day: string, min: number) => done(id, "a", day, min, { text: "Read 20 pages", repeat: "daily", habit: {} });
    const w = habitWeeks([h("1", "2027-03-02", 100), h("2", "2027-03-08", 60), h("3", "2027-03-09", 42)], TODAY);
    expect(w).toEqual([{ text: "Read 20 pages", goalId: "a", thisWeek: 102, lastWeek: 100, target: 101, met: true, showUps: 2 }]);
  });
});
