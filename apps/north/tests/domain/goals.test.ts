import { describe, expect, it } from "vitest";
import { demoWorkspace, emptyWorkspace } from "@north/test-fixtures";
import {
  awayDays, countsInForecast, goalRules, goalTotal, goalWhen, mergeGoals, moveGoal, needsDecision, newGoal, parseGoals, sortGoals, updateGoal,
  GOALS_HEADER, type Goal,
} from "@north/domain";
import { allRules, runForecast, scenarios } from "../../apps/web/src/derive.ts";

// Goals (owner request 2026-12-07). Synthetic data only.
const at = "2026-12-07T10:00:00Z", today = "2026-12-07";
const g = (id: string, order: number, x: Partial<Goal> = {}): Goal => ({ ...newGoal(id, `Goal ${id}`, at, order), ...x });

describe("Goals", () => {
  it("Scenario: Rearrange goals in my own order", () => {
    const list = [g("a", 0), g("b", 1), g("c", 2), g("d", 3)];
    const moved = moveGoal(list, "d", 0);
    expect(sortGoals(moved).map((x) => x.id)).toEqual(["d", "a", "b", "c"]);
    expect(sortGoals(moved).map((x) => x.order)).toEqual([0, 1, 2, 3]);
    expect(sortGoals(moveGoal(moved, "a", 3)).map((x) => x.id)).toEqual(["d", "b", "c", "a"]);
    // By date puts dated goals first, undated last; my order is untouched.
    const dated = [g("x", 0, { from: "2027-05-01" }), g("y", 1), g("z", 2, { from: "2027-02-01" })];
    expect(sortGoals(dated, "date").map((x) => x.id)).toEqual(["z", "x", "y"]);
  });

  it("Scenario: See what is decided and what still needs a decision", () => {
    const list = [g("booked", 0, { decision: "booked" }), g("later", 1, { decision: "undecided", decideBy: "2027-03-01" }),
      g("soon", 2, { decision: "waiting", waitingFor: "ticket release", decideBy: "2027-01-10" }), g("gone", 3, { decision: "dropped" })];
    expect(needsDecision(list).map((x) => x.id)).toEqual(["soon", "later"]);
    expect(goalWhen({ from: "2027-02-04", to: "2027-02-07" }, today)).toBe("in 59 days");
    expect(goalWhen({ from: "2026-12-06", to: "2026-12-09" }, today)).toBe("now · day 2 of 4");
    expect(goalWhen({}, today)).toBe("Date to be decided");
  });

  it("Scenario: Record what changed last on a goal", () => {
    const a = g("a", 0, { costs: { event: 14_900 } });
    const b = updateGoal(a, { decision: "decided", inPlan: true, costs: { flight: 25_000 } }, "2026-12-08T09:00:00Z");
    expect(b.history![0]).toEqual({ at: "2026-12-08T09:00:00Z", text: "Undecided → Decided · Cost $149 → $399 · Now counted in the forecast" });
    expect(b.history![1]!.text).toBe("Added");
    expect(goalTotal(b)).toBe(39_900);
    expect(updateGoal(b, { decision: "decided" }, "2026-12-09T00:00:00Z").history).toHaveLength(2);   // no change, no entry
  });

  it("Scenario: Count a goal in the forecast only when I switch it on", () => {
    const base = { ...emptyWorkspace(at), livingPerDayMinor: 0 };
    const race = g("r", 0, { from: "2027-02-04", to: "2027-02-07", decision: "decided", costs: { event: 14_900, flight: 25_000, hotel: 50_100 } });
    const net = (goals: Goal[]) => runForecast({ ...base, goals }, today, 120, scenarios(base)[0]!.scenario, "2026-12-08").totals.expenseMinor;
    expect(net([{ ...race, inPlan: false }])).toBe(0);
    expect(net([{ ...race, inPlan: true }])).toBe(90_000);
    expect(net([{ ...race, inPlan: true, decision: "dropped" }])).toBe(0);
    expect(net([{ ...race, inPlan: true, from: undefined, to: undefined }])).toBe(0);   // no date, not counted
    expect(goalRules({ ...race, inPlan: true }, "chk").map((r) => [r.category, r.schedule])).toEqual([
      ["event", { type: "once", date: "2027-02-04" }], ["fare", { type: "once", date: "2027-02-04" }], ["lodging", { type: "once", date: "2027-02-04" }]]);
  });

  it("Scenario: Living while away replaces daily living at home", () => {
    const base = { ...emptyWorkspace(at), livingPerDayMinor: 10_000 };
    const trip = g("t", 0, { from: "2027-01-10", to: "2027-01-13", inPlan: true, decision: "booked", costs: { living: 64_000 } });
    expect(awayDays([trip])).toEqual(["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13"]);
    const spend = (goals: Goal[]) => runForecast({ ...base, goals }, today, 60, scenarios(base)[0]!.scenario, "2026-12-08").totals.expenseMinor;
    // 4 days at home ($400) are replaced by $640 living away: +$240, not +$640.
    expect(spend([trip]) - spend([])).toBe(24_000);
  });

  it("Scenario: A linked trip's priced flights are not counted twice", () => {
    const ws = demoWorkspace(today, at);
    const trip = ws.trips.find((t) => t.legs.some((l) => (l.fareMinor ?? 0) > 0))!;
    const goal = g("x", 0, { from: "2027-04-01", decision: "booked", inPlan: true, tripId: trip.id, costs: { event: 5_000, flight: 99_900 } });
    const rules = allRules({ ...ws, goals: [goal] }).filter((r) => r.id.startsWith("goal:x:"));
    expect(rules.map((r) => r.category)).toEqual(["event"]);
    expect(countsInForecast(goal)).toBe(true);
  });

  it("Scenario: Import goals from a file", () => {
    const csv = [GOALS_HEADER.join(","),
      "Spring race,2027-02-04,2027-02-07,Testville,booked,high,149,250,501,640,0,,,,",
      "Maybe race,2027-03-11,2027-03-15,Testville,undecided,,205,300,720,800,,,2027-01-15,,",
      "Bad row,2027-31-01,,,decided,,10,,,,,,,,",
      "Christmas trip,,,,waiting,,,900,2040,2970,460,no,,a ticket,"].join("\n");
    const rows = parseGoals(csv);
    expect(rows.map((r) => r.error ?? "ok")).toEqual(["ok", "ok", 'from "2027-31-01" is not a date (YYYY-MM-DD)', "ok"]);
    expect(rows[0]!.goal).toMatchObject({ decision: "booked", inPlan: true, priority: "high", costs: { event: 14_900, flight: 25_000, hotel: 50_100, living: 64_000 } });
    expect(rows[1]!.goal).toMatchObject({ decision: "undecided", inPlan: false, decideBy: "2027-01-15" });
    let n = 0; const ids = () => `id${n++}`;
    const first = mergeGoals([], rows, ids, at);
    expect(first).toMatchObject({ added: 3, updated: 0 });
    // Importing an updated file changes the same goals instead of adding them again.
    const again = mergeGoals(first.goals, parseGoals(csv.replace("Maybe race,2027-03-11,2027-03-15,Testville,undecided", "Maybe race,2027-03-11,2027-03-15,Testville,decided")), ids, "2026-12-09T00:00:00Z");
    expect(again).toMatchObject({ added: 0, updated: 3 });
    expect(again.goals.find((x) => x.name === "Maybe race")!.history![0]!.text).toMatch(/^Undecided → Decided/);
  });
});
