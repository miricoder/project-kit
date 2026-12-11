import { describe, expect, it } from "vitest";
import {
  applyPlan, assignToWindow, briefFor, budgetOf, buildDay, closeWindow, compare, currentWindow, defaultRoutine, nudges, parsePlan, stats, unclosed,
  windowMinutes, windowScore, windowTarget, type PlanItem, type TimeWindow,
} from "@north/domain";

const NOW = "2027-03-03T06:00:00.000Z";
let n = 0; const id = () => `id${++n}`;
const WED = "2027-03-03"; // a Wednesday
const plan = (pid: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id: pid, kind: "task", text, createdAt: NOW, ...extra });

describe("Windows mode", () => {
  it("Scenario: Build my day in windows around my must-haves", () => {
    const day = buildDay(defaultRoutine(), WED, id, NOW);
    const shape = day.map((w) => `${w.start.slice(11)}-${w.end.slice(11)} ${w.title}`);
    expect(shape).toEqual([
      "05:30-07:30 Workout + travel", "07:30-09:00 Get ready · breakfast", "09:00-17:00 Work 9–5",
      "17:00-19:00 Growth", "19:00-19:30 Growth", "19:30-20:30 Chores + cooking", "20:30-22:00 Growth", "22:00-05:30 Sleep"]);
    expect(day.at(-1)!.end).toBe("2027-03-04T05:30");
    expect(day.filter((w) => w.must)).toHaveLength(5);
    // A Saturday has no work or workout must-haves: more growth time.
    const sat = buildDay(defaultRoutine(), "2027-03-06", id, NOW);
    expect(sat.some((w) => w.category === "work")).toBe(false);
    expect(sat.filter((w) => w.category === "growth").reduce((s, w) => s + windowMinutes(w), 0)).toBeGreaterThan(600);
    // Styles change the shape.
    const deep = buildDay({ ...defaultRoutine(), style: "deep" }, WED, id, NOW);
    expect(deep.some((w) => w.title === "Plan tomorrow" && w.start.endsWith("21:45"))).toBe(true);
    expect(deep.filter((w) => w.category === "growth").every((w) => windowMinutes(w) <= 90)).toBe(true);
    const rec = buildDay({ ...defaultRoutine(), style: "recovery" }, WED, id, NOW);
    expect(rec.find((w) => w.category === "sleep")!.title).toBe("Sleep · 5 cycles");
    const box = buildDay({ ...defaultRoutine(), style: "timebox" }, WED, id, NOW);
    expect(box.find((w) => w.title === "Growth")!.criteria.map((c) => c.text).slice(0, 2)).toEqual(["Slot 1 · 17:00", "Slot 2 · 17:15"]);
  });

  it("Scenario: Close a window and decide where unfinished plans go", () => {
    const day = buildDay(defaultRoutine(), WED, id, NOW);
    const growth = day.find((w) => w.start.endsWith("17:00"))!;
    growth.criteria = [{ id: "c1", text: "Home page layout" }, { id: "c2", text: "Project descriptions", target: 3, count: 2 }];
    let items = [plan("a", "Pick a domain name"), plan("b", "Export photos", { done: true, status: "done" }), plan("c", "Email the designer"), plan("d", "Old idea")];
    let windows: TimeWindow[] = day;
    for (const x of ["a", "b", "c", "d"]) ({ windows, items } = assignToWindow(windows, items, x, growth.id));
    expect(currentWindow(windows, "2027-03-03T18:20")!.id).toBe(growth.id);
    const res = closeWindow(windows, items, growth.id, { criteria: { c1: { outcome: "met" } }, focus: 4, note: "pulled into email", carry: { a: "next", c: "tomorrow", d: "drop" } }, "2027-03-03T19:00");
    const closed = res.windows.find((w) => w.id === growth.id)!;
    expect(closed.closed!.score).toBeCloseTo((1 + 2 / 3) / 2);
    expect(closed.criteria[1]!.outcome).toBe("partly");
    const next = res.windows.find((w) => w.start.endsWith("19:00"))!;
    const get = (x: string) => res.items.find((i) => i.id === x)!;
    expect(get("a")).toMatchObject({ windowId: next.id, carried: 1 });
    expect(next.itemIds).toContain("a");
    expect(get("b").log).toEqual([{ at: "2027-03-03T19:00", windowId: growth.id, outcome: "done" }]);
    expect(get("c")).toMatchObject({ due: "2027-03-04", carried: 1, windowId: undefined });
    expect(get("d")).toMatchObject({ dropped: true });
    expect(get("d").log![0]!.outcome).toBe("dropped");
    // Past windows not closed are offered for close-out (never sleep).
    expect(unclosed(res.windows, "2027-03-03T21:00").map((w) => w.title)).toContain("Growth");
    expect(unclosed(res.windows, "2027-03-04T06:00").some((w) => w.category === "sleep")).toBe(false);
  });

  it("Scenario: See how I did against the 85% bar", () => {
    const day = buildDay(defaultRoutine(), WED, id, NOW);
    const [a, b] = day.filter((w) => w.category === "growth");
    a!.criteria = [{ id: "x1", text: "One", outcome: "met" }, { id: "x2", text: "Two", outcome: "missed" }];
    a!.closed = { at: NOW, focus: 4, score: 0.5 };
    b!.criteria = [{ id: "y1", text: "Three", outcome: "met" }, { id: "y2", text: "Four", outcome: "met" }];
    b!.closed = { at: NOW, focus: 2, score: 1 };
    const stuck = plan("s", "Pick a domain", { carried: 3 });
    const s = stats(day, [stuck], WED, WED);
    expect(s.score).toBeCloseTo(0.75);
    expect([s.met, s.planned, s.windowsClosed]).toEqual([3, 4, 2]);
    expect(s.focus).toBe(3);
    expect(s.sleepMinPerNight).toBe(450);
    expect(s.stuck.map((i) => i.text)).toEqual(["Pick a domain"]);
    expect(s.byHour.find((h) => h.hour === 16)!.score).toBe(0.5);
    expect(windowScore({ criteria: [], itemIds: [] }, [])).toBeNull();
  });

  it("Scenario: Compare my day with a compressed one", () => {
    const now = budgetOf(defaultRoutine());
    expect(now).toMatchObject({ sleep: 7.5, work: 8, training: 2, chores: 1, meals: 1.5 });
    expect(now.free).toBe(4);
    expect(compare(now, { ...now, chores: 0.5, training: 1.75 })).toEqual({ gained: 0.75, perWeek: 5.3, sleepWarning: false });
    expect(compare(now, { ...now, sleep: 6 }).sleepWarning).toBe(true);
  });

  it("Scenario: Alerts before a window closes", () => {
    const w = buildDay(defaultRoutine(), WED, id, NOW).find((x) => x.start.endsWith("17:00"))!;
    const ns = nudges(windowTarget(w)!);
    expect(ns.map((x) => [x.at, x.title])).toEqual([["2027-03-03T18:45", "⏱ Growth · closes in 15 minutes"], ["2027-03-03T18:55", "⏱ Growth · closes in 5 minutes"]]);
    expect(windowTarget({ ...w, closed: { at: NOW, score: 1 } })).toBeNull();
  });

  it("Scenario: Plan my windows with Claude and bring the plan back", () => {
    const brief = briefFor(defaultRoutine(), [], [plan("a", "Write the cover letter")], WED);
    expect(brief).toMatch(/no finances/);
    expect(brief).toMatch(/Work 9–5 \(work\) 09:00–17:00 on Mo Tu We Th Fr/);
    expect(brief).toMatch(/- Write the cover letter/);
    const reply = "Here is a plan.\n```north-plan\n{\"windows\":[{\"date\":\"2027-03-04\",\"start\":\"17:30\",\"end\":\"19:30\",\"title\":\"Deep work\",\"category\":\"growth\",\"criteria\":[{\"text\":\"Draft 500 words\",\"target\":500}]},{\"date\":\"bad\"}]}\n```";
    const p = parsePlan(reply);
    expect(p.errors).toEqual(["Window 2: needs a date (YYYY-MM-DD) and start/end times (HH:MM)."]);
    expect(p.windows[0]).toMatchObject({ title: "Deep work", start: "2027-03-04T17:30", end: "2027-03-04T19:30", source: "claude", criteria: [{ text: "Draft 500 words", target: 500 }] });
    expect(parsePlan("hello").errors[0]).toMatch(/No plan found/);
    const existing = buildDay(defaultRoutine(), "2027-03-04", id, NOW);
    existing[0]!.closed = { at: NOW, score: 1 };
    const applied = applyPlan(existing, [], p, [10], id, NOW);
    expect(applied.days).toEqual(["2027-03-04"]);
    expect(applied.windows.filter((w) => w.date === "2027-03-04").map((w) => w.title)).toEqual([existing[0]!.title, "Deep work"]);
    expect(applied.windows.at(-1)!.alerts).toEqual([10]);
  });
});
