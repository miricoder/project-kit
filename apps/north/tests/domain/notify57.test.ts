import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  clockTarget, inProgressBy, nudges, openRoute, planTarget, postponeChoices, pushNudges, windowTarget, windowWhen,
  type PlanItem, type TimeWindow,
} from "@north/domain";

// Synthetic data only: Monday 14 December 2026.
const at = "2026-12-14T09:00:00.000Z";
const win = (p: Partial<TimeWindow> = {}): TimeWindow => ({ id: "w-1", date: "2026-12-14", start: "2026-12-14T15:03", end: "2026-12-14T19:03", title: "Work", category: "growth", must: false,
  criteria: [], itemIds: ["a", "b", "c"], alerts: [15], source: "owner", createdAt: at, clockIn: "2026-12-14T15:03", ...p });
const plan = (p: Partial<PlanItem>): PlanItem => ({ id: "a", kind: "task", text: "Plan", status: "committed", due: "2026-12-14", createdAt: at, ...p });

describe("slice 57: a notification says which window and opens it", () => {
  it("Scenario: A window's notification names it and opens it", () => {
    const items = [plan({ id: "a", text: "Report", windowId: "w-1" }), plan({ id: "b", text: "Email", windowId: "w-1", done: true, status: "done" }),
      plan({ id: "c", text: "Moved on", windowId: "w-2" })];               // moved to another window: not counted
    const t = windowTarget(win(), items)!;
    expect(t.detail).toBe("Mon Dec 14 · 15:03–19:03 · 1 plan left · 1 done");
    expect(t.route).toBe("#/plan?open=window:w-1");
    expect(nudges(t).map((n) => n.title)).toEqual(["⏱ Work · closes in 15 minutes", "⏱ Work · ended"]);
    // Clock-in reminders and plan reminders open their window or plan too.
    expect(clockTarget(win({ clockIn: undefined, scheduled: true }))!.route).toBe(openRoute("window", "w-1"));
    expect(clockTarget(win({ clockIn: undefined, scheduled: true }))!.detail).toBe("Mon Dec 14 · 15:03–19:03 · clock in");
    expect(planTarget(plan({ id: "p-9", time: "16:00" }))!.route).toBe("#/plan?open=plan:p-9");
    // What goes to NORTH's server carries the same route.
    const pushed = pushNudges(items, [], [win()], "2026-12-14T15:10");
    expect(pushed.find((n) => n.id.startsWith("window:w-1:0"))).toMatchObject({ title: "⏱ Work · ended", route: "#/plan?open=window:w-1" });
    expect(windowWhen(win())).toBe("Mon Dec 14 · 15:03–19:03");
    // The service worker and the server accept exactly these routes (and nothing else after "?").
    for (const f of ["apps/web/public/sw.js", "api/_lib/core.js"]) {
      const src = readFileSync(f, "utf8");
      const re = new RegExp(/\/\^#\\\/\[a-z\]\+\(\\\?open=\(window\|plan\):\[\\w-\]\{1,64\}\)\?\$\//.source);
      expect(re.test(src), f).toBe(true);
    }
    const allowed = /^#\/[a-z]+(\?open=(window|plan):[\w-]{1,64})?$/;
    expect([openRoute("window", "w-1"), "#/plan", "#/goals"].every((r) => allowed.test(r))).toBe(true);
    expect(["#/plan?open=x", "#/plan?open=window:a b", "javascript:alert(1)"].some((r) => allowed.test(r))).toBe(false);
  });
});

describe("slice 58: update a plan from its notification", () => {
  it("Scenario: Mark a plan done, in progress with a finish time, or postpone it", () => {
    const items = [plan({ id: "a", text: "Report", windowId: "w-1", start: "15:30", time: "16:00" })];
    // In progress, finished in 30 min from 15:52: finish 16:22 today; its start stays.
    const r = inProgressBy(items, "a", 30, "2026-12-14T15:52")!;
    expect(r.by).toBe("2026-12-14T16:22");
    expect(r.items[0]).toMatchObject({ status: "in_progress", time: "16:22", start: "15:30", due: "2026-12-14" });
    // A clock time: finish at 18:15; a time not after now is refused.
    expect(inProgressBy(items, "a", "18:15", "2026-12-14T15:52")!.items[0]).toMatchObject({ time: "18:15" });
    expect(inProgressBy(items, "a", "15:00", "2026-12-14T15:52")).toBeNull();
    // Late in the evening, 2 h runs into tomorrow.
    expect(inProgressBy(items, "a", 120, "2026-12-14T23:10")!.items[0]).toMatchObject({ due: "2026-12-15", time: "01:10" });
    // Postpone: in 1 hour (to 5 min), the next window, tonight, tomorrow 09:00.
    const next = win({ id: "w-3", title: "Evening admin", start: "2026-12-14T18:00", end: "2026-12-14T19:00" });
    expect(postponeChoices([win(), next], "2026-12-14T15:52").map((c) => [c.id, c.label, c.to])).toEqual([
      ["hour", "In 1 hour · 16:55", { date: "2026-12-14", start: "16:55" }],
      ["next", "Next window · Evening admin 18:00", { date: "2026-12-14", start: "18:00" }],
      ["tonight", "Tonight · 20:00", { date: "2026-12-14", start: "20:00" }],
      ["tomorrow", "Tomorrow · 09:00", { date: "2026-12-15", start: "09:00" }],
    ]);
    // After 19:30 there is no "tonight".
    expect(postponeChoices([], "2026-12-14T21:00").map((c) => c.id)).toEqual(["hour", "tomorrow"]);
  });
});
