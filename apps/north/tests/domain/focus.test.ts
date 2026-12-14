import { describe, expect, it } from "vitest";
import {
  autoPlace, burndown, childPeriods, clockTarget, isClockedIn, planClockIn, planClockOut, runningPlan, windowClock, wonOn, dayStory, defaultRoutine, extendWindow, giveChoices, giveTo,
  isoWeek, levelPace, markScheduled, nudges, paceOf, periodOf, periodStory, refreshLabels, rollOver, spanWindow, spansIn, startWindow,
  trayFor, windowAt, windowPace, withStatus, windowTarget, type PlanItem, type Routine, type TimeWindow,
} from "@north/domain";

const AT = "2027-03-01T08:00:00.000Z";
const plan = (id: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text, due: "2027-03-03", status: "committed", createdAt: AT, ...extra });
const r: Routine = { ...defaultRoutine(), mustHaves: [], dayStart: "07:00", dayEnd: "22:00", windowMin: 120 };
const timed = (id: string, start: string, end: string, extra: Partial<TimeWindow> = {}): TimeWindow =>
  ({ ...windowAt(r, start.slice(0, 10), start.slice(11), 0, id, `${AT}-${id}`), end, ...extra });

describe("Focus windows (slice 44)", () => {
  it("Scenario: Start a window from the current hour and name it", () => {
    // 15:03 local: starts at the current minute (slice 45: no rounding), runs the default 2 h, named by order and time until renamed.
    const a = startWindow(r, "2027-03-03T15:03", {}, "a", "2027-03-03T15:03:00Z");
    expect(a).toMatchObject({ start: "2027-03-03T15:03", end: "2027-03-03T17:03", labelAuto: true });
    expect(a.clockIn).toBeUndefined();
    // A start I pick wins.
    expect(startWindow(r, "2027-03-03T15:03", { start: "15:30", minutes: 60 }, "c", AT)).toMatchObject({ start: "2027-03-03T15:30", end: "2027-03-03T16:30" });
    const b = startWindow(r, "2027-03-03T09:00", {}, "b", "2027-03-03T16:00:00Z");
    const named = refreshLabels([a, b], []);
    // First come, first served: a was made first, so it is Window 1 even though b starts earlier.
    expect(named.map((w) => w.title)).toEqual(["Window 1 · 15:03", "Window 2 · 09:00"]);
    const renamed = refreshLabels([{ ...named[0]!, title: "Deep work", labelAuto: false }, named[1]!], []);
    expect(renamed[0]!.title).toBe("Deep work");
  });

  it("Scenario: A window's line shows its pace", () => {
    const from = "2027-03-03T14:00", to = "2027-03-03T16:00";
    // Halfway: 2.5 of 5 due. 3 done is on pace, 2 is behind (≥ half), 1 is urgent (under half).
    expect(paceOf(3, 5, from, to, "2027-03-03T15:00").tone).toBe("green");
    expect(paceOf(2, 5, from, to, "2027-03-03T15:00").tone).toBe("yellow");
    expect(paceOf(1, 5, from, to, "2027-03-03T15:00").tone).toBe("red");
    expect(paceOf(0, 5, from, to, "2027-03-03T13:00").tone).toBe("idle");
    // Minutes after the start nothing is due yet: green, not red (one plan of 2 in 60 min is due after 30 min).
    expect(paceOf(0, 2, "2027-03-03T15:10", "2027-03-03T16:00", "2027-03-03T15:15").tone).toBe("green");
    expect(paceOf(0, 2, "2027-03-03T15:10", "2027-03-03T16:00", "2027-03-03T15:40").tone).toBe("red");
    expect(paceOf(2, 5, from, to, "2027-03-03T15:00").sentence).toBe("Behind: 2 of 5 done, 1 h left. Finish one every 20 min to land on time.");
    // The line steps down when each plan is done, up to now.
    const items = [plan("a", "A", { done: true, status: "done", doneAt: "2027-03-03T14:30" }), plan("b", "B", { done: true, status: "done", doneAt: "2027-03-03T14:45" }), plan("c", "C")];
    const b = burndown(items, from, to, "2027-03-03T15:00");
    expect(b.nowT).toBe(0.5);
    expect(b.actual).toEqual([{ t: 0, v: 3 }, { t: 0.25, v: 3 }, { t: 0.25, v: 2 }, { t: 0.375, v: 2 }, { t: 0.375, v: 1 }, { t: 0.5, v: 1 }]);
    // Marking done stamps the time; undoing clears it.
    const d = withStatus(plan("x", "X"), "done", "2027-03-03T15:01:30");
    expect(d.doneAt).toBe("2027-03-03T15:01");
    expect(withStatus(d, "committed").doneAt).toBeUndefined();
    // A clocked-in window's line starts at the clock-in.
    const w = timed("w", "2027-03-03T14:00", "2027-03-03T16:00", { clockIn: "2027-03-03T15:00" });
    expect(windowPace(w, [plan("p", "P", { windowId: "w" })], "2027-03-03T15:00").expected).toBe(0);
  });

  it("Scenario: See the week, month and year and drill down", () => {
    expect(periodOf("week", "2027-03-03")).toMatchObject({ from: "2027-03-01", to: "2027-03-07", label: "Week 9" });
    expect(isoWeek("2027-01-01")).toBe(53);
    expect(periodOf("month", "2027-02-10")).toMatchObject({ from: "2027-02-01", to: "2027-02-28", label: "February" });
    expect(childPeriods(periodOf("week", "2027-03-03")).map((p) => p.label)).toEqual(["Mon 1", "Tue 2", "Wed 3", "Thu 4", "Fri 5", "Sat 6", "Sun 7"]);
    expect(childPeriods(periodOf("year", "2027-03-03"))).toHaveLength(12);
    expect(childPeriods(periodOf("month", "2027-03-03"))[0]!.label).toBe("Week 9");
    const items = [plan("a", "A", { due: "2027-03-01", done: true, status: "done" }), plan("b", "B", { due: "2027-03-02" }), plan("c", "C", { due: "2027-03-06" })];
    const wk = levelPace(periodOf("week", "2027-03-03"), items, "2027-03-03T12:00");
    expect(wk.plans).toHaveLength(3);
    expect(wk.pace.tone).toBe("yellow"); // 1 of 3 done; about 1.1 due by Wednesday noon
    // A week window holds plans; it stays out of the day's timed windows, roll-over, auto-placement and the tray.
    const week = spanWindow("week", "2027-03-01", "2027-03-07", "Move house", "wk", AT);
    expect(spansIn([week], periodOf("day", "2027-03-03"))).toHaveLength(1);
    const held = plan("h", "Book the van", { windowId: "wk", due: "2027-03-07", time: "10:00" });
    expect(rollOver([week], [held], "2027-03-03T12:00").moved).toBe(0);
    expect(rollOver([week], [held], "2027-03-08T00:01").items[0]!.windowId).toBeUndefined();
    expect(autoPlace(r, [week], [plan("t", "Today", { due: "2027-03-03" })], "2027-03-03T12:00", "n", AT, { now: true }).window?.level).toBeUndefined();
    expect(trayFor([held], [week], "2027-03-07")).toHaveLength(0);
    expect(windowTarget(week)).toBeNull();
  });

  it("Scenario: Clock in and out of a plan in a window", () => {
    const w = timed("w", "2027-03-03T15:00", "2027-03-03T16:00");
    const items = [plan("a", "Draft the brief", { windowId: "w" }), plan("b", "Email the printer", { windowId: "w" })];
    // 15:10: 10 min late, 50 min left before clocking out.
    const i1 = planClockIn(items, [w], "a", "2027-03-03T15:10");
    expect(i1).toMatchObject({ lateMin: 10, leftMin: 50 });
    expect(i1.windows[0]!.clockIn).toBe("2027-03-03T15:10");
    expect(runningPlan(w, i1.items)?.id).toBe("a");
    // Clock out: done at that minute.
    const o1 = planClockOut(i1.items, i1.windows, "a", "2027-03-03T15:25");
    expect(o1.items[0]).toMatchObject({ status: "done", doneAt: "2027-03-03T15:25", clock: { in: "2027-03-03T15:10", out: "2027-03-03T15:25" } });
    expect(o1.windows[0]!.clockOut).toBeUndefined();
    // Several plans can run at once: clocking in to another leaves the first running (owner 2026-12-14).
    const both = planClockIn(planClockIn(items, [w], "a", "2027-03-03T15:10").items, [w], "b", "2027-03-03T15:20");
    expect(both.items.filter(isClockedIn).map((i) => i.id)).toEqual(["a", "b"]);
    expect(both.items[0]).toMatchObject({ status: "committed", clock: { in: "2027-03-03T15:10" } });
    expect(windowClock(both.windows[0]!, both.items).line).toMatch(/on 2 plans/);
    // Clocking out of one leaves the other running.
    const one = planClockOut(both.items, both.windows, "a", "2027-03-03T15:30");
    expect(one.items.filter(isClockedIn).map((i) => i.id)).toEqual(["b"]);
  });

  it("Scenario: Get reminded to clock in and to clock out", () => {
    const w = timed("w", "2027-03-03T08:00", "2027-03-03T13:00", { scheduled: true, title: "Window 1 · 08:00" });
    const t = clockTarget(w)!;
    expect(nudges(t).map((n) => [n.at, n.title])).toEqual([
      ["2027-03-03T07:50", "▶ Window 1 · 08:00 · starts in 10 minutes"],
      ["2027-03-03T08:05", "▶ Window 1 · 08:00 · started 5 minutes ago · not clocked in"],
      ["2027-03-03T08:15", "▶ Window 1 · 08:00 · started 15 minutes ago · not clocked in"],
    ]);
    expect(clockTarget(w, false)).toBeNull();
    // Clocking in to a plan in it clocks the window in: no more start reminders.
    const inn = { ...planClockIn([plan("p", "Plan", { windowId: "w" })], [w], "p", "2027-03-03T08:00").windows[0]!, alerts: [15] };
    expect(clockTarget(inn)).toBeNull();
    expect(nudges(windowTarget(inn)!).map((n) => n.title)).toEqual(["⏱ Window 1 · 08:00 · closes in 15 minutes", "⏱ Window 1 · 08:00 · ended"]);   // slice 57: "ended", not "closing now"
  });

  it("Scenario: The window shows when I clocked in and out and the time won", () => {
    const w = timed("w", "2027-03-03T15:00", "2027-03-03T16:00");
    const items = [plan("a", "Draft the brief", { windowId: "w" }), plan("b", "Email the printer", { windowId: "w" })];
    let r1 = planClockIn(items, [w], "a", "2027-03-03T15:10");
    let r2 = planClockOut(r1.items, r1.windows, "a", "2027-03-03T15:25");
    r1 = planClockIn(r2.items, r2.windows, "b", "2027-03-03T15:25");
    expect(windowClock(r1.windows[0]!, r1.items).line).toBe("Clocked in 15:10 · 10 min late · on Email the printer since 15:25 · 1 show-up");
    r2 = planClockOut(r1.items, r1.windows, "b", "2027-03-03T15:40");
    expect(r2.windows[0]!.clockOut).toBe("2027-03-03T15:40");
    const c = windowClock(r2.windows[0]!, r2.items);
    expect(c).toMatchObject({ lateMin: 10, earlyMin: 20, wonMin: 20 });
    expect(c.line).toBe("Clocked in 15:10 · 10 min late · out 15:40 · 20 min early · 20 min won · 2 show-ups");
    expect(wonOn(r2.windows, r2.items, "2027-03-03")).toBe(20);
    // On time in, over at the end: nothing won.
    const late = planClockOut(planClockIn(items.slice(0, 1), [w], "a", "2027-03-03T15:00").items, [w], "a", "2027-03-03T16:10");
    expect(windowClock(late.windows[0]!, late.items).line).toBe("Clocked in 15:00 · on time · out 16:10 · 10 min over · 1 show-up");
    // Extending a window near its end still refuses a clash.
    const next = timed("n", "2027-03-03T16:20", "2027-03-03T17:00");
    expect(extendWindow([w, next], "w", 15).windows[0]!.end).toBe("2027-03-03T16:15");
    expect(extendWindow([w, next], "w", 30).clash?.id).toBe("n");
  });

  it("Scenario: Give a stuck plan a window from How I did", () => {
    const now = "2027-03-03T15:10";
    const live = timed("live", "2027-03-03T14:05", "2027-03-03T16:05", { title: "Deep work" });
    const nxt = timed("nxt", "2027-03-03T16:30", "2027-03-03T18:30", { title: "Errands" });
    const stuck = plan("s", "Call the bank", { carried: 3 });
    const cs = giveChoices(r, [live, nxt], "s", [stuck], now);
    expect(cs.map((c) => c.kind)).toEqual(["now", "next", "day", "new"]);
    expect(cs[0]!.label).toBe("Now · Deep work");
    // Nothing happens until one is chosen; the chosen one gets it and its carry count starts again.
    const g = giveTo(r, [live, nxt], [stuck], "s", cs[1]!, now, "new", AT);
    expect(g.items[0]).toMatchObject({ windowId: "nxt", carried: 0 });
    const n = giveTo(r, [live, nxt], [stuck], "s", { ...cs[3]!, start: "19:00" }, now, "new", AT, 60);
    expect(n.window).toMatchObject({ start: "2027-03-03T19:00", end: "2027-03-03T20:00", scheduled: true });
    const d = giveTo(r, [live, nxt], [{ ...stuck, windowId: "live" }], "s", cs[2]!, now, "new", AT);
    expect(d.items[0]).toMatchObject({ windowId: undefined, due: "2027-03-03", carried: 0 });
  });

  it("Scenario: The Timeline tells the day as a story", () => {
    const now = "2027-03-03T15:10";
    const w1 = timed("w1", "2027-03-03T08:00", "2027-03-03T10:00", { title: "Admin", itemIds: ["a", "b"] });
    const w2 = timed("w2", "2027-03-03T10:30", "2027-03-03T12:30", { title: "Calls", itemIds: ["c", "d", "e"], planned: { start: "2027-03-03T10:00", end: "2027-03-03T12:00" }, clockIn: "2027-03-03T10:30" });
    const w3 = timed("w3", "2027-03-03T14:05", "2027-03-03T16:05", { title: "Deep work", itemIds: ["f", "g"] });
    const w4 = timed("w4", "2027-03-03T16:30", "2027-03-03T18:30", { title: "Errands", itemIds: ["h"] });
    const done = { done: true, status: "done" as const };
    const items = [
      plan("a", "A", { windowId: "w1", durationMin: 60, ...done }), plan("b", "B", { windowId: "w1", durationMin: 60, ...done }),
      plan("c", "C", { windowId: "w2", durationMin: 30, ...done }), plan("d", "D", { windowId: "w3" }), plan("e", "E", { windowId: "w3" }),
      plan("f", "F", { windowId: "w3", ...done }), plan("g", "G", { windowId: "w3" }), plan("h", "H", { windowId: "w4" }),
    ];
    const s = dayStory([w1, w2, w3, w4], items, "2027-03-03", now);
    expect(s.chapters.map((c) => [c.title, c.tone, c.when, c.caption])).toEqual([
      ["Admin", "green", "past", "All 2 done"],
      ["Calls", "red", "past", "Lost time: 1 of 3 done"],
      ["Deep work", "red", "now", "Urgent: 1 of 4 done"],
      ["Errands", "idle", "ahead", "Ahead: 1 plan"],
    ]);
    expect(s.chapters[1]!.detail).toBe("started 30 min late · 2 rolled on");
    expect(s.earnedMin).toBe(180); // 2 h in Admin, 30 min in Calls, 30 min so far in Deep work
    expect(s.lostMin).toBe(90);
    expect(s.leftMin).toBe(55 + 120);
    expect(s.headline).toBe("3 h earned, 1 h 30 min lost, 2 h 55 min left.");
    const wk = periodStory("week", "2027-03-03", items, now);
    expect(wk.chapters).toHaveLength(7);
    expect(wk.chapters[2]).toMatchObject({ title: "Wed 3", when: "now" });
  });

  it("Scenario: Add a plan to the window I am in", () => {
    // The composer's target is the window running now; a full window is reported by its planned load.
    const live = timed("live", "2027-03-03T14:05", "2027-03-03T16:05");
    const g = giveTo(r, [live], [plan("n", "Call the bank", { durationMin: 30 })], "n", { kind: "now", label: "", detail: "", windowId: "live", date: "2027-03-03" }, "2027-03-03T15:10", "x", AT);
    expect(g.items[0]!.windowId).toBe("live");
  });
});
