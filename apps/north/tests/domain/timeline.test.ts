import { describe, expect, it } from "vitest";
import { shiftAnchor, timelineBuckets, timelineLabel, timelineRange, type PlanItem } from "@north/domain";

// Synthetic data only.
const AT = "2027-03-01T08:00:00.000Z";
const p = (id: string, due?: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text: `Plan ${id}`, due, createdAt: AT, ...extra });

describe("Plan timeline (slice 38)", () => {
  it("The board shows one range per scale and steps through it", () => {
    expect(timelineRange("week", "2027-03-03")).toEqual({ from: "2027-03-01", to: "2027-03-07" });
    expect(timelineRange("month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(timelineRange("year", "2027-06-15")).toEqual({ from: "2027-01-01", to: "2027-12-31" });
    expect(shiftAnchor("month", "2027-01-31", 1)).toBe("2027-02-28");
    expect(shiftAnchor("month", "2027-01-15", -1)).toBe("2026-12-15");
    expect(shiftAnchor("year", "2028-02-29", 1)).toBe("2029-02-28");
    expect(timelineLabel("week", "2027-03-31")).toBe("Mar 29 – Apr 4");
    expect(timelineLabel("month", "2027-03-31")).toBe("March 2027");
  });

  it("Plans fall into their day or month; undated and dropped plans are kept apart", () => {
    const items = [p("a", "2027-03-03", { time: "09:00" }), p("b", "2027-03-03"), p("c", "2027-04-20"), p("d"), p("e", "2027-03-04", { dropped: true })];
    const week = timelineBuckets(items, "week", "2027-03-03");
    expect(week.buckets).toHaveLength(7);
    expect(week.buckets.find((b) => b.key === "2027-03-03")!.items.map((i) => i.id).sort()).toEqual(["a", "b"]);
    expect(week.buckets.flatMap((b) => b.items).map((i) => i.id)).not.toContain("e");
    expect(week.undated.map((i) => i.id)).toEqual(["d"]);
    const year = timelineBuckets(items, "year", "2027-03-03");
    expect(year.buckets).toHaveLength(12);
    expect(year.buckets[2]!.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(year.buckets[3]!.items.map((i) => i.id)).toEqual(["c"]);
    expect(timelineBuckets(items, "month", "2027-03-03").buckets).toHaveLength(31);
    expect(timelineBuckets(items, "day", "2027-03-03").buckets[0]!.items).toHaveLength(2);
  });
});
