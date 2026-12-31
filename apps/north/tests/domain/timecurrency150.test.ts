import { describe, expect, it } from "vitest";
import {
  defaultRoutine, freeMinutes, hourValue, ledgerChip, multOf, planLedger, timeKindOf, timeFieldsProblem, timeSinks, timeSpan, timeToday, topRoi, usualMult, wealthAhead,
  type PlanItem, type TimeWindow,
} from "@north/domain";

const D = "2027-04-01"; // a Thursday
const usd = (m: number) => `$${(m / 100).toFixed(2)}`;
const plan = (o: Partial<PlanItem> & { id: string; text: string }): PlanItem => ({ kind: "task", createdAt: `${D}T08:00:00Z`, due: D, ...o } as PlanItem);
const win = (o: Partial<TimeWindow> & { id: string }): TimeWindow => ({ date: D, start: `${D}T09:00`, end: `${D}T12:00`, title: "Work", category: "work", must: false, criteria: [], itemIds: [], alerts: [], createdAt: "", ...o } as TimeWindow);

const deep = plan({ id: "p1", text: "Client strategy deep dive", durationMin: 120, windowId: "w1", sessions: [{ in: `${D}T09:00`, out: `${D}T11:00` }], status: "done", done: true,
  costs: [{ id: "c1", text: "Coffee", amountMinor: 580, kind: "food", status: "spent", at: `${D}T09:00` }] });
const inbox = plan({ id: "p2", text: "Inbox zero", durationMin: 60, windowId: "w1", sessions: [{ in: `${D}T11:00`, out: `${D}T12:00` }] });
const walk = plan({ id: "p3", text: "Walk", durationMin: 30, status: "done", done: true, doneAt: `${D}T13:00:00` });
const items = [deep, inbox, walk];
const windows = [win({ id: "w1" })];

describe("Time as currency (slice 150)", () => {
  it("Scenario: Each plan has a kind of time and a multiplier, yours or a simple guess", () => {
    expect(timeKindOf(deep, windows[0])).toEqual({ kind: "deep", guessed: true });
    expect(timeKindOf(inbox, null).kind).toBe("shallow");
    expect(timeKindOf(plan({ id: "x", text: "Thing" }), win({ id: "w", category: "growth" })).kind).toBe("deep");
    expect(timeKindOf(plan({ id: "x", text: "Thing" }), null).kind).toBe("admin");
    expect(timeKindOf({ ...inbox, timeKind: "learning" }, null)).toEqual({ kind: "learning", guessed: false });
    expect(multOf({}, "deep")).toBe(1.4);
    expect(multOf({ mult: 9 }, "deep")).toBe(1.5);
    expect(multOf({ mult: 1.5 }, "recovery")).toBe(0);
    expect(timeFieldsProblem({ mult: 2 })).toMatch(/0.5× to 1.5×/);
    expect(timeFieldsProblem({ mult: 1.2, worthMinor: 0 })).toBeNull();
  });

  it("Scenario: A plan shows money and time on one chip", () => {
    const l = planLedger(deep, windows[0], `${D}T15:00`, 5000);
    expect(l).toMatchObject({ kind: "deep", mult: 1.4, actualMin: 120, effMin: 168, moneyMinor: 580, valueMinor: 14000 });
    expect(ledgerChip(l, usd)).toBe("$5.80 · 2h · Deep 1.4×");
    const p = planLedger(plan({ id: "y", text: "Pay bills", durationMin: 25 }), null, `${D}T15:00`, null);
    expect(ledgerChip(p, usd)).toBe("25m · Admin 1.0×");
    expect(ledgerChip(planLedger(walk, null, `${D}T15:00`, null), usd)).toBe("30m · Recovery");
  });

  it("Scenario: Free time is the waking day less fixed commitments", () => {
    const r = defaultRoutine();
    expect(freeMinutes(r, D)).toBe(240);
    expect(freeMinutes(r, "2027-04-03")).toBe(930);
    expect(freeMinutes(r, D, 18 * 60)).toBe(180);
    expect(freeMinutes(r, D, 23 * 60)).toBe(0);
  });

  it("Scenario: Today counts spent, effective hours, score and what is left", () => {
    const t = timeToday(items, windows, defaultRoutine(), D, `${D}T18:00`, undefined, 5000);
    expect(t).toMatchObject({ leftMin: 180, spentMin: 210, effMin: 210, score: 78, mult: 1.17 });
    expect(t.wealthEh).toBe(3.5);
    expect(t.valueLeftMinor).toBe(17500);
  });

  it("Scenario: A span adds up by kind against the budget and warns", () => {
    const s = timeSpan(items, windows, D, D, `${D}T18:00`, { budgets: { shallow: 30 } }, null);
    const k = Object.fromEntries(s.kinds.map((x) => [x.kind, x]));
    expect(k.deep).toMatchObject({ actualMin: 120, effMin: 168, budgetMin: 120, plans: ["p1"] });
    expect(k.shallow).toMatchObject({ actualMin: 60, effMin: 42 });
    expect(k.recovery!.actualMin).toBe(30);
    expect(s).toMatchObject({ spentMin: 210, recoveryMin: 30, moneyMinor: 580, valueMinor: null });
    expect(s.alerts).toEqual(["Shallow work is 30m over its budget."]);
    expect(s.byDay[0]!.min.deep).toBe(120);
    const week = timeSpan(items, windows, "2027-03-29", "2027-04-04", `${D}T18:00`, undefined, null);
    expect(week.days).toBe(7);
    expect(week.kinds.find((x) => x.kind === "deep")!.budgetMin).toBe(840);
  });

  it("Scenario: Your hourly value is yours, else your income's", () => {
    expect(hourValue({ hourMinor: 5000 }, 3875)).toEqual({ minor: 5000, from: "you" });
    expect(hourValue(undefined, 3875)).toEqual({ minor: 3875, from: "income" });
    expect(hourValue({}, null)).toEqual({ minor: null, from: "none" });
  });

  it("Scenario: Wealth ahead, the best return and the time sinks", () => {
    const ahead = wealthAhead([...items, plan({ id: "f", text: "Plan Q3", due: "2027-04-02", durationMin: 60 })], windows, defaultRoutine(), D, `${D}T18:00`, 3);
    expect(ahead.map((x) => x.date)).toEqual([D, "2027-04-02", "2027-04-03"]);
    expect(ahead[1]!.eh).toBe(3.5);
    expect(ahead[2]!.eh).toBe(18.1);
    expect(usualMult([], [], D, `${D}T18:00`)).toBe(1);
    const roi = topRoi([{ ...deep, worthMinor: 70000 }, inbox], windows, `${D}T18:00`, 5000);
    expect(roi.map((x) => [x.item.id, x.ledger.roi])).toEqual([["p1", 5]]);
    expect(timeSinks(items, windows, D, D, `${D}T18:00`).map((x) => x.item.id)).toEqual(["p2"]);
  });
});
