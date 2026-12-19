import { describe, expect, it } from "vitest";
import { EMAIL_RANGES, emailSelection, emailSubject, emailSummary, slotPick, type PlanItem, type TimeWindow } from "@north/domain";

// SYNTHETIC data only. Slice 88: emailing 7 or 30 days can look back, not only ahead.
const at = "2027-02-20T08:00:00.000Z";
const win = (id: string, date: string, title: string): TimeWindow =>
  ({ id, date, start: `${date}T09:00`, end: `${date}T10:00`, title, category: "work", must: false, criteria: [], itemIds: [], alerts: [], createdAt: at }) as TimeWindow;
const plan = (id: string, windowId: string, text: string): PlanItem => ({ id, kind: "task", text, windowId, createdAt: at, status: "committed" });

const windows: TimeWindow[] = [
  win("w0", "2027-02-01", "Too long ago"),
  win("w1", "2027-02-10", "Earlier this month"),
  win("w2", "2027-02-24", "Eight days back"),
  win("w3", "2027-03-01", "Monday review"),
  win("w4", "2027-03-02", "Tuesday errands"),
  win("w5", "2027-03-03", "Today focus"),
  win("w6", "2027-03-05", "Friday packing"),
];
const items = windows.map((w, k) => plan(`p${k}`, w.id, `Plan for ${w.title}`));
const ids = (range: Parameters<typeof emailSelection>[2]["range"]) => emailSelection(windows, items, { range, today: "2027-03-03" }).windows.map((w) => w.id);

describe("Email the past 7 or 30 days (slice 88)", () => {
  it("Scenario: Emailing the past 7 days includes the days before today", () => {
    expect(ids("past7")).toEqual(["w3", "w4", "w5"]);
    const s = emailSelection(windows, items, { range: "past7", today: "2027-03-03" });
    expect(emailSubject(s)).toBe("NORTH windows · Thu 25 Feb – Wed 3 Mar");
    expect(emailSummary(s)).toBe("Thu 25 Feb – Wed 3 Mar · 3 windows · 3 plans");
    expect(ids("past30")).toEqual(["w1", "w2", "w3", "w4", "w5"]);
    // The sheet names each choice with its direction.
    expect(EMAIL_RANGES.map((r) => r.label)).toEqual(["Window", "Today", "Past 7 days", "Next 7 days", "Past 30 days", "Next 30 days"]);
  });

  it("Scenario: Next 7 days and scheduled emails still look ahead", () => {
    expect(ids("week")).toEqual(["w5", "w6"]);
    expect(ids("month")).toEqual(["w5", "w6"]);
    expect(emailSubject(emailSelection(windows, items, { range: "week", today: "2027-03-03" }))).toBe("NORTH windows · Wed 3 Mar – Tue 9 Mar");
    // A scheduled "Next 7 days" email is unchanged.
    const pick = slotPick({ what: "week", day: "2027-03-03" });
    expect(pick.range).toBe("week");
    expect(emailSelection(windows, items, pick).windows.map((w) => w.id)).toEqual(["w5", "w6"]);
  });
});
