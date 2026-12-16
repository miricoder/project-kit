import { describe, expect, it } from "vitest";
import { windowLength } from "@north/domain";

describe("New window: year and month, start day, how long (slice 67)", () => {
  it("Scenario: Pick the year and month, the start day and how long", () => {
    expect(windowLength("2027-03-10", "days", 6)).toEqual({ from: "2027-03-10", to: "2027-03-15", startAt: "2027-03-10T00:00", endAt: "2027-03-16T00:00", days: 6, timed: false });
    expect(windowLength("2027-03-10", "weeks", 2)).toMatchObject({ to: "2027-03-23", days: 14 });
    expect(windowLength("2029-11-01", "months", 4)).toMatchObject({ to: "2030-02-28", days: 120 });
    expect(windowLength("2027-01-31", "months", 1)).toMatchObject({ to: "2027-02-27" });   // Jan 31 + 1 month = Feb 28, the day before ends it
    expect(windowLength("2027-03-10", "days", 0)).toMatchObject({ to: "2027-03-10", days: 1 });   // never under 1
    expect(windowLength("2027-03-10", "months", 99)).toMatchObject({ to: "2030-03-09" });   // at most 36 months
  });

  it("Scenario: A window of hours", () => {
    expect(windowLength("2027-03-10", "hours", 3, "09:00")).toEqual({ from: "2027-03-10", to: "2027-03-10", startAt: "2027-03-10T09:00", endAt: "2027-03-10T12:00", days: 1, timed: true });
    expect(windowLength("2027-03-10", "hours", 24, "09:00")).toMatchObject({ endAt: "2027-03-11T09:00", timed: true });
    expect(windowLength("2027-03-10", "hours", 30, "09:00")).toMatchObject({ to: "2027-03-11", endAt: "2027-03-11T15:00", days: 2, timed: false });
    expect(windowLength("2027-03-10", "hours", 15, "09:00")).toMatchObject({ to: "2027-03-10", endAt: "2027-03-11T00:00", days: 1 });
  });
});
