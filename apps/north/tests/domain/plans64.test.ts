import { describe, expect, it } from "vitest";
import { comingUp, rollOver, spanDayOf, spanDays, spanLastDay, spansOn, spanTimes, spanWindow, windowLoad, type PlanItem, type TimeWindow } from "@north/domain";

const NOW = "2027-03-03T06:00:00.000Z";
const plan = (id: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text: id, createdAt: NOW, status: "committed", ...extra });

describe("Windows over several days (slice 64)", () => {
  it("Scenario: Plan a window over several days with times", () => {
    const w = spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "h", NOW, { start: "09:00", end: "18:00" });
    expect([w.date, w.start, w.end, w.level]).toEqual(["2027-03-10", "2027-03-10T09:00", "2027-03-15T18:00", "span"]);
    expect(spanTimes(w)).toEqual({ start: "09:00", end: "18:00" });
    expect([spanLastDay(w), spanDays(w)]).toEqual(["2027-03-15", 6]);
    // Whole days still end at the next midnight, as before.
    const whole = spanWindow("span", "2027-03-10", "2027-03-15", "Trip", "t", NOW);
    expect([whole.start, whole.end, spanLastDay(whole), spanDays(whole), spanTimes(whole)]).toEqual(["2027-03-10T00:00", "2027-03-16T00:00", "2027-03-15", 6, undefined]);
    // An end of 00:00 means the end of the last day.
    expect(spanWindow("span", "2027-03-10", "2027-03-15", "T", "x", NOW, { start: "09:00", end: "00:00" }).end).toBe("2027-03-16T00:00");
    // Coming up lists it on its first day with how many days it runs.
    const trip = { ...w, itemIds: ["a"] };
    const items = [plan("a", { windowId: "h", due: "2027-03-10" })];
    const c = comingUp([trip], items, "2027-03-03");
    expect(c.map((x) => [x.date, x.summary])).toEqual([["2027-03-10", "Hyrox Glasgow · 6 days · 1 plan"]]);
    // Like every span, it stays out of timed roll-over and load.
    expect(windowLoad(trip, items).outside).toEqual([]);
    expect(rollOver([trip], items, "2027-03-12T12:00").moved).toBe(0);
  });

  it("Scenario: Each day of a several-day window shows it", () => {
    const w = spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "h", NOW, { start: "09:00", end: "18:00" });
    const week = spanWindow("week", "2027-03-08", "2027-03-14", "Week 10", "wk", NOW);
    for (const d of ["2027-03-10", "2027-03-12", "2027-03-15"]) expect(spansOn([w, week], d).map((x) => x.id)).toEqual(["h"]);
    for (const d of ["2027-03-09", "2027-03-16"]) expect(spansOn([w, week], d)).toEqual([]);
    expect(spanDayOf(w, "2027-03-12")).toEqual({ n: 3, of: 6 });
    expect(spanDayOf(w, "2027-03-15")).toEqual({ n: 6, of: 6 });
    // Back to one day: no longer a span, so other days do not show it.
    const one: TimeWindow = { ...w, level: undefined, start: "2027-03-10T09:00", end: "2027-03-10T18:00" };
    expect(spansOn([one], "2027-03-12")).toEqual([]);
  });
});
