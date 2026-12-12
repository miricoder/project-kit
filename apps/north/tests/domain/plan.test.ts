import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  mondayOf, weekFrames, itemsByDay, livesOn, removeItem, dueReminders, upcomingReminders, reminderText, shortcutURL,
  packPoints, unpackPoints, strokePath, strokeHit, snapShape, wrapText, edgePoint, clampToPage, newPage, starterNotebook, withoutBoards,
  PAGE_W, PAGE_H, CARD_H, sortPlans, daySummary, formatMinutes, statusOf, withStatus, calendarFile, movePlans, carryOver, focusRange, inFocus, type PlanItem, type PlanPage, type Stroke,
} from "@north/domain";
import { toRecords, fromRecords } from "@north/storage";

const NOW = "2027-03-01T08:00:00.000Z";
const item = (id: string, over: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "note", text: `Synthetic ${id}`, createdAt: NOW, ...over });

describe("plan notebook: pages and weeks", () => {
  it("finds the Monday of any week", () => {
    expect(mondayOf("2027-03-03")).toBe("2027-03-01"); // Wednesday
    expect(mondayOf("2027-03-01")).toBe("2027-03-01"); // Monday
    expect(mondayOf("2027-03-07")).toBe("2027-03-01"); // Sunday
    fc.assert(fc.property(fc.integer({ min: 0, max: 40_000 }), (n) => {
      const d = new Date(Date.UTC(1990, 0, 1) + n * 86_400_000).toISOString().slice(0, 10);
      const m = mondayOf(d);
      return new Date(m + "T00:00:00Z").getUTCDay() === 1 && m <= d;
    }));
  });

  it("lays out seven day frames and a notes frame inside the page", () => {
    const f = weekFrames("2027-03-01");
    expect(f.map((x) => x.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Notes"]);
    expect(f[6]!.date).toBe("2027-03-07");
    for (const r of f) { expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(PAGE_W); expect(r.y + r.h).toBeLessThanOrEqual(PAGE_H); }
  });

  it("starts a new owner with a Week page only", () => {
    const pages = starterNotebook(NOW, "2027-03-03", ["w"]);
    expect(pages.map((p) => [p.template, p.weekStart])).toEqual([["week", "2027-03-01"]]);
  });

  it("Scenario: Board pages are removed and their notes are kept", () => {
    const week = newPage("week", "w", NOW, "2027-03-03", 0);
    const board: PlanPage = { ...newPage("board", "b", NOW, "2027-03-03", 1), placements: { idea: { x: 40, y: 40 } } };
    const lined = newPage("blank", "n", NOW, "2027-03-03", 2, "Notes");
    expect(withoutBoards([week, lined])).toBeNull();
    expect(withoutBoards([week, board, lined])!.map((p) => [p.id, p.order])).toEqual([["w", 0], ["n", 1]]);
    // Notes live in planItems, which withoutBoards never touches.
  });

  it("Scenario: A dated card shows on its day and on the board", () => {
    const week = newPage("week", "w", NOW, "2027-03-03", 0);
    const board: PlanPage = { ...newPage("board", "b", NOW, "2027-03-03", 1), placements: { call: { x: 40, y: 40 } } };
    const call = item("call", { text: "Call landlord", due: "2027-03-01" });
    const byDay = itemsByDay([call, item("undated")], week.weekStart!);
    expect(byDay.get("2027-03-01")!.map((i) => i.id)).toEqual(["call"]);
    expect([...byDay.values()].flat()).toHaveLength(1);
    expect(livesOn(call, [week, board])).toEqual([{ pageId: "w", label: "Week · Mon" }, { pageId: "b", label: "Board" }]);
    // Next week's page does not show it.
    expect(livesOn(call, [{ ...week, weekStart: "2027-03-08" }])).toEqual([]);
  });

  it("deleting an item removes its placements and connectors", () => {
    const board: PlanPage = { ...newPage("board", "b", NOW, "2027-03-03", 1),
      placements: { a: { x: 0, y: 0 }, b: { x: 300, y: 0 } }, links: [{ id: "l", from: "a", to: "b" }] };
    const r = removeItem([item("a"), item("b")], [board], "a");
    expect(r.items.map((i) => i.id)).toEqual(["b"]);
    expect(Object.keys(r.pages[0]!.placements)).toEqual(["b"]);
    expect(r.pages[0]!.links).toEqual([]);
  });
});

describe("plan notebook: reminders", () => {
  const items = [
    item("past", { remindAt: "2027-03-01T07:00" }),
    item("done", { remindAt: "2027-03-01T06:00", done: true }),
    item("soon", { remindAt: "2027-03-01T20:00" }),
    item("later", { remindAt: "2027-03-05T09:00" }),
  ];
  it("Scenario: A reminder appears on Today when it is due", () => {
    expect(dueReminders(items, "2027-03-01T08:00").map((i) => i.id)).toEqual(["past"]);
    expect(upcomingReminders(items, "2027-03-01T08:00:00", 24).map((i) => i.id)).toEqual(["soon"]);
  });

  it("Scenario: Send a card to iPhone Reminders", () => {
    const it2 = item("x", { text: "Call landlord & agent", remindAt: "2027-03-05T09:00" });
    expect(reminderText(it2)).toBe("Call landlord & agent\n2027-03-05 09:00");
    const url = shortcutURL(it2);
    expect(url.startsWith("shortcuts://run-shortcut?name=NORTH%20Reminder&input=text&text=")).toBe(true);
    expect(decodeURIComponent(url.split("text=")[1]!)).toBe("Call landlord & agent\n2027-03-05 09:00");
    expect(url).not.toMatch(/[ &]agent/);
  });
});

describe("plan notebook: ink", () => {
  const line = (n: number, f: (i: number) => [number, number]) => packPoints(Array.from({ length: n }, (_, i) => [...f(i), 0.5] as [number, number, number]));

  it("Scenario: Write on a notebook page with the pen", () => {
    const pts = line(20, (i) => [100 + i * 5, 200 + Math.sin(i / 3) * 10]);
    const s: Stroke = { id: "s", tool: "pen", color: "#1b3a5c", size: 4, points: pts };
    const d = strokePath(s);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(unpackPoints(pts)).toHaveLength(20);
    expect(strokePath({ ...s, tool: "highlighter", size: 18 })).toMatch(/^M/);
  });

  it("Scenario: Erase a stroke", () => {
    const s: Stroke = { id: "s", tool: "pen", color: "#000", size: 4, points: line(10, (i) => [100 + i * 10, 100]) };
    expect(strokeHit(s, 150, 104, 6)).toBe(true);
    expect(strokeHit(s, 150, 140, 6)).toBe(false);
  });

  it("Scenario: Snap a rough shape into a clean one", () => {
    const circle = line(40, (i) => { const a = (i / 39) * Math.PI * 2; return [300 + 80 * Math.cos(a) + (i % 3) - 1, 300 + 60 * Math.sin(a) + (i % 2)]; });
    const e = snapShape(circle);
    expect(e?.kind).toBe("ellipse");
    if (e?.kind === "ellipse") { expect(Math.abs(e.rx - 80)).toBeLessThan(5); expect(Math.abs(e.ry - 60)).toBeLessThan(5); }

    const box: Array<[number, number]> = [];
    for (let i = 0; i <= 10; i++) box.push([100 + i * 20, 100 + (i % 2)]);
    for (let i = 0; i <= 8; i++) box.push([300 + (i % 2), 100 + i * 20]);
    for (let i = 0; i <= 10; i++) box.push([300 - i * 20, 260 + (i % 2)]);
    for (let i = 0; i <= 8; i++) box.push([100 + (i % 2), 260 - i * 20]);
    expect(snapShape(packPoints(box.map(([x, y]) => [x, y, 0.5])))?.kind).toBe("rect");

    expect(snapShape(line(20, (i) => [50 + i * 10, 400 + (i % 2)]))?.kind).toBe("line");
    // A scribble stays as drawn.
    expect(snapShape(line(30, (i) => [100 + (i * 37) % 90, 100 + (i * 53) % 70]))).toBeNull();
  });
});

describe("plan notebook: cards and layout", () => {
  it("wraps card text to a few lines", () => {
    expect(wrapText("Keep the apartment or sublet it for the summer months", 22, 2)).toEqual(["Keep the apartment or", "sublet it for the…"]);
    expect(wrapText("Short", 22, 2)).toEqual(["Short"]);
  });
  it("starts connectors at the edge of a card and keeps cards on the page", () => {
    expect(edgePoint({ x: 0, y: 0, w: 100, h: 50 }, { x: 300, y: 0, w: 100, h: 50 })).toEqual([100, 25]);
    expect(clampToPage(-50, 5000)).toEqual({ x: 0, y: PAGE_H - CARD_H });
  });
});

describe("plan notebook: storage", () => {
  it("Scenario: Planning stays encrypted on this device", () => {
    // Pages and items are saved as their own records, so they are encrypted and synced like other data.
    const page = newPage("board", "b1", NOW, "2027-03-03", 0);
    const doc = { schemaVersion: 1, planItems: [item("i1")], planPages: [page] };
    const recs = toRecords(doc);
    expect([...recs.keys()].sort()).toEqual(["doc/schemaVersion", "planItems/i1", "planPages/b1"]);
    const back = fromRecords(recs, ["planItems", "planPages"]);
    expect((back.planPages as PlanPage[])[0]!.id).toBe("b1");
  });
});

describe("plan notebook: day planner", () => {
  it("Scenario: Open a day and plan it with priorities and deadlines", () => {
    const list = [
      item("gym", { text: "Gym", priority: "low", time: "07:00", durationMin: 60 }),
      item("rent", { text: "Pay rent", priority: "high", time: "17:00", durationMin: 15 }),
      item("call", { text: "Call landlord", priority: "high", time: "09:00", durationMin: 30 }),
      item("read", { text: "Read lease", durationMin: 45, done: true }),
      item("plain", { text: "No details" }),
    ];
    expect(sortPlans(list).map((i) => i.id)).toEqual(["call", "rent", "plain", "gym", "read"]);
    expect(daySummary(list).text).toBe("5 plans · 1 done · 2 high · 1 h 45 min");
    expect(daySummary([]).text).toBe("No plans");
    expect(formatMinutes(90)).toBe("1 h 30 min");
    // Week frames use the same order.
    const byDay = itemsByDay(list.map((i) => ({ ...i, due: "2027-03-01" })), "2027-03-01");
    expect(byDay.get("2027-03-01")!.map((i) => i.id)).toEqual(["call", "rent", "plain", "gym", "read"]);
  });
});

describe("plan notebook: focus, moving, progress and carry-over", () => {
  it("Scenario: Plans saved before this update keep working", () => {
    // Exactly the shape saved by slice 19: no status, no stayed.
    const old = [item("a", { due: "2027-03-01", priority: "high" }), item("b", { due: "2027-03-01", done: true })];
    expect(old.map(statusOf)).toEqual(["committed", "done"]);
    expect(daySummary(old).text).toBe("2 plans · 1 done · 1 high");
    expect(sortPlans(old).map((i) => i.id)).toEqual(["a", "b"]);
    const back = fromRecords(toRecords({ schemaVersion: 1, planItems: old }), ["planItems"]);
    expect(back.planItems).toEqual(old);
  });

  it("Scenario: Track each plan as Committed, In progress, Done or TBD", () => {
    const a = item("a");
    expect(statusOf(withStatus(a, "in_progress"))).toBe("in_progress");
    expect(withStatus(a, "done").done).toBe(true);
    expect(withStatus(withStatus(a, "done"), "tbd")).toMatchObject({ status: "tbd", done: false });
    // Unticking an old Done plan makes it Committed again.
    expect(statusOf({ status: "done", done: false })).toBe("committed");
    const list = [withStatus(item("x", { durationMin: 30 }), "in_progress"), withStatus(item("y"), "tbd"), withStatus(item("z"), "done")];
    expect(daySummary(list).text).toBe("3 plans · 1 done · 1 in progress · 30 min");
    expect(sortPlans(list).map((i) => i.id).at(-1)).toBe("z");
  });

  it("Scenario: Move plans to different days", () => {
    const list = [
      item("a", { due: "2027-03-01", remindAt: "2027-03-01T09:00" }),
      item("b", { due: "2027-03-01", remindAt: "2027-02-28T18:00", stayed: true }),
      item("c", { due: "2027-03-02" }),
    ];
    const out = movePlans(list, ["a", "b"], "2027-03-04");
    expect(out.map((i) => i.due)).toEqual(["2027-03-04", "2027-03-04", "2027-03-02"]);
    expect(out[0]!.remindAt).toBe("2027-03-04T09:00"); // a reminder on the old day moves with it
    expect(out[1]!.remindAt).toBe("2027-02-28T18:00"); // a reminder on another day stays
    expect(out[1]!.stayed).toBeUndefined();
    expect(out[2]).toBe(list[2]);
  });

  it("Scenario: Decide where unfinished plans go on a new day", () => {
    const list = [
      item("old-open", { due: "2027-02-27" }),
      withStatus(item("old-going", { due: "2027-02-28", priority: "high" }), "in_progress"),
      withStatus(item("old-tbd", { due: "2027-02-28" }), "tbd"),
      withStatus(item("old-done", { due: "2027-02-28" }), "done"),
      item("old-kept", { due: "2027-02-26", stayed: true }),
      item("today", { due: "2027-03-01" }),
      item("undated"),
    ];
    expect(carryOver(list, "2027-03-01").map((i) => i.id)).toEqual(["old-open", "old-going", "old-tbd"]);
    expect(carryOver(movePlans(list, ["old-open", "old-going", "old-tbd"], "2027-03-01"), "2027-03-01")).toEqual([]);
  });

  it("Scenario: Focus on this week or one day", () => {
    expect(focusRange({ kind: "all" }, "2027-03-03")).toBeNull();
    expect(focusRange({ kind: "week" }, "2027-03-03")).toEqual({ from: "2027-03-01", to: "2027-03-07" });
    const day = focusRange({ kind: "day", date: "2027-03-05" }, "2027-03-03");
    expect(inFocus({ due: "2027-03-05" }, day)).toBe(true);
    expect(inFocus({ due: "2027-03-06" }, day)).toBe(false);
    expect(inFocus({}, day)).toBe(false);
    expect(inFocus({}, null)).toBe(true);
  });
});

describe("plan notebook: adding to Reminders and Calendar", () => {
  it("Scenario: Add a plan to Calendar with an alert", () => {
    const ics = calendarFile({ id: "p1", text: "Call landlord, about rent; today", notes: "Line 1\nLine 2", remindAt: "2027-03-05T23:45", durationMin: 30 }, "2027-03-01T08:00:00.000Z")!;
    const lines = ics.split("\r\n");
    expect(lines).toContain("DTSTART:20270305T234500");
    expect(lines).toContain("DTEND:20270306T001500"); // crosses midnight correctly
    expect(lines).toContain("SUMMARY:Call landlord\\, about rent\\; today");
    expect(lines).toContain("DESCRIPTION:Line 1\\nLine 2");
    expect(lines).toContain("TRIGGER:PT0M");
    expect(lines).toContain("DTSTAMP:20270301T080000Z");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    // A day and deadline time, or a whole day with a 09:00 alert.
    expect(calendarFile({ id: "p2", text: "Gym", due: "2027-03-02", time: "07:00" }, NOW)).toContain("DTSTART:20270302T070000");
    const allDay = calendarFile({ id: "p3", text: "Read lease", due: "2027-03-02" }, NOW)!;
    expect(allDay).toContain("DTSTART;VALUE=DATE:20270302");
    expect(allDay).toContain("DTEND;VALUE=DATE:20270303");
    expect(allDay).toContain("TRIGGER:PT9H");
    expect(calendarFile({ id: "p4", text: "Undated" }, NOW)).toBeNull();
  });
});
