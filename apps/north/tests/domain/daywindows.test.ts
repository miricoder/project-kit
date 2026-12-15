import { describe, expect, it } from "vitest";
import {
  blocksOf, daySlots, defaultRoutine, earned, layoutDay, moneySeries, movePlans, refreshLabels, rollOver, startWindow, suggestLabel,
  trayFor, windowForSlot, withStatus, autoPlace, autoTarget, unplaced, type PlanItem, type Routine,
} from "@north/domain";

// Synthetic data only.
const AT = "2027-03-01T08:00:00.000Z";
let n = 0;
const id = () => `w${++n}`;
const plan = (pid: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id: pid, kind: "task", text, due: "2027-03-02", createdAt: AT, ...extra });

describe("Windows v2: windows I set, in blocks (slice 39)", () => {
  it("Scenario: Lay out my day in blocks with their own window lengths", () => {
    const r: Routine = { ...defaultRoutine(), windowMin: 120, blocks: [
      { id: "night", name: "Night", start: "00:00", end: "08:00", windowMin: 120, rest: true },
      { id: "am", name: "Morning", start: "08:00", end: "12:00", windowMin: 180, rest: false },
      { id: "pm", name: "Afternoon", start: "12:00", end: "17:00", windowMin: 120, rest: false },
    ] };
    const slots = daySlots(r, "2027-03-02");
    expect(slots.map((s) => `${s.start.slice(11)}-${s.end.slice(11)}${s.rest ? " rest" : ""}`)).toEqual([
      "00:00-08:00 rest", "08:00-11:00", "11:00-12:00", "12:00-14:00", "14:00-16:00", "16:00-17:00",
    ]);
    // With no blocks set, one block over the waking day at the default length (2 h).
    const plain = daySlots({ ...defaultRoutine(), blocks: undefined }, "2027-03-02");
    expect(blocksOf(defaultRoutine())).toHaveLength(1);
    expect(plain[0]).toMatchObject({ start: "2027-03-02T05:30", end: "2027-03-02T07:30" });
    // A block past midnight ends on the next day.
    const late = daySlots({ ...r, blocks: [{ id: "late", name: "Late", start: "22:00", end: "01:00", windowMin: 120, rest: false }] }, "2027-03-02");
    expect(late.at(-1)).toMatchObject({ start: "2027-03-03T00:00", end: "2027-03-03T01:00" });
    // A window I set hides the slots it covers; empty slots stay offered.
    const w = windowForSlot(r, slots[1]!, id(), AT);
    const day = layoutDay([w], slots);
    expect(day.filter((e) => e.kind === "window")).toHaveLength(1);
    expect(day).toHaveLength(slots.length);
  });

  it("Scenario: Start a rest window at midnight, then a 3-hour window at 8 with timed plans that roll over", () => {
    const r: Routine = { ...defaultRoutine(), blocks: [{ id: "am", name: "Morning", start: "08:00", end: "12:00", windowMin: 180, rest: false }] };
    // 12–8: rest, not scored, nothing rolls into it.
    const rest = startWindow(r, "2027-03-02T00:00", { rest: true, end: "08:00" }, id(), AT);
    expect(rest).toMatchObject({ start: "2027-03-02T00:00", end: "2027-03-02T08:00", rest: true, title: "Rest" });
    // 8:00: a window of the block's length (3 h), label left blank.
    const am = startWindow(r, "2027-03-02T08:00", {}, id(), AT);
    expect(am).toMatchObject({ start: "2027-03-02T08:00", end: "2027-03-02T11:00", labelAuto: true });
    const two = startWindow(r, "2027-03-02T11:00", { minutes: 120 }, id(), AT);
    expect(two.end).toBe("2027-03-02T13:00");
    let items = [
      plan("a", "Draft the tax letter", { windowId: am.id, start: "08:00", time: "09:00", category: "Admin" }),
      plan("b", "Email the accountant", { windowId: am.id, start: "09:00", time: "09:30", category: "Admin" }),
      plan("c", "Read chapter 3", { windowId: am.id, start: "09:30", time: "11:00" }),
    ];
    let windows = refreshLabels([rest, am, two], items);
    // Slice 44 (owner rule): an unnamed window is "Window N · start", N in the order the day's windows were made.
    expect(windows.map((w) => w.title)).toEqual(["Sleep", "Window 1 · 08:00", "Window 2 · 11:00"]);
    // 9:05: the letter is done, the email's finish (9:30) has not passed, nothing moves.
    items = items.map((i) => (i.id === "a" ? withStatus(i, "done") : i));
    expect(rollOver(windows, items, "2027-03-02T09:05").moved).toBe(0);
    // 9:31: the email is late, but its window runs to 11:00, so it stays there (slice 59).
    expect(rollOver(windows, items, "2027-03-02T09:31").moved).toBe(0);
    // 11:01: the window has ended, so the email and the reading roll to the next window (not the rest window),
    // their times cleared, carry logged.
    const r1 = rollOver(windows, items, "2027-03-02T11:01");
    expect(r1.moved).toBe(2);
    const b = r1.items.find((i) => i.id === "b")!;
    expect(b).toMatchObject({ windowId: two.id, carried: 1 });
    expect(b.start).toBeUndefined();
    expect(b.time).toBeUndefined();
    expect(b.log!.at(-1)).toMatchObject({ outcome: "carried", to: "next", windowId: am.id });
    expect(r1.windows.find((w) => w.id === two.id)!.itemIds).toContain("b");
    // 13:01: nothing ahead, so it stays in the window it was in for the close-out, never "no window" (slice 59).
    const r2 = rollOver(r1.windows, r1.items, "2027-03-02T13:01");
    expect(r2.moved).toBe(0);
    expect(r2.items.find((i) => i.id === "b")).toMatchObject({ windowId: two.id, carried: 1 });
    expect(r2.items.find((i) => i.id === "a")!.windowId).toBe(am.id);
  });

  it("Scenario: Labels suggested when I skip them, and plans ready to drop into a window", () => {
    expect(suggestLabel({ rest: false, category: "growth", start: "2027-03-02T08:00" }, [])).toBe("Morning focus");
    expect(suggestLabel({ rest: true, category: "sleep", start: "2027-03-02T23:30" }, [])).toBe("Sleep");
    expect(suggestLabel({ rest: false, category: "growth", start: "2027-03-02T14:00" }, [plan("x", "Call the landlord about the lease"), plan("y", "Gym")])).toBe("Call landlord about + 1 more");
    const items = [
      plan("today", "Today's plan"), plan("old", "Overdue", { due: "2027-03-01" }), plan("stay", "Left on its day", { due: "2027-03-01", stayed: true }),
      plan("done", "Done", { done: true, status: "done" }), plan("undated", "Someday task", { due: undefined }), plan("note", "A note", { kind: "note", due: undefined }),
      plan("later", "Tomorrow", { due: "2027-03-03" }), plan("inwin", "In a window", { windowId: "live" }),
    ];
    const tray = trayFor(items, [{ id: "live", date: "2027-03-02", start: "2027-03-02T08:00", end: "2027-03-02T10:00", title: "x", category: "growth", must: false, criteria: [], itemIds: [], alerts: [], createdAt: AT }], "2027-03-02");
    expect(tray.map((i) => i.id)).toEqual(["old", "today", "undated"]);
    // Moving a plan to another day in the Notebook takes it out of its window.
    expect(movePlans([plan("m", "Move me", { windowId: "live" })], ["m"], "2027-03-05")[0]!.windowId).toBeUndefined();
  });
});

describe("Time as currency (slice 39)", () => {
  it("Scenario: See time earned against time planned, and the change from the period before", () => {
    const items = [
      plan("1", "A", { due: "2027-03-02", durationMin: 60, done: true, status: "done" }),
      plan("2", "B", { due: "2027-03-02", start: "10:00", time: "10:30" }),
      plan("3", "C", { due: "2027-02-20", durationMin: 60 }),
      plan("4", "D", { due: "2027-02-21", durationMin: 60, done: true, status: "done" }),
    ];
    expect(earned(items, "2027-03-02", "2027-03-02")).toEqual({ plannedMin: 90, earnedMin: 60, ratio: 60 / 90, done: 1, total: 2 });
    const w = moneySeries(items, "1W", "2027-03-02");
    expect(w.points).toHaveLength(7);
    expect(w.points.at(-1)!.ratio).toBeCloseTo(2 / 3);
    expect(w.before.ratio).toBe(0.5);
    expect(w.change).toBeCloseTo(2 / 3 - 0.5);
    expect(moneySeries(items, "1M", "2027-03-02").points).toHaveLength(30);
    expect(moneySeries(items, "1Y", "2027-03-02").points).toHaveLength(52);
    const five = moneySeries(items, "5Y", "2027-03-02");
    expect(five.points).toHaveLength(60);
    expect(five.points.at(-1)!.key).toBe("2027-03");
    const day = moneySeries(items, "1D", "2027-03-02");
    expect(day.points.at(-1)).toMatchObject({ plannedMin: 90, earnedMin: 60 });
  });
});

describe("Timeline lanes and auto-placement (slice 40)", () => {
  it("Scenario: Plans I leave without a window go into the next 2-hour window when it starts", () => {
    const r: Routine = { ...defaultRoutine(), windowMin: 120, blocks: undefined, dayStart: "08:00", dayEnd: "20:00" };
    const items = [plan("a", "Call landlord"), plan("b", "Pay rent"), plan("c", "Done one", { done: true }), plan("d", "Tomorrow", { due: "2027-03-03" })];
    // 09:10: nothing runs; the next free slot is 10:00–12:00. Until then the plans stay free to drag.
    expect(unplaced(items, [], "2027-03-02").map((i) => i.id)).toEqual(["a", "b"]);
    expect(autoTarget(r, [], "2027-03-02T09:10")).toMatchObject({ at: "2027-03-02T10:00", minutes: 120 });
    expect(autoPlace(r, [], items, "2027-03-02T09:10", id(), AT).placed).toBe(0);
    // 10:00: a 2 h window is made for that slot and both plans go in.
    const at10 = autoPlace(r, [], items, "2027-03-02T10:00", "auto1", AT);
    expect(at10.placed).toBe(2);
    expect(at10.window).toMatchObject({ id: "auto1", start: "2027-03-02T10:00", end: "2027-03-02T12:00" });
    expect(at10.items.filter((i) => i.windowId === "auto1").map((i) => i.id)).toEqual(["a", "b"]);
    // A window I set that starts first is used instead; a window running now takes them at once.
    const mine = startWindow(r, "2027-03-02T09:40", { minutes: 60, title: "Admin" }, "mine", AT);
    expect(autoTarget(r, [mine], "2027-03-02T09:10")).toMatchObject({ at: "2027-03-02T09:40", window: { id: "mine" } });
    expect(autoPlace(r, [mine], items, "2027-03-02T09:45", id(), AT).items.find((i) => i.id === "a")!.windowId).toBe("mine");
    // Assign places them now; switching auto-placement off leaves them alone until then.
    expect(autoPlace(r, [], items, "2027-03-02T09:10", "now1", AT, { now: true }).window!.id).toBe("now1");
    expect(autoPlace({ ...r, autoPlace: false }, [], items, "2027-03-02T10:00", id(), AT).placed).toBe(0);
    // Nothing left today: no target.
    expect(autoTarget(r, [], "2027-03-02T19:30")).toBeNull();
  });
});

