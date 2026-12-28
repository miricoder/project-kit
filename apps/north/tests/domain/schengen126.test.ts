import { describe, expect, it } from "vitest";
import { earliestEntry, maxStay, presenceSet, remainingDays, schengenStatus, usedOn, type Presence } from "@north/domain";

// Synthetic stays only.
const s = (from: string, to: string, status: Presence["status"] = "actual", source?: string): Presence =>
  ({ from, to, zone: "schengen", status, ...(source ? { source } : {}) });

describe("slice 126: Schengen days counted as the EU calculator does", () => {
  it("Scenario: Schengen days are counted as the EU short-stay calculator counts them", () => {
    // Entry and exit days both count: in and out on the same day is 1 day.
    expect(usedOn(presenceSet([s("2027-05-10", "2027-05-10")]), "2027-05-10")).toBe(1);
    // 90 days in a row, 1 Jan to 31 Mar: day 90 on 31 Mar, none left.
    const ninety = [s("2027-01-01", "2027-03-31")];
    expect(usedOn(presenceSet(ninety), "2027-03-31")).toBe(90);
    expect(remainingDays(ninety, "2027-03-31")).toBe(0);
    expect(maxStay(ninety, "2027-04-01")).toBe(0);
    // The 180 days end on the day checked: 1 Jan drops out on 30 Jun (30 Jun − 179 days = 2 Jan).
    expect(earliestEntry(ninety, "2027-04-01", 1)).toBe("2027-06-30");
    expect(usedOn(presenceSet(ninety), "2027-06-29")).toBe(90);
    expect(usedOn(presenceSet(ninety), "2027-06-30")).toBe(89);
    // Days outside the area never count, and overlapping records count once.
    expect(usedOn(presenceSet([{ from: "2027-02-01", to: "2027-02-10", zone: "non-schengen", status: "actual" }]), "2027-02-10")).toBe(0);
    expect(usedOn(presenceSet([s("2027-02-01", "2027-02-10"), s("2027-02-05", "2027-02-12")]), "2027-02-12")).toBe(12);
  });

  it("Scenario: The Schengen card shows days left, the planned exit, the latest exit and the next entry", () => {
    // Past: 5 Jan to 18 Feb (45 days). Now: in since 20 Mar, booked to leave 12 Apr.
    const past = s("2027-01-05", "2027-02-18");
    const now = s("2027-03-20", "2027-04-12", "actual", "trip-spain");
    const st = schengenStatus([past, now], "2027-04-01");
    expect(st.used).toBe(58);
    expect(st.left).toBe(32);
    expect(st.inside).toEqual({ since: "2027-03-20", until: "2027-04-12", source: "trip-spain" });
    expect(st.leftAfterExit).toBe(21);
    expect(st.latestExit).toBe("2027-05-03");
    expect(st.nextEntry).toBe("2027-06-13");
    expect(st.full90).toBe("2027-07-12");
    expect(st.upcoming).toBeNull();
    expect(st.onToday).toBe(true);

    // A later planned visit does not shorten this stay's latest exit, and is checked on its own.
    const summer = s("2027-06-13", "2027-07-12", "proposed", "window:summer");
    const withSummer = schengenStatus([past, now, summer], "2027-04-01");
    expect(withSummer.latestExit).toBe("2027-05-03");
    expect(withSummer.upcoming).toEqual({ from: "2027-06-13", to: "2027-07-12", inDays: 73, leftAfter: 0, source: "window:summer" });

    // Outside the area: a visit 9 days away shows on Today, and one that goes over says on which day.
    // 21 days left from 22 Apr: day 90 is 12 May, so 13 May goes over.
    const later = schengenStatus([past, now, s("2027-04-22", "2027-05-31", "proposed")], "2027-04-13");
    expect(later.inside).toBeNull();
    expect(later.upcoming?.inDays).toBe(9);
    expect(later.upcoming?.overOn).toBe("2027-05-13");
    expect(later.onToday).toBe(true);
    // No stays at all: 90 left, nothing to show on Today.
    const none = schengenStatus([], "2027-04-13");
    expect(none.left).toBe(90);
    expect(none.onToday).toBe(false);
    expect(none.nextEntry).toBe("2027-04-13");
  });
});
