import { describe, expect, it } from "vitest";
import { rollOver, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only: Wednesday 3 March 2027.
const at = "2027-03-03T09:00:00.000Z";
const win = (id: string, start: string, end: string, itemIds: string[] = [], endDate = "2027-03-03"): TimeWindow => ({
  id, date: "2027-03-03", start: `2027-03-03T${start}`, end: `${endDate}T${end}`, title: id, category: "growth", must: false, criteria: [], itemIds, alerts: [], source: "owner", createdAt: at,
});
const plan = (p: Partial<PlanItem>): PlanItem => ({ id: "p", kind: "task", text: "Write the report", status: "committed", due: "2027-03-03", start: "15:10", time: "15:40", createdAt: at, ...p });

describe("slice 59: a plan stays in its window", () => {
  it("Scenario: A plan stays in its window until the window ends, and never drops to no window", () => {
    const a = win("A", "15:10", "16:10", ["p"]);
    const items = [plan({ windowId: "A" })];
    // 15:50: past the plan's own finish (15:40), but the window runs to 16:10: it stays, times kept.
    const r1 = rollOver([a], items, "2027-03-03T15:50");
    expect(r1.moved).toBe(0);
    expect(r1.items[0]).toMatchObject({ windowId: "A", time: "15:40" });
    expect(r1.items[0]!.carried).toBeUndefined();
    // 16:12: the window has ended and nothing is ahead: it waits in A for the close-out, never "no window".
    const r2 = rollOver([a], items, "2027-03-03T16:12");
    expect(r2.moved).toBe(0);
    expect(r2.items[0]!.windowId).toBe("A");
    // Next morning (NORTH opened again): still in A.
    expect(rollOver([a], items, "2027-03-04T08:00").items[0]!.windowId).toBe("A");
    // With a window ahead, it rolls on to it once A ends, times cleared and carried once.
    const b = win("B", "16:30", "17:30");
    expect(rollOver([a, b], items, "2027-03-03T16:00").moved).toBe(0);
    const r3 = rollOver([a, b], items, "2027-03-03T16:12");
    expect(r3.items[0]).toMatchObject({ windowId: "B", carried: 1 });
    expect(r3.items[0]!.time).toBeUndefined();
    expect(r3.windows.find((w) => w.id === "B")!.itemIds).toEqual(["p"]);
    // A window past midnight keeps a 01:00 plan while it runs (22:00–02:00).
    const night = win("N", "22:00", "02:00", ["n"], "2027-03-04");
    const late = plan({ id: "n", windowId: "N", start: "00:30", time: "01:00" });
    expect(rollOver([night], [late], "2027-03-03T22:30").items[0]!.windowId).toBe("N");
    expect(rollOver([night], [late], "2027-03-04T01:30").items[0]!.windowId).toBe("N");
    // Done and dropped plans never move.
    expect(rollOver([a, b], [plan({ windowId: "A", done: true, status: "done" })], "2027-03-03T16:12").moved).toBe(0);
  });
});
