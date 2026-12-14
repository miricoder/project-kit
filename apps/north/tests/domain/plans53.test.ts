import { describe, expect, it } from "vitest";
import { closeWindow, heldBy, rollOver, stats, windowRelations, windowScore, assignToWindow, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only: Wednesday 3 March 2027.
const at = "2027-03-03T09:00:00.000Z";
const win = (id: string, start: string, end: string, itemIds: string[] = []): TimeWindow => ({
  id, date: "2027-03-03", start: `2027-03-03T${start}`, end: `2027-03-03T${end}`, title: id, category: "growth", must: false, criteria: [], itemIds, alerts: [], source: "owner", createdAt: at,
});
const plan = (p: Partial<PlanItem>): PlanItem => ({ id: "p", kind: "task", text: "Reactivate membership", status: "committed", due: "2027-03-03", createdAt: at, ...p });

describe("slice 53: a window shows only the plans it holds", () => {
  it("Scenario: A plan that moved to another window is no longer shown in the window it left", () => {
    // A 15:10–16:10 and B 15:40–16:40 overlap; the plan in A rolls into B when A ends.
    const a = win("A", "15:10", "16:10", ["p"]), b = win("B", "15:40", "16:40");
    const r = rollOver([a, b], [plan({ windowId: "A" })], "2027-03-03T16:12");
    const [ra, rb] = [r.windows.find((w) => w.id === "A")!, r.windows.find((w) => w.id === "B")!];
    expect(ra.itemIds).toEqual(["p"]);                       // A keeps its history…
    expect(heldBy(ra, r.items)).toEqual([]);                  // …but no longer holds the plan
    expect(heldBy(rb, r.items).map((i) => i.id)).toEqual(["p"]);
    expect(windowScore(ra, r.items)).toBeNull();              // nothing left in A to score
    // Closing A out does not count it there either, and B still holds it.
    const c = closeWindow(r.windows, r.items, "A", { criteria: {}, carry: {} }, "2027-03-03T16:13");
    expect(c.windows.find((w) => w.id === "A")!.closed!.score).toBeNull();
    expect(c.items[0]).toMatchObject({ windowId: "B" });
    // Done in B: it counts once, for B, in How I did.
    const done = c.items.map((i) => ({ ...i, done: true, status: "done" as const, doneAt: "2027-03-03T16:30" }));
    const s = stats(c.windows, done, "2027-03-03", "2027-03-03", "2027-03-03T16:45");
    expect(heldBy(c.windows.find((w) => w.id === "A")!, done)).toEqual([]);
    expect(s.planned).toBe(2); expect(s.met).toBe(2);   // one medium plan (weight 2), counted once
    // Moved by hand (drag, Move or the tray) the same holds: only the window it is in shows it.
    const m = assignToWindow([win("A", "15:10", "16:10", ["q"]), win("B", "15:40", "16:40")], [plan({ id: "q", windowId: "A" })], "q", "B");
    expect(heldBy(m.windows[0]!, m.items)).toEqual([]);
    expect(heldBy(m.windows[1]!, m.items).map((i) => i.id)).toEqual(["q"]);
  });

  it("Scenario: A closed window keeps the plans done in it and those it sent back to the day", () => {
    const a = win("A", "09:00", "10:00", ["d", "l", "n"]), b = win("B", "10:30", "11:30");
    const items = [plan({ id: "d", windowId: "A", done: true, status: "done", doneAt: "2027-03-03T09:40" }), plan({ id: "l", windowId: "A" }), plan({ id: "n", windowId: "A" })];
    const c = closeWindow([a, b], items, "A", { criteria: {}, carry: { l: "later", n: "next" } }, "2027-03-03T10:00");
    const ca = c.windows.find((w) => w.id === "A")!;
    // Done in A, and sent back to the day's list, stay in A's record; the one sent to B is B's.
    expect(heldBy(ca, c.items).map((i) => i.id).sort()).toEqual(["d", "l"]);
    expect(heldBy(c.windows.find((w) => w.id === "B")!, c.items).map((i) => i.id)).toEqual(["n"]);
    expect(ca.closed!.score).toBeCloseTo(0.5);
  });

  it("Scenario: A window that is closed or over shows no overlap", () => {
    const a = win("A", "15:10", "16:10"), b = win("B", "15:40", "16:40");
    expect(windowRelations(b, [a, b], "2027-03-03T15:50").map((r) => r.kind)).toEqual(["overlap"]);
    expect(windowRelations(b, [a, b], "2027-03-03T16:12")).toEqual([]);   // A has ended
    expect(windowRelations(a, [a, b], "2027-03-03T16:12")).toEqual([]);
    const closedA = { ...a, closed: { at: "2027-03-03T15:55", score: null } };
    expect(windowRelations(b, [closedA, b], "2027-03-03T15:56")).toEqual([]); // A was closed early
    expect(windowRelations(b, [a, b]).map((r) => r.kind)).toEqual(["overlap"]); // planning ahead: no clock, plain times
  });
});
