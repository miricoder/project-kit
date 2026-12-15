import { describe, expect, it } from "vitest";
import {
  canUnlock, levelOf, levelUp, missedYesterday, needsStarter, planClockIn, planClockOut, planPause, recentShowUps, ringLeft, ringMinutes,
  setStarter, showUp, showUpsOn, spawnRepeats, startRing, stayAtLevel, stopRing, suggestStarters, weekDots, windowAt, defaultRoutine,
  type PlanItem,
} from "@north/domain";

const AT = "2027-03-01T08:00:00.000Z";
const plan = (id: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text, due: "2027-03-03", status: "committed", createdAt: AT, ...extra });
const w = { ...windowAt(defaultRoutine(), "2027-03-03", "08:00", 60, "w", AT) };

describe("The 2-minute start (slice 46)", () => {
  it("Scenario: Set a 2-minute start when I add a plan", () => {
    const p = plan("a", "Write the newsletter", { windowId: "w" });
    expect(needsStarter(p)).toBe(true);
    expect(suggestStarters("Write the newsletter")).toEqual(["Open the newsletter and write one sentence", "Write one sentence", "List 3 points"]);
    expect(suggestStarters("Run 5 km")[0]).toBe("Put on my running shoes");
    expect(suggestStarters("Book the dentist")).toHaveLength(3);
    const set = setStarter([p], "a", "  Open the draft and write one sentence ");
    expect(set[0]!.habit?.starter).toBe("Open the draft and write one sentence");
    expect(needsStarter(set[0]!)).toBe(false);
    // Skipping is remembered: not asked again, and no ring.
    const skip = setStarter([p], "a", "");
    expect(needsStarter(skip[0]!)).toBe(false);
    expect(startRing(skip, "a", "2027-03-03T08:01:00.000Z")[0]!.habit?.ringAt).toBeUndefined();
  });

  it("Scenario: Show up with the 2-minute ring", () => {
    let items = setStarter([plan("a", "Write the newsletter", { windowId: "w" })], "a", "Write one sentence");
    items = planClockIn(items, [w], "a", "2027-03-03T08:01").items;
    items = startRing(items, "a", "2027-03-03T08:01:10.000Z");
    expect(ringMinutes(items[0]!)).toBe(2);
    expect(ringLeft(items[0]!, Date.parse("2027-03-03T08:02:22.000Z"))).toBe(48);
    expect(ringLeft(items[0]!, Date.parse("2027-03-03T08:03:30.000Z"))).toBe(0);
    // Keep going: the ring ends, the clock keeps running, and the show-up is counted for the day.
    items = showUp(stopRing(items, "a"), "a", "2027-03-03");
    expect(items[0]!.clock?.out).toBeUndefined();
    expect(items[0]!.habit?.ringAt).toBeUndefined();
    expect(weekDots(items[0]!, "2027-03-03").map((d) => d.on)).toEqual([false, false, false, false, false, false, true]);
    // Skipping the ring and clocking out after 2 minutes or more is a show-up too; under 2 minutes is not.
    const quick = planClockOut(planClockIn([plan("b", "B", { windowId: "w" })], [w], "b", "2027-03-03T08:10").items, [w], "b", "2027-03-03T08:11");
    expect(quick.items[0]!.habit?.showUps).toBeUndefined();
    const long = planClockOut(planClockIn([plan("b", "B", { windowId: "w" })], [w], "b", "2027-03-03T08:10").items, [w], "b", "2027-03-03T08:15");
    expect(long.items[0]!.habit?.showUps).toEqual(["2027-03-03"]);
  });

  it("Scenario: Stop at two minutes and it still counts", () => {
    let items = setStarter([plan("a", "Write the newsletter", { windowId: "w" }), plan("b", "Other", { windowId: "w" })], "a", "Write one sentence");
    items = startRing(planClockIn(items, [w], "a", "2027-03-03T08:01").items, "a", "2027-03-03T08:01:00.000Z");
    items = planPause(items, "a", "2027-03-03T08:03");
    expect(items[0]).toMatchObject({ status: "in_progress", windowId: "w", clock: { in: "2027-03-03T08:01", out: "2027-03-03T08:03" } });
    expect(items[0]!.habit).toMatchObject({ showUps: ["2027-03-03"] });
    expect(items[0]!.habit?.ringAt).toBeUndefined();
    expect(showUpsOn(items, "2027-03-03")).toBe(1);
  });

  it("Scenario: Unlock the next level after five show-ups", () => {
    const days = ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-05", "2027-03-06"];
    let items = [plan("a", "Write the newsletter", { repeat: "daily", due: "2027-03-07", habit: { starter: "Write one sentence", showUps: days } })];
    expect(levelOf(items[0]!)).toBe(1);
    expect(recentShowUps(items[0]!, "2027-03-07")).toBe(5);
    expect(canUnlock(items[0]!, "2027-03-07")).toBe(true);
    expect(canUnlock({ ...items[0]!, repeat: undefined }, "2027-03-07")).toBe(false);
    // Stay: not offered again for a week.
    expect(canUnlock(stayAtLevel(items, "a", "2027-03-07")[0]!, "2027-03-08")).toBe(false);
    // Step up: 10 minutes, and show-ups count again from today.
    items = levelUp(items, "a", "2027-03-07");
    expect([levelOf(items[0]!), ringMinutes(items[0]!), canUnlock(items[0]!, "2027-03-07")]).toEqual([2, 10, false]);
    expect(ringMinutes(levelUp(levelUp(items, "a", "2027-03-08"), "a", "2027-03-09")[0]!)).toBe(0);
    // Done: the next repeat carries the level and show-ups, not a running ring.
    const done = spawnRepeats([{ ...items[0]!, status: "done", done: true, habit: { ...items[0]!.habit, ringAt: "x" } }], () => "n", AT).items;
    expect(done[1]!.habit).toMatchObject({ level: 2, since: "2027-03-07", showUps: days });
    expect(done[1]!.habit?.ringAt).toBeUndefined();
    expect(showUpsOn(showUp(done, "a", "2027-03-07").map((i) => (i.id === "n" ? { ...i, habit: { ...i.habit, showUps: [...days, "2027-03-07"] } } : i)), "2027-03-07")).toBe(1);
  });

  it("Scenario: Never miss twice", () => {
    const p = plan("a", "Write the newsletter", { repeat: "daily", habit: { starter: "Write one sentence", showUps: ["2027-03-01"] } });
    expect(missedYesterday(p, "2027-03-02")).toBe(false);
    expect(missedYesterday(p, "2027-03-03")).toBe(true);
    expect(missedYesterday({ ...p, habit: { showUps: ["2027-03-01", "2027-03-03"] } }, "2027-03-03")).toBe(false);
    expect(missedYesterday({ ...p, repeat: undefined }, "2027-03-03")).toBe(false);
    expect(missedYesterday({ ...p, habit: {} }, "2027-03-03")).toBe(false);
  });
});
