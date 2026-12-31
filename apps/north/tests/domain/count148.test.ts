import { describe, expect, it } from "vitest";
import { applyBorderCounts, remainingDays, schengenKnown, schengenStatus, usedOn, presenceSet, tryDates, type BorderCount, type Presence } from "@north/domain";

// Synthetic stays only.
const stay = (from: string, to: string, zone: Presence["zone"] = "schengen"): Presence => ({ from, to, zone, status: "actual" });
const count = (date: string, used: number, id = "c1"): BorderCount => ({ id, date, used, at: `${date}T12:00` });

describe("Slice 148: border count and unknown past", () => {
  it("Scenario: No past stays means NORTH does not know the count", () => {
    expect(schengenKnown([], [], "2027-01-10")).toBe(false);
    expect(schengenKnown([stay("2027-03-01", "2027-03-05")], [], "2027-01-10")).toBe(false);
    expect(schengenKnown([stay("2026-05-01", "2026-05-03", "non-schengen")], [], "2027-01-10")).toBe(true);
    expect(schengenKnown([], [count("2027-01-01", 0)], "2027-01-10")).toBe(true);
  });

  it("Scenario: A higher border count adds the missing days as the latest free days before it", () => {
    const own = [stay("2026-11-01", "2026-11-30")]; // 30 days
    const r = applyBorderCounts(own, [count("2026-12-05", 40)]);
    expect(r.checks[0]).toMatchObject({ ours: 30, differs: -10 });
    expect(usedOn(presenceSet(r.presence), "2026-12-05")).toBe(40);
    // 5 free days Dec 1–5, then 5 more before Nov 1 (Oct 27–31).
    const added = r.presence.filter((p) => p.source === "border").map((p) => [p.from, p.to]);
    expect(added).toHaveLength(2);
    expect(added).toContainEqual(["2026-12-01", "2026-12-05"]);
    expect(added).toContainEqual(["2026-10-27", "2026-10-31"]);
    expect(own).toHaveLength(1); // the owner's own stays are not changed
  });

  it("Scenario: A lower border count drops the oldest days in its 180 days and says so", () => {
    const own = [stay("2026-09-01", "2026-09-10"), stay("2026-11-01", "2026-11-20")]; // 30 days
    const r = applyBorderCounts(own, [count("2026-11-20", 25)]);
    expect(r.checks[0]).toMatchObject({ ours: 30, differs: 5 });
    expect(usedOn(presenceSet(r.presence), "2026-11-20")).toBe(25);
    expect(r.presence.find((p) => p.from === "2026-09-06")).toMatchObject({ to: "2026-09-10" });
    // Days after the count still add up as usual.
    expect(remainingDays([...r.presence, stay("2026-11-21", "2026-11-25")], "2026-11-25")).toBe(90 - 30);
  });

  it("Scenario: A matching count changes nothing", () => {
    const own = [stay("2026-10-10", "2026-11-26")];
    const r = applyBorderCounts(own, [count("2026-11-26", 48)]);
    expect(r.checks[0]!.differs).toBe(0);
    expect(r.presence).toEqual(own);
    expect(schengenStatus(r.presence, "2026-12-31").used).toBe(48);
  });
});

describe("Slice 148: try dates with a buffer, nothing saved", () => {
  const past = [stay("2026-10-05", "2026-11-25")]; // 52 days
  it("Scenario: A stay that fits keeps the spare days and says when to leave", () => {
    const r = tryDates(past, "2027-01-20", "2027-01-30", 2); // 52 + 11 = 63 on Jan 30
    expect(r).toMatchObject({ days: 11, limit: 88, dayOn: 63, ok: true, spare: 25, overOn: null, fitsFrom: "2027-01-20" });
    // Entering 20 Jan with 52 used: 36 more days keep 2 spare (day 88 on 24 Feb).
    expect(r.mustLeaveBy).toBe("2027-02-24");
    expect(tryDates(past, "2027-01-20", "2027-01-30", 0).mustLeaveBy).toBe("2027-02-26");
  });
  it("Scenario: A stay past the line names the day and the first dates that fit", () => {
    const r = tryDates(past, "2027-01-20", "2027-03-15", 2);
    expect(r.ok).toBe(false);
    expect(r.overOn).toBe("2027-02-25");
    expect(r.fitsFrom! > "2027-01-20").toBe(true);
    const moved = tryDates(past, r.fitsFrom!, addDaysISO(r.fitsFrom!, r.days - 1), 2);
    expect(moved.ok).toBe(true);
    expect(past).toEqual([stay("2026-10-05", "2026-11-25")]); // history unchanged
  });
});
function addDaysISO(d: string, n: number) { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
