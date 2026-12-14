import { describe, expect, it } from "vitest";
import { autoPlace, defaultRoutine, followUpLine, moveTo, nextOccurrence, nextWeekday, parseQuickAdd, snooze, spawnRepeats, statusOf, type PlanItem, type TimeWindow } from "@north/domain";

const at = "2027-03-03T09:00:00.000Z";
const win = (id: string, date: string, start: string, end: string, itemIds: string[] = []): TimeWindow => ({
  id, date, start: `${date}T${start}`, end: `${date}T${end}`, title: id, category: "growth", criteria: [], itemIds, alerts: [], source: "manual",
} as unknown as TimeWindow);
const plan = (p: Partial<PlanItem>): PlanItem => ({ id: "p", kind: "task", text: "Reactivate membership", status: "in_progress", createdAt: at, ...p });

describe("slice 42: move, follow up, repeat, snooze", () => {
  it("Scenario: Move a plan to another day and time and follow up on it", () => {
    // Wed 3 Mar; plan in a running window, rolled twice.
    const windows = [win("w1", "2027-03-03", "09:00", "11:00", ["p"]), win("mon", "2027-03-08", "09:30", "11:30")];
    const items = [plan({ due: "2027-03-03", windowId: "w1", start: "09:00", time: "09:30", carried: 2 })];
    const monday = nextWeekday("2027-03-03", 1);
    expect(monday).toBe("2027-03-08");
    const r = moveTo(windows, items, "p", { date: monday, start: "10:00", waiting: true, followUp: "BCF reply", remind: true }, "2027-03-03T09:12");
    const p = r.items[0]!;
    expect(p).toMatchObject({ due: "2027-03-08", start: "10:00", time: "10:30", remindAt: "2027-03-08T10:00", followUp: "BCF reply", windowId: "mon", alerts: [0] });
    expect(statusOf(p)).toBe("waiting");
    expect(r.window?.id).toBe("mon");
    expect(r.windows.find((w) => w.id === "w1")!.itemIds).toEqual([]);
    expect(r.windows.find((w) => w.id === "mon")!.itemIds).toEqual(["p"]);
    expect(p.log!.at(-1)).toMatchObject({ outcome: "moved", to: "2027-03-08T10:00" });
    expect(followUpLine(p)).toBe("Waiting on BCF reply · follow up Mon, Mar 8 10:00");
    // Moving again without waiting turns it back to Committed; no time keeps a deadline only.
    const again = moveTo(r.windows, r.items, "p", { date: "2027-03-09" }, "2027-03-03T09:13").items[0]!;
    expect(statusOf(again)).toBe("committed");
    expect(again.start).toBeUndefined();
    expect(again.windowId).toBeUndefined();
    expect(again.remindAt).toBe("2027-03-08T10:00"); // a future reminder is kept
    // Later: no date.
    expect(moveTo(windows, items, "p", { date: null }, "2027-03-03T09:12").items[0]!.due).toBeUndefined();
  });

  it("Scenario: A timed plan waits for the window that covers its time", () => {
    const r = defaultRoutine();
    const items = [plan({ id: "a", due: "2027-03-08", start: "10:00", status: "committed" }), plan({ id: "b", due: "2027-03-08", status: "committed" })];
    const out = autoPlace(r, [], items, "2027-03-08T05:30", "nw", at);
    expect(out.items.find((i) => i.id === "b")!.windowId).toBe("nw");
    expect(out.items.find((i) => i.id === "a")!.windowId).toBeUndefined();
    const later = autoPlace(r, out.windows, out.items, "2027-03-08T09:30", "nw2", at);
    expect(later.items.find((i) => i.id === "a")!.windowId).toBe("nw2");
  });

  it("Scenario: Repeat a plan and snooze a reminder", () => {
    expect(nextOccurrence("2027-03-05", "weekdays")).toBe("2027-03-08");
    expect(nextOccurrence("2027-01-31", "monthly")).toBe("2027-02-28");
    expect(nextOccurrence("2027-12-15", "monthly")).toBe("2028-01-15");
    expect(nextOccurrence("2027-03-03", "weekly")).toBe("2027-03-10");
    let n = 0;
    const items = [plan({ due: "2027-03-03", repeat: "daily", done: true, status: "done", remindAt: "2027-03-03T08:00", start: "08:00", priority: "high" })];
    const r = spawnRepeats(items, () => `r${++n}`, at);
    expect(r.added).toBe(1);
    expect(r.items[0]!.repeatNext).toBe("r1");
    expect(r.items[1]).toMatchObject({ id: "r1", due: "2027-03-04", remindAt: "2027-03-04T08:00", start: "08:00", priority: "high", repeat: "daily", status: "committed" });
    expect(spawnRepeats(r.items, () => "x", at).added).toBe(0);
    expect(snooze(items, "p", "2027-03-03T10:05")[0]!.remindAt).toBe("2027-03-03T10:05");
    // Quick add understands dates and repeats.
    expect(parseQuickAdd("Follow up BCF mon 10:00", "2027-03-03")).toMatchObject({ text: "Follow up BCF", due: "2027-03-08", start: "10:00" });
    expect(parseQuickAdd("Pay rent dec 1 every month", "2027-03-03")).toMatchObject({ text: "Pay rent", due: "2027-12-01", repeat: "monthly" });
    expect(parseQuickAdd("Dentist 20 jan 9am", "2027-03-03")).toMatchObject({ text: "Dentist", due: "2028-01-20", start: "09:00" });
    expect(parseQuickAdd("Visa 2027-05-04", "2027-03-03").due).toBe("2027-05-04");
    expect(parseQuickAdd("Taxes 4/15", "2027-03-03").due).toBe("2027-04-15");
    expect(parseQuickAdd("Standup every weekday 9:30", "2027-03-03")).toMatchObject({ text: "Standup", repeat: "weekdays", start: "09:30" });
    expect(parseQuickAdd("Gym every fri", "2027-03-03")).toMatchObject({ text: "Gym", repeat: "weekly", due: "2027-03-05" });
    expect(parseQuickAdd("Review next week", "2027-03-03").due).toBe("2027-03-08");
    expect(parseQuickAdd("Call next tue", "2027-03-03").due).toBe("2027-03-09");
    expect(parseQuickAdd("Feb 30 party", "2027-03-03").text).toBe("Feb 30 party");
  });
});

describe("slice 43: give a stuck plan a window", () => {
  it("Scenario: Give a stuck plan a window from How I did", async () => {
    const { giveWindow, stats } = await import("@north/domain");
    const r = defaultRoutine();
    const stuck = plan({ id: "s", due: "2027-03-03", carried: 3, status: "committed" });
    expect(stats([], [stuck], "2027-03-03", "2027-03-03").stuck.map((i) => i.id)).toEqual(["s"]);
    // Nothing set: the next free slot (09:30) becomes a window.
    const a = giveWindow(r, [], [stuck], "s", "2027-03-03T09:10", "nw", at);
    expect(a).toMatchObject({ created: true, window: { id: "nw", start: "2027-03-03T09:30", itemIds: ["s"] } });
    expect(a.items[0]).toMatchObject({ windowId: "nw", carried: 0 });
    // Once it has an open window it no longer needs a decision.
    expect(stats(a.windows, a.items, "2027-03-03", "2027-03-03").stuck).toEqual([]);
    // A running window with time left is used; one about to end is not; must-haves and rest are never used.
    const running = win("run", "2027-03-03", "09:00", "11:00");
    expect(giveWindow(r, [running], [stuck], "s", "2027-03-03T09:10", "x", at).window.id).toBe("run");
    expect(giveWindow(r, [running], [stuck], "s", "2027-03-03T10:50", "x", at).window.id).toBe("x");
    const must = { ...win("m", "2027-03-03", "09:30", "11:30"), must: true } as TimeWindow;
    expect(giveWindow(r, [must], [stuck], "s", "2027-03-03T09:10", "x", at).window.id).not.toBe("m");
    // Late at night: tomorrow's first free slot.
    expect(giveWindow(r, [], [stuck], "s", "2027-03-03T23:00", "t", at).window.start).toBe("2027-03-04T05:30");
  });
});

describe("slice 43: close-out leaves plans that rolled on", () => {
  it("Scenario: Closing an ended window keeps plans that rolled into the next one", async () => {
    const { closeWindow, rollOver } = await import("@north/domain");
    const w1 = win("w1", "2027-03-03", "09:00", "10:00", ["p"]), w2 = win("w2", "2027-03-03", "10:00", "12:00");
    const items = [plan({ id: "p", due: "2027-03-03", windowId: "w1", status: "committed" })];
    const r = rollOver([w1, w2], items, "2027-03-03T10:05");
    expect(r.items[0]!.windowId).toBe("w2");
    const c = closeWindow(r.windows, r.items, "w1", { criteria: {}, carry: { p: "later" } }, "2027-03-03T10:06");
    expect(c.items[0]).toMatchObject({ windowId: "w2", carried: 1 });
    expect(c.windows.find((w) => w.id === "w2")!.itemIds).toEqual(["p"]);
    expect(c.windows.find((w) => w.id === "w1")!.closed!.score).toBeNull();   // the plan is w2's now: w1 does not score it (slice 53)
  });
});
