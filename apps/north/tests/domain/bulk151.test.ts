import { describe, expect, it } from "vitest";
import { bulkApply, bulkDelete, bulkProblem, canSplit, costFor, makeRecurring, nextFocus, splitRemaining, statusOf, windowOrder, type PlanItem, type TimeWindow } from "@north/domain";

const D = "2027-04-01";
const AT = `${D}T10:00`;
const plan = (o: Partial<PlanItem> & { id: string; text: string }): PlanItem => ({ kind: "task", createdAt: `${D}T08:00:00Z`, due: D, status: "committed", ...o } as PlanItem);
const win = (o: Partial<TimeWindow> & { id: string }): TimeWindow => ({ date: D, start: `${D}T09:00`, end: `${D}T12:00`, title: "Work", category: "work", must: false, criteria: [], itemIds: [], alerts: [], createdAt: "", ...o } as TimeWindow);

const a = plan({ id: "a", text: "Client strategy deep dive", durationMin: 90, windowId: "w1" });
const b = plan({ id: "b", text: "Q2 roadmap review", durationMin: 30, windowId: "w1" });
const c = plan({ id: "c", text: "Inbox", windowId: "w1" });
const other = plan({ id: "o", text: "Lunch", windowId: "w2" });
const windows = [win({ id: "w1", itemIds: ["a", "b", "c"] }), win({ id: "w2", title: "Afternoon", start: `${D}T14:30`, end: `${D}T17:30`, itemIds: ["o"] })];
const items = [a, b, c, other];
let n = 0; const id = () => `id${++n}`;

describe("Bulk actions (slice 151)", () => {
  it("Scenario: Several plans change status, cost, day or window at once", () => {
    const s = bulkApply(windows, items, ["a", "b"], { status: "in_progress" }, AT, id);
    expect(s.items.filter((i) => statusOf(i) === "in_progress").map((i) => i.id)).toEqual(["a", "b"]);
    expect(s.text).toBe("2 plans set to in progress.");
    const done = bulkApply(windows, items, ["a", "c"], { status: "done" }, AT, id);
    expect(done.items.find((i) => i.id === "c")).toMatchObject({ done: true, doneAt: AT });
    expect(done.items.find((i) => i.id === "b")!.done).toBeFalsy();

    const cost = bulkApply(windows, items, ["a", "b", "c"], { cost: { amountMinor: 1500, per: "each" } }, AT, id);
    expect(cost.items.slice(0, 3).map((i) => i.costs?.[0]?.amountMinor)).toEqual([1500, 1500, 1500]);
    expect(cost.items[0]!.costs![0]).toMatchObject({ status: "planned", kind: "work" });
    // Per hour: on each plan's planned length; a plan with no length gets none.
    const hour = bulkApply(windows, items, ["a", "b", "c"], { cost: { amountMinor: 4000, per: "hour" } }, AT, id);
    expect(hour.items.slice(0, 3).map((i) => i.costs?.[0]?.amountMinor)).toEqual([6000, 2000, undefined]);
    expect(hour.text).toBe("3 plans cost added to 2 (the others have no planned length).");
    expect(costFor({ durationMin: 45 }, { amountMinor: 1000, per: "hour" })).toBe(750);

    const moved = bulkApply(windows, items, ["a", "b"], { windowId: "w2" }, AT, id);
    expect(moved.windows.find((w) => w.id === "w2")!.itemIds).toEqual(["o", "a", "b"]);
    expect(moved.windows.find((w) => w.id === "w1")!.itemIds).toEqual(["c"]);
    expect(moved.items.find((i) => i.id === "a")!.windowId).toBe("w2");
    expect(moved.text).toBe("2 plans moved to Afternoon.");

    const later = bulkApply(windows, items, ["a", "b"], { date: "2027-04-03", start: "15:00", end: "16:30" }, AT, id);
    expect(later.items.find((i) => i.id === "a")).toMatchObject({ due: "2027-04-03", start: "15:00", time: "16:30", durationMin: 90 });
    expect(later.items.find((i) => i.id === "a")!.windowId).toBeUndefined();
    expect(later.windows.find((w) => w.id === "w1")!.itemIds).toEqual(["c"]);
    expect(later.text).toBe("2 plans rescheduled to 2027-04-03 15:00–16:30.");
    // Nothing else changes.
    expect(later.items.find((i) => i.id === "o")).toEqual(other);
  });

  it("Scenario: A bulk change that makes no sense is refused", () => {
    expect(bulkProblem({}, 2)).toBe("Choose what to change.");
    expect(bulkProblem({ status: "done" }, 0)).toBe("Select at least one plan.");
    expect(bulkProblem({ cost: { amountMinor: 0, per: "each" } }, 1)).toBe("A cost is more than $0.");
    expect(bulkProblem({ date: D, start: "16:00", end: "15:00" }, 1)).toBe("The end is after the start.");
    expect(bulkProblem({ start: "16:00" }, 1)).toBe("Pick a day for the new time.");
    expect(bulkProblem({ date: D, windowId: "w2" }, 1)).toBe("Reschedule to a day or move to a window, not both.");
    expect(bulkProblem({ date: D, start: "15:00", end: "16:00", status: "committed" }, 3)).toBeNull();
  });

  it("Scenario: Selected plans are deleted from their windows", () => {
    const d = bulkDelete(windows, items, ["a", "o"]);
    expect(d.items.map((i) => i.id)).toEqual(["b", "c"]);
    expect(d.windows.map((w) => w.itemIds)).toEqual([["b", "c"], []]);
    expect(d.text).toBe("2 plans deleted.");
  });

  it("Scenario: Split remaining time keeps what was worked and moves the rest to a new plan", () => {
    const worked = { ...a, sessions: [{ in: `${D}T09:00`, out: `${D}T09:40` }] };
    expect(canSplit(worked, AT)).toBe(true);
    expect(canSplit(a, AT)).toBe(false);                                     // nothing worked yet
    expect(canSplit({ ...worked, durationMin: 30 }, AT)).toBe(false);         // nothing left
    const s = splitRemaining(windows, [worked, b, c, other], "a", AT, "a2")!;
    expect(s.items.map((i) => i.id)).toEqual(["a", "a2", "b", "c", "o"]);
    expect(s.items[0]!.durationMin).toBe(40);
    expect(s.items[1]).toMatchObject({ text: "Client strategy deep dive (rest)", durationMin: 50, windowId: "w1", status: "committed", due: D });
    expect(s.items[1]!.sessions).toBeUndefined();
    expect(s.windows[0]!.itemIds).toEqual(["a", "a2", "b", "c"]);
    // The window shows the rest right after the plan, before the others.
    expect(windowOrder(s.items.filter((i) => i.windowId === "w1")).map((i) => i.id)).toEqual(["a", "a2", "b", "c"]);
    expect(s.text).toBe("Client strategy deep dive: 40 min kept, 50 min in a new plan.");
  });

  it("Scenario: Convert to recurring and move focus with the keyboard", () => {
    const r = makeRecurring([{ ...a, repeatNext: "old" }, b], "a", "weekdays");
    expect(r[0]).toMatchObject({ repeat: "weekdays" });
    expect(r[0]!.repeatNext).toBeUndefined();
    expect(r[1]).toEqual(b);
    expect(nextFocus(["a", "b", "c"], null, 1)).toBe("a");
    expect(nextFocus(["a", "b", "c"], "a", 1)).toBe("b");
    expect(nextFocus(["a", "b", "c"], "c", 1)).toBe("c");
    expect(nextFocus(["a", "b", "c"], "b", -1)).toBe("a");
    expect(nextFocus(["a", "b", "c"], null, -1)).toBe("c");
    expect(nextFocus([], "a", 1)).toBeNull();
  });
});
