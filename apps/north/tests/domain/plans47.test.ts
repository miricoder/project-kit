import { describe, expect, it } from "vitest";
import {
  PLAN_MAX, buildDay, cyclePriority, defaultRoutine, parseQuickAdd, reorderPlans, stats, weightedDone, windowOrder, windowScore, type PlanItem,
} from "@north/domain";

const NOW = "2027-03-03T06:00:00.000Z";
let n = 0; const id = () => `id${++n}`;
const WED = "2027-03-03";
const plan = (pid: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id: pid, kind: "task", text, createdAt: NOW, status: "committed", ...extra });

describe("Plans: length, order, priority and how I did (slice 47)", () => {
  it("Scenario: Write a plan of 1,200 characters", () => {
    expect(PLAN_MAX).toBeGreaterThanOrEqual(1200);
    const body = "Draft the membership email. ".repeat(46).trim();   // about 1,280 characters
    const q = parseQuickAdd(`${body}\nSecond paragraph: ask about the 4-week plan.  !high`, WED);
    expect(q.text.length).toBeGreaterThanOrEqual(1200);
    // Line breaks are kept; tags still read.
    expect(q.text.endsWith("Draft the membership email.\nSecond paragraph: ask about the 4-week plan.")).toBe(true);
    expect(q.priority).toBe("high");
  });

  it("Scenario: How I did counts only what has happened", () => {
    const day = buildDay(defaultRoutine(), WED, id, NOW);
    const [a, b] = day.filter((w) => w.category === "growth");   // 17:00–19:00 and 19:00–19:30
    a!.itemIds = ["p1", "p2"]; b!.itemIds = ["p3"];
    const items = [plan("p1", "One", { status: "done", done: true, doneAt: `${WED}T17:40`, priority: "high" }), plan("p2", "Two", { priority: "low" }), plan("p3", "Three")];
    // At 18:00 nothing has ended: no score yet, and windows that have not started do not count.
    const early = stats(day, items, WED, WED, `${WED}T18:00`);
    expect(early.score).toBeNull();
    expect(early.windowsTotal).toBe(day.filter((w) => w.category !== "sleep" && w.start <= `${WED}T18:00`).length);
    // At 19:10 the first window has ended without a close-out: its plans score it, weighted by priority (3 of 4).
    const later = stats(day, items, WED, WED, `${WED}T19:10`);
    expect(later.score).toBeCloseTo(0.75);
    expect([later.met, later.planned]).toEqual([3, 4]);
    // The day before does not leak into today.
    const yday = buildDay(defaultRoutine(), "2027-03-02", id, NOW);
    yday.find((w) => w.category === "growth")!.itemIds = ["old"];
    const withOld = stats([...yday, ...day], [...items, plan("old", "Old", { due: "2027-03-02" })], WED, WED, `${WED}T19:10`);
    expect(withOld.planned).toBe(4);
  });

  it("Scenario: Order plans in a window by dragging", () => {
    const items = [plan("a", "Email", { start: "09:00" }), plan("b", "Report", { priority: "high" }), plan("c", "Call", { priority: "low" }), plan("d", "Done one", { status: "done", done: true })];
    // Without an order of my own: priority first, then start time; done last.
    expect(windowOrder(items).map((i) => i.id)).toEqual(["b", "a", "c", "d"]);
    // Drag Call to the top: my order wins over priority.
    const moved = reorderPlans(items, windowOrder(items).map((i) => i.id), "c", "b");
    expect(windowOrder(moved).map((i) => i.id)).toEqual(["c", "b", "a", "d"]);
    // Drag Report to the end of the open plans.
    const again = reorderPlans(moved, windowOrder(moved).map((i) => i.id), "b", "d");
    expect(windowOrder(again).map((i) => i.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("Scenario: Change a plan's priority with one tap and completion weighs it", () => {
    let items = [plan("a", "Big", { priority: "high", status: "done", done: true }), plan("b", "Small", { priority: "low" })];
    expect(weightedDone(items)).toBeCloseTo(0.75);   // 3 of 4, not 1 of 2
    expect(windowScore({ criteria: [], itemIds: ["a", "b"] }, items)).toBeCloseTo(0.75);
    items = cyclePriority(items, "b");   // low → high
    expect(items[1]!.priority).toBe("high");
    expect(weightedDone(items)).toBeCloseTo(0.5);
    expect(cyclePriority(items, "a")[0]!.priority).toBe("medium");
    expect(cyclePriority([plan("x", "No priority")], "x")[0]!.priority).toBe("low");   // none counts as medium
  });
});

describe("Several plans at once (slice 48)", () => {
  it("Scenario: Clock in to several plans at once", async () => {
    const { planClockIn, planClockOut, isClockedIn, windowClock } = await import("@north/domain");
    const w = { id: "w", date: WED, start: `${WED}T15:00`, end: `${WED}T16:00`, title: "Window 1 · 15:00", category: "growth", criteria: [], itemIds: ["a", "b", "c"] } as unknown as import("@north/domain").TimeWindow;
    const items = ["a", "b", "c"].map((x) => plan(x, `Plan ${x}`, { windowId: "w", due: WED }));
    let r = planClockIn(items, [w], "a", `${WED}T15:05`);
    r = planClockIn(r.items, r.windows, "b", `${WED}T15:10`);
    r = planClockIn(r.items, r.windows, "c", `${WED}T15:12`);
    expect(r.items.filter(isClockedIn).map((i) => i.id)).toEqual(["a", "b", "c"]);
    // Clocking in again to a running plan keeps its first time.
    expect(planClockIn(r.items, r.windows, "a", `${WED}T15:20`).items[0]!.clock).toEqual({ in: `${WED}T15:05` });
    expect(windowClock(r.windows[0]!, r.items).line).toMatch(/^Clocked in 15:05 · 5 min late · on 3 plans$/);
    const o = planClockOut(r.items, r.windows, "b", `${WED}T15:40`);
    expect(o.items.filter(isClockedIn).map((i) => i.id)).toEqual(["a", "c"]);
    expect(o.items[1]).toMatchObject({ status: "done", clock: { in: `${WED}T15:10`, out: `${WED}T15:40` } });
  });
});
