import { describe, expect, it } from "vitest";
import { addCost, budgetTotal, costLine, dayCosts, replaceCost, spanWindow, windowsAhead, type TimeWindow } from "@north/domain";

const at = "2027-03-03T10:00:00.000Z";
const trip = spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "trip", at);

describe("Edit a window ahead and Plan ahead (slice 68)", () => {
  it("Scenario: Change a window ahead's tasks and costs at any time", () => {
    const hotel = costLine("c1", at, "Hotel night", "180", "stay", "2027-03-12")!;
    const w = addCost(trip, hotel);
    const edited = costLine("c1", at, "Hotel 2 nights", "1,250.50", "stay", "2027-03-11")!;
    const after = replaceCost(w, edited);
    expect(budgetTotal(after)).toBe(1250.5);
    expect(dayCosts(after, "2027-03-12")).toEqual([]);
    expect(dayCosts(after, "2027-03-11").map((l) => l.text)).toEqual(["Hotel 2 nights"]);
    expect(after.budget!.lines).toHaveLength(1);
    expect(replaceCost(w, { ...edited, id: "nope" }).budget!.lines).toEqual(w.budget!.lines);   // an unknown id changes nothing
  });

  it("Scenario: Plan ahead has New window and every window ahead", () => {
    const timed = (id: string, date: string, extra: Partial<TimeWindow> = {}): TimeWindow =>
      ({ ...spanWindow("span", date, date, id, id, at), level: undefined, start: `${date}T09:00`, end: `${date}T11:00`, ...extra });
    const ended = spanWindow("span", "2027-02-01", "2027-02-05", "Ski", "ended", at);
    const ongoing = spanWindow("span", "2027-03-01", "2027-03-04", "Work trip", "ongoing", at);
    const list = windowsAhead([trip, ended, ongoing, timed("today", "2027-03-03"), timed("later", "2027-03-20"),
      timed("rest", "2027-03-21", { rest: true }), timed("closed", "2027-03-22", { closed: {} as TimeWindow["closed"] })], "2027-03-03");
    expect(list.map((w) => w.id)).toEqual(["ongoing", "trip", "later"]);
  });
});
