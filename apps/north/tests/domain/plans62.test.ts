import { describe, expect, it } from "vitest";
import { addAhead, addMonths, aheadDate, aheadDays, aheadJumps, aheadWhen, comingUp, looseOn, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only: today is Wednesday 3 March 2027.
const T = "2027-03-03", at = "2027-03-03T09:00:00.000Z";
const win = (id: string, date: string, start: string, end: string, extra: Partial<TimeWindow> = {}): TimeWindow => ({
  id, date, start: `${date}T${start}`, end: `${date}T${end}`, title: id, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner", createdAt: at, ...extra,
});
const plan = (id: string, p: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text: id, status: "committed", createdAt: at, ...p });

describe("slice 62: plan ahead", () => {
  it("Scenario: Plan a window and plans for a day ahead", () => {
    expect(aheadDays(T).map((d) => `${d.label} ${d.day}`)).toEqual(["Tomorrow 4", "Fri 5", "Sat 6", "Sun 7", "Mon 8", "Tue 9", "Wed 10"]);
    const fri = "2027-03-05", deep = win("Deep work", fri, "08:00", "11:00");
    // A time typed puts the plan in Friday's window that covers it; with none, it waits on Friday.
    const a = addAhead([deep], [], "Draft the tax letter 09:00 30m !high", fri, "p1", at)!;
    expect(a.window?.id).toBe("Deep work");
    expect(a.items[0]).toMatchObject({ text: "Draft the tax letter", due: fri, start: "09:00", windowId: "Deep work", priority: "high", durationMin: 30 });
    const b = addAhead(a.windows, a.items, "Call the landlord", fri, "p2", at)!;
    expect(b.window).toBeUndefined();
    expect(b.items[1]).toMatchObject({ due: fri });
    expect(b.items[1]!.windowId).toBeUndefined();
    expect(looseOn(b.windows, b.items, fri).map((i) => i.text)).toEqual(["Call the landlord"]);
    expect(addAhead([], [], "   ", fri, "x", at)).toBeNull();
    // Coming up: only days ahead with windows or plans to do, nearest first.
    const c = comingUp(b.windows, [...b.items, plan("old", { due: "2027-03-01" }), plan("done", { due: "2027-03-08", done: true, status: "done" })], T);
    expect(c).toEqual([{ date: fri, when: "In 2 days", label: "Fri, Mar 5", windows: 1, plans: 2, summary: "Deep work · 2 plans" }]);
    // Rest, closed and week/month/year windows are not listed.
    expect(comingUp([win("R", "2027-03-06", "00:00", "08:00", { rest: true, category: "sleep" }), win("W", "2027-03-07", "00:00", "23:59", { level: "week" })], [], T)).toEqual([]);
  });

  it("Scenario: Jump weeks, months or a year ahead and see what is coming up", () => {
    expect(aheadJumps(T)).toEqual([
      { label: "Next week", date: "2027-03-10" }, { label: "Next month", date: "2027-04-03" },
      { label: "In 3 months", date: "2027-06-03" }, { label: "Next year", date: "2028-03-03" },
    ]);
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-11-15", 3)).toBe("2028-02-15");
    expect(aheadDate("2028-03-03", T)).toBe("Fri, Mar 3, 2028");
    expect(aheadDate("2027-06-12", T)).toBe("Sat, Jun 12");
    expect(["2027-03-04", "2027-03-06", "2027-03-12", "2027-04-01", "2027-06-12", "2028-01-04"].map((d) => aheadWhen(d, T)))
      .toEqual(["Tomorrow", "In 3 days", "Next week", "In 4 weeks", "In 3 months", "In 2028"]);
    const items = [plan("Move house", { due: "2027-06-12" }), plan("Year kickoff", { due: "2028-01-04" }), plan("Gym", { due: "2027-03-08" })];
    expect(comingUp([], items, T).map((c) => `${c.when} · ${c.label} · ${c.summary}`)).toEqual([
      "In 5 days · Mon, Mar 8 · 1 plan", "In 3 months · Sat, Jun 12 · 1 plan", "In 2028 · Tue, Jan 4, 2028 · 1 plan",
    ]);
  });
});
