import { describe, expect, it } from "vitest";
import { alertLabel, alertsCalendar, cleanAlerts, goalTargets, nudges, nudgesDue, planTarget, upcomingNudges, newGoal, type Goal, type PlanItem } from "@north/domain";

const AT = "2027-01-01T08:00:00.000Z";
const goal = (init: Partial<Goal>): Goal => newGoal("g1", "Synthetic City 10K", AT, 0, { decision: "decided", inPlan: true, costs: { event: 15000, flight: 25000 }, place: "Sample City", ...init });

describe("Reminders before a deadline", () => {
  it("Scenario: Choose how many reminders a plan gets and when", () => {
    const plan: PlanItem = { id: "p1", kind: "task", text: "Pay the deposit", due: "2027-03-10", time: "18:00", priority: "high", alerts: [1440, 0, 120, 1440], createdAt: AT };
    const t = planTarget(plan)!;
    expect(t.alerts).toEqual([1440, 120, 0]);
    const ns = nudges(t);
    expect(ns.map((n) => n.at)).toEqual(["2027-03-09T18:00", "2027-03-10T16:00", "2027-03-10T18:00"]);
    expect(ns.map((n) => n.title)).toEqual(["◆ Pay the deposit · in 1 day", "◆ Pay the deposit · in 2 hours", "◆ Pay the deposit · now"]);
    expect(ns[0]!.body).toBe("High priority · due 18:00");
    // A plan without a time is due at 09:00 on its day; done plans have no reminders.
    expect(nudges(planTarget({ ...plan, time: undefined, alerts: [4320] })!)[0]!.at).toBe("2027-03-07T09:00");
    expect(planTarget({ ...plan, done: true })).toBeNull();
    expect(planTarget({ id: "p2", kind: "note", text: "Someday", createdAt: AT })).toBeNull();
    // Custom amounts read naturally.
    expect([alertLabel(90), alertLabel(2880), alertLabel(30240), alertLabel(0)]).toEqual(["90 minutes before", "2 days before", "3 weeks before", "At the time"]);
    expect(cleanAlerts([-5, 1.5, 999999999, 60])).toEqual([60]);
  });

  it("Scenario: A goal reminds me before it starts and before I must decide", () => {
    const decided = goalTargets(goal({ from: "2027-02-04", to: "2027-02-07" }));
    expect(decided).toHaveLength(1);
    const ns = nudges(decided[0]!);
    expect(ns.map((n) => n.at)).toEqual(["2027-01-21T09:00", "2027-01-28T09:00", "2027-02-03T09:00"]);
    expect(ns[1]!.title).toBe("⚑ Synthetic City 10K · in 1 week");
    expect(ns[1]!.body).toBe("Decided · $400 · Sample City");
    expect(ns[2]!.motivation).toMatch(/Final stretch/);
    const open = goalTargets(goal({ decision: "waiting", waitingFor: "tickets", decideBy: "2027-01-20", from: "2027-02-04", decideAlerts: [0] }));
    expect(open.map((t) => t.kind)).toEqual(["goal", "decide"]);
    expect(nudges(open[1]!)[0]!.title).toBe("? Synthetic City 10K · decide today");
    expect(open[1]!.detail).toBe("Waiting for tickets · $400 · Sample City");
    expect(goalTargets(goal({ decision: "dropped", from: "2027-02-04" }))).toEqual([]);
    expect(goalTargets(goal({ from: undefined }))).toEqual([]);
  });

  it("Scenario: Each reminder reaches my phone with NORTH closed, in NORTH's style", () => {
    const targets = goalTargets(goal({ from: "2027-02-04", to: "2027-02-07", alerts: [10080, 1440] }));
    const ics = alertsCalendar(targets, "2027-01-29T12:00", AT, "https://north.example/")!;
    // The goal itself spans its days; only the alert still ahead (1 day before) is added.
    expect(ics).toContain("DTSTART;VALUE=DATE:20270204");
    expect(ics).toContain("DTEND;VALUE=DATE:20270208");
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(1);
    expect(ics).toContain("SUMMARY:⚑ Synthetic City 10K · in 1 day");
    expect(ics).toContain("DTSTART:20270203T090000");
    expect(ics).toContain("LOCATION:Decided · $400 · Sample City");
    expect(ics).toContain("URL:https://north.example/#/goals");
    expect(ics).not.toContain("in 1 week");
    // Nothing left to remind about: no file.
    expect(alertsCalendar(targets, "2027-03-01T00:00", AT, "https://north.example/")).toBeNull();
  });

  it("Scenario: NORTH notifies each reminder once while open", () => {
    const items: PlanItem[] = [{ id: "p1", kind: "task", text: "Call the bank", due: "2027-03-10", time: "10:00", alerts: [60, 0], createdAt: AT }];
    const goals = [goal({ from: "2027-03-11", alerts: [1440] })];
    expect(nudgesDue(items, goals, "2027-03-10T08:00", "2027-03-10T09:05").map((n) => n.title).sort()).toEqual(["⚑ Synthetic City 10K · in 1 day", "◆ Call the bank · in 1 hour"].sort());
    expect(nudgesDue(items, goals, "2027-03-10T09:05", "2027-03-10T10:00").map((n) => n.title)).toEqual(["◆ Call the bank · now"]);
    expect(upcomingNudges(items, goals, "2027-03-10T09:30").map((n) => n.at)).toEqual(["2027-03-10T10:00"]);
  });
});
