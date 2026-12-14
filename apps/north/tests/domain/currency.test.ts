import { describe, expect, it } from "vitest";
import {
  acceptOffer, addMin, canCombine, carryInto, clashes, combineWindows, dayOver, declineOffer, keepApart, ledger, planClockIn, settleOffers, spendBank,
  streakBefore, unionMinutes, windowRelations, withStatus, type PlanItem, type TimeWindow,
} from "@north/domain";

const NOW = "2027-03-03T06:00:00.000Z";
const WED = "2027-03-03";
const plan = (pid: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id: pid, kind: "task", text, createdAt: NOW, status: "committed", durationMin: 30, ...extra });
const win = (wid: string, start: string, end: string, extra: Partial<TimeWindow> = {}, date = WED) =>
  ({ id: wid, date, start: `${date}T${start}`, end: `${date}T${end}`, title: `Window ${wid}`, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], createdAt: NOW, ...extra }) as TimeWindow;
const done = (i: PlanItem, at: string) => withStatus(i, "done", `${WED}T${at}`);

describe("Overlapping windows (slice 51)", () => {
  it("Scenario: Overlapping windows are labelled, never blocked", () => {
    const ws = [win("1", "09:00", "12:00"), win("2", "10:00", "11:00"), win("3", "15:00", "17:00"), win("5", "16:30", "18:00"), win("4", "18:05", "19:00"),
      win("r", "16:20", "17:10", { rest: true, reward: { forId: "3", status: "locked" } })];
    const rel = (id: string) => windowRelations(ws.find((w) => w.id === id)!, ws).map((r) => `${r.kind}:${r.other.id}:${r.minutes}`);
    expect(rel("1")).toEqual(["holds:2:60"]);
    expect(rel("2")).toEqual(["inside:1:60"]);
    expect(rel("3")).toEqual(["overlap:5:30"]);           // the reward window never counts
    expect(rel("5")).toEqual(["overlap:3:30"]);
    expect(rel("4")).toEqual(["near:5:5"]);
    expect(rel("r")).toEqual([]);
    expect(clashes(ws[4]!, ws)).toEqual([]);               // close is not a clash
    // Rest windows are labelled but never combined; kept apart, the suggestion goes.
    expect(canCombine(ws[2]!, ws[3]!)).toBe(true);
    expect(canCombine(win("a", "09:00", "10:00", { rest: true }), win("b", "09:30", "10:30"))).toBe(false);
    const kept = keepApart(ws, "3", "5");
    expect(canCombine(kept[2]!, kept[3]!)).toBe(false);
    expect(windowRelations(kept[2]!, kept).map((r) => r.kind)).toEqual(["overlap"]);
  });

  it("Scenario: Combine two overlapping windows", () => {
    const ws = [win("5", "16:30", "18:00", { itemIds: ["d", "e"], alerts: [10] }), win("3", "15:00", "17:00", { itemIds: ["a", "b", "c"], alerts: [5], clockIn: `${WED}T15:05` }),
      win("r", "17:00", "17:30", { rest: true, reward: { forId: "5", status: "locked" } })];
    const items = [plan("a", "Write the report", { windowId: "3", rank: 0, clock: { in: `${WED}T15:05` }, habit: { starter: "Open the doc" } as PlanItem["habit"] }),
      plan("b", "Email the printer", { windowId: "3", rank: 1 }), plan("c", "Review the budget", { windowId: "3", rank: 2, priority: "high" }),
      plan("d", "Gym session", { windowId: "5", rank: 0 }), plan("e", "Call Sam", { windowId: "5", rank: 1 })];
    const r = combineWindows(ws, items, "5", "3");
    expect(r.windows.map((w) => w.id)).toEqual(["3", "r"]);
    expect(r.kept).toMatchObject({ id: "3", start: `${WED}T15:00`, end: `${WED}T18:00`, clockIn: `${WED}T15:05`, alerts: [10, 5] });
    expect(r.kept.itemIds).toEqual(["a", "b", "c", "d", "e"]);
    expect(r.moved).toBe(2);
    // Every plan is in the combined window, in order, with its clock, priority and 2-minute start.
    expect(r.items.map((i) => [i.id, i.windowId, i.rank])).toEqual([["a", "3", 0], ["b", "3", 1], ["c", "3", 2], ["d", "3", 3], ["e", "3", 4]]);
    expect(r.items[0]).toMatchObject({ clock: { in: `${WED}T15:05` }, habit: { starter: "Open the doc" } });
    expect(r.items[2]!.priority).toBe("high");
    expect(r.windows[1]!.reward!.forId).toBe("3");
  });

  it("Scenario: Overlapping time counts once", () => {
    const ws = [win("3", "15:00", "17:00"), win("5", "16:30", "18:00"), win("1", "09:00", "12:00"), win("2", "10:00", "11:00")];
    expect(unionMinutes(ws)).toBe(180 + 180);
    expect(unionMinutes(ws, `${WED}T15:10`)).toBe(170);
    const items = [plan("a", "A", { windowId: "3", due: WED }), plan("b", "B", { windowId: "5", due: WED })];
    // Day slack uses the union: 2 h 50 ahead, 1 h left.
    expect(ledger(ws, items, WED, `${WED}T15:10`)).toMatchObject({ dayAhead: 170, left: 60, daySlack: 110 });
    // Combining keeps the day's numbers.
    const c = combineWindows(ws, items, "3", "5");
    const before = ledger(ws, items, WED, `${WED}T15:10`), after = ledger(c.windows, c.items, WED, `${WED}T15:10`);
    expect([after.scheduled, after.left, after.dayAhead, after.daySlack]).toEqual([before.scheduled, before.left, before.dayAhead, before.daySlack]);
  });
});

describe("Time as currency (slice 52)", () => {
  const day = () => {
    const ws = [win("1", "09:00", "11:00"), win("2", "13:00", "15:00"), win("3", "15:00", "17:00"), win("4", "19:00", "21:00")];
    const items = [
      done(plan("p1", "Plan 1", { windowId: "1", due: WED, durationMin: 60 }), "10:00"),       // 60 min early, counts 60
      done(plan("p2", "Plan 2", { windowId: "1", due: WED, durationMin: 60, time: "11:00" }), "10:50"),
      done(plan("p3", "Plan 3", { windowId: "2", due: WED, durationMin: 60 }), "14:55"),
      plan("p4", "Plan 4", { windowId: "2", due: WED, durationMin: 30, log: [] }),
      plan("p5", "Plan 5", { windowId: "3", due: WED, durationMin: 40 }),
      plan("p6", "Plan 6", { windowId: "3", due: WED, durationMin: 30 }),
      plan("p7", "Plan 7", { windowId: "4", due: WED, durationMin: 60 }),
    ];
    return { ws, items };
  };

  it("Scenario: See what's planned, done and left in minutes", () => {
    const { ws, items } = day();
    const l = ledger(ws, items, WED, `${WED}T15:10`);
    expect(l).toMatchObject({ scheduled: 340, done: 180, left: 160, dueByNow: 210, doneByNow: 180, behind: 30 });
    expect(l.window).toMatchObject({ id: "3", timeLeft: 110, workLeft: 70, slack: 40 });
    expect(l).toMatchObject({ dayAhead: 230, daySlack: 70 });
    expect(l.banked).toBe(60 + 10 + 5);
    expect(l.rate).toBe(1);
    expect(l.offer).toEqual({ windowId: "3", target: `${WED}T16:20`, freed: 40, minutes: 40, rate: 1 });
  });

  it("Scenario: Earn free time by finishing a window early", () => {
    const { ws, items } = day();
    // Three on-time days in a row before today: 1.25×.
    const past = ["2027-03-02", "2027-03-01", "2027-02-28"].map((d, x) => ({ ...done(plan(`h${x}`, "Past", { due: d }), "09:00"), doneAt: `${d}T09:00` }));
    const all = [...items, ...past];
    expect(streakBefore(all, WED)).toBe(3);
    const l = ledger(ws, all, WED, `${WED}T15:10`);
    expect(l.offer).toMatchObject({ target: `${WED}T16:20`, freed: 40, minutes: 50, rate: 1.25 });
    const a = acceptOffer(ws, all, "3", `${WED}T15:10`, { activity: "Walk outside", mode: "asap" }, "rw", NOW);
    expect(a.reward).toMatchObject({ title: "Walk outside", start: `${WED}T16:20`, end: `${WED}T17:10`, rest: true, reward: { forId: "3", status: "locked" } });
    expect(ledger(a.windows, all, WED, `${WED}T15:11`).offer).toBeUndefined();   // one offer per window
    // Both plans done by 16:20: 50 min earned, the walk unlocks at 16:20.
    const fin = all.map((i) => (i.id === "p5" ? done(i, "15:50") : i.id === "p6" ? done(i, "16:20") : i));
    const s = settleOffers(a.windows, fin, `${WED}T16:20`);
    expect(s.events.map((e) => [e.kind, e.minutes])).toEqual([["earned", 50]]);
    expect(s.windows.find((w) => w.id === "rw")).toMatchObject({ start: `${WED}T16:20`, end: `${WED}T17:10`, reward: { status: "earned" } });
    expect(s.windows.find((w) => w.id === "3")!.offer).toMatchObject({ status: "earned", earned: 50, doneAt: `${WED}T16:20` });
    // The offered window's early minutes are paid by the offer, not banked twice.
    expect(ledger(s.windows, fin, WED, `${WED}T16:30`)).toMatchObject({ banked: 75, rewards: 50 });
    // Settling again changes nothing.
    expect(settleOffers(s.windows, fin, `${WED}T16:40`).events).toEqual([]);
    // Declining: not offered again in that window.
    expect(ledger(declineOffer(ws, "3", `${WED}T15:12`), all, WED, `${WED}T15:12`).offer).toBeUndefined();
  });

  it("Scenario: Finish late and earn what you freed", () => {
    const { ws, items } = day();
    const a = acceptOffer(ws, items, "3", `${WED}T15:10`, { activity: "Read", mode: "asap" }, "rw", NOW);
    // A plan added meanwhile moves the target by its length.
    const more = [...items, plan("p8", "Plan 8", { windowId: "3", due: WED, durationMin: 10 })];
    const m = settleOffers(a.windows, more, `${WED}T15:30`);
    expect(m.windows.find((w) => w.id === "3")!.offer).toMatchObject({ target: `${WED}T16:30`, minutes: 30 });
    expect(m.windows.find((w) => w.id === "rw")).toMatchObject({ start: `${WED}T16:30`, end: `${WED}T17:00` });
    // Done at 16:45: 15 min freed, 15 earned; the reward moves to when you finished.
    const fin = more.map((i) => (["p5", "p6", "p8"].includes(i.id) ? done(i, "16:45") : i));
    const s = settleOffers(m.windows, fin, `${WED}T16:46`);
    expect(s.events.map((e) => [e.kind, e.minutes])).toEqual([["earned", 15]]);
    expect(s.windows.find((w) => w.id === "rw")).toMatchObject({ start: `${WED}T16:45`, end: `${WED}T17:00` });
    // Not done by the window's end: nothing earned, nothing taken, the locked reward goes.
    const miss = settleOffers(a.windows, items, `${WED}T17:00`);
    expect(miss.events.map((e) => [e.kind, e.minutes])).toEqual([["missed", 0]]);
    expect(miss.windows.some((w) => w.id === "rw")).toBe(false);
    expect(ledger(miss.windows, items, WED, `${WED}T17:00`).banked).toBe(75);
  });

  it("Scenario: Keep earned time in the bank and use it later", () => {
    const { ws, items } = day();
    const a = acceptOffer(ws, items, "3", `${WED}T15:10`, { activity: "Gaming", mode: "bank" }, "rw", NOW);
    expect(a.reward).toBeUndefined();
    const fin = items.map((i) => (i.id === "p5" || i.id === "p6" ? done(i, "16:20") : i));
    const s = settleOffers(a.windows, fin, `${WED}T16:20`);
    const l = ledger(s.windows, fin, WED, `${WED}T16:21`);
    expect(l).toMatchObject({ kept: 40, banked: 75, bank: 115 });
    // Use 30 min of it at 20:00 (not as a window to score).
    const sp = spendBank(s.windows, fin, WED, `${WED}T16:21`, 30, "Call a friend", `${WED}T20:00`, "sp", NOW);
    expect(sp.reward).toMatchObject({ start: `${WED}T20:00`, end: `${WED}T20:30`, reward: { status: "earned", fromBank: 30 } });
    expect(ledger(sp.windows, fin, WED, `${WED}T16:22`).bank).toBe(85);
    // Unspent minutes carry to tomorrow, up to 2 h.
    expect(carryInto(sp.windows, fin, "2027-03-04")).toBe(85);
    const big = s.windows.map((w) => (w.id === "3" ? { ...w, offer: { ...w.offer!, earned: 200 } } : w));
    expect(carryInto(big, fin, "2027-03-04")).toBe(120);
    expect(() => spendBank(ws, [], WED, `${WED}T16:00`, 10, "x", `${WED}T16:00`, "z", NOW)).toThrow(/Nothing in the time bank/);
  });

  it("Scenario: End the day with a summary", () => {
    const { ws, items } = day();
    expect(dayOver(ws, WED, `${WED}T20:59`)).toBe(false);
    expect(dayOver(ws, WED, `${WED}T21:00`)).toBe(true);
    expect(dayOver(ws, WED, "2027-03-04T08:00")).toBe(true);
    expect(dayOver([], WED, `${WED}T23:00`)).toBe(false);
    const l = ledger(ws, items, WED, `${WED}T21:30`);
    expect(l).toMatchObject({ scheduled: 340, done: 180, behind: 160, dayAhead: 0 });
    expect(addMin(`${WED}T23:50`, 20)).toBe("2027-03-04T00:10");
    // Clocking in keeps working with offers (the clock is not the reward).
    expect(planClockIn(items, ws, "p5", `${WED}T15:10`).items.find((i) => i.id === "p5")!.clock).toEqual({ in: `${WED}T15:10` });
  });
});
