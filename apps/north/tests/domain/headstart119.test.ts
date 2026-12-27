import { describe, expect, it } from "vitest";
import { headStartLine, headStartNudge, headStartRecord, type PlanItem, type TimeWindow } from "@north/domain";

// Synthetic data only: Wednesday 3 March 2027.
const at = "2027-03-03T08:00:00.000Z";
const D = "2027-03-03";
const win = (id: string, start: string, end: string, extra: Partial<TimeWindow> = {}): TimeWindow => ({
  id, date: D, start: `${D}T${start}`, end: `${D}T${end}`, title: id, category: "growth", must: false, criteria: [], itemIds: [], alerts: [], source: "owner", createdAt: at, ...extra,
});
/** A plan in window `w`, worked from `a` to `b` and done at `b`. */
const did = (w: string, a: string, b: string): PlanItem => ({ id: `${w}-p`, kind: "task", text: `Task ${w}`, status: "done", done: true, doneAt: `${D}T${b}`, due: D, windowId: w, createdAt: at, sessions: [{ in: `${D}T${a}`, out: `${D}T${b}` }] });
const todo = (w: string): PlanItem => ({ id: `${w}-p`, kind: "task", text: `Task ${w}`, status: "committed", due: D, windowId: w, createdAt: at });

describe("slice 119: the head start habit record and the nudge", () => {
  const ws = [win("A", "09:30", "10:00"), win("B", "11:30", "12:00"), win("C", "13:30", "14:00"), win("E", "14:30", "15:00"), win("N", "16:00", "17:00")];
  const its = [did("A", "09:20", "09:50"), did("B", "11:20", "11:55"), did("C", "13:20", "14:10"), did("E", "14:35", "15:10"), todo("N")];

  it("Scenario: Head starts are counted, with on-time finishes with and without one", () => {
    const r = headStartRecord(ws, its, D, D, `${D}T15:30`);
    // A and B finished on time with a head start; C ran late; E had none and ran late. N is not over.
    expect(r).toEqual({ withHs: { windows: 3, onTime: 2 }, without: { windows: 1, onTime: 0 } });
    expect(headStartLine(r)).toBe("3 head starts · on time 2 of 3 with one, 0 of 1 without");
    expect(headStartLine(headStartRecord(ws, its, "2027-03-04", "2027-03-04", `${D}T15:30`))).toBe("");
  });

  it("Scenario: Free time before the next window points to my record, only with 3 head starts and 15 free minutes", () => {
    expect(headStartNudge(ws, its, `${D}T15:30`)).toMatchObject({ window: { id: "N" }, freeMin: 30, record: { withHs: { windows: 3, onTime: 2 } } });
    expect(headStartNudge(ws, its, `${D}T15:50`)).toBeNull();                               // 10 free minutes
    expect(headStartNudge(ws.filter((w) => w.id !== "C"), its, `${D}T15:30`)).toBeNull();    // only 2 head starts
    // Free time is only the gap before the window: another window up to 15:50 leaves 10 minutes.
    expect(headStartNudge([...ws, win("R", "15:00", "15:50")], its, `${D}T15:30`)).toBeNull();
    // Once the head start has begun, or the window has nothing left to do, it stops.
    expect(headStartNudge(ws, [...its.slice(0, 4), { ...todo("N"), clock: { in: `${D}T15:40` } }], `${D}T15:45`)).toBeNull();
    expect(headStartNudge(ws, [...its.slice(0, 4), did("N", "16:00", "16:30")], `${D}T15:30`)).toBeNull();
  });
});
