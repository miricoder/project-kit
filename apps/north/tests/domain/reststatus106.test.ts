import { describe, expect, it } from "vitest";
import { changeRest, dayBank, dayRests, restCharge, setRestStatus, type TimeWindow } from "@north/domain";

const rest = (id: string, extra: Partial<TimeWindow>): TimeWindow =>
  ({ id, date: "2027-03-03", start: "2027-03-03T18:00", end: "2027-03-03T18:30", title: "Synthetic shop", category: "growth", must: false, criteria: [], itemIds: [], alerts: [], rest: true, createdAt: "2027-03-03T15:00", ...extra } as TimeWindow);
const bankRest = rest("b", { reward: { status: "earned", fromBank: 30 } });
const reward = rest("r", { reward: { status: "earned", forId: "w" } });
const at = "2027-03-03T19:00";

describe("Slice 106: how a rest went changes the time bank", () => {
  it("unset reads as before: a time-bank rest takes its minutes, a reward takes none", () => {
    expect([restCharge(bankRest), restCharge(reward)]).toEqual([30, 0]);
    expect(dayBank([bankRest, reward], [], "2027-03-03").spent).toBe(30);
  });
  it("shorter gives minutes back, longer takes more, skipped gives all back", () => {
    const s = (w: TimeWindow, st: "done" | "short" | "over" | "skipped", m?: number) => setRestStatus([w], w.id, st, m, at)[0]!;
    expect(restCharge(s(bankRest, "short", 20))).toBe(20);
    expect(restCharge(s(bankRest, "over", 45))).toBe(45);
    expect(restCharge(s(bankRest, "skipped"))).toBe(0);
    expect(restCharge(s(bankRest, "done"))).toBe(30);
    expect(restCharge(s(reward, "short", 10))).toBe(-20);
    expect(restCharge(s(reward, "over", 40))).toBe(10);
    expect(dayRests([s(bankRest, "over", 45), s(reward, "short", 10)], "2027-03-03")).toEqual({ planned: 60, taken: 55, over: 15, back: 20, count: 2 });
  });
  it("refuses minutes that do not match the status, and a locked reward", () => {
    expect(() => setRestStatus([bankRest], "b", "short", 30, at)).toThrow(/1 to 29/);
    expect(() => setRestStatus([bankRest], "b", "over", 30, at)).toThrow(/more than 30/);
    expect(() => setRestStatus([rest("l", { reward: { status: "locked", forId: "w" } })], "l", "done", undefined, at)).toThrow();
  });
  it("clearing the status, or changing the rest's length, keeps the numbers consistent", () => {
    const shorter = setRestStatus([bankRest], "b", "short", 20, at);
    expect(setRestStatus(shorter, "b", null, undefined, at)[0]!.restDone).toBeUndefined();
    const longer = changeRest(shorter, [], "b", at, { minutes: 15 }).window;
    expect(longer.restDone).toMatchObject({ status: "over", minutes: 20 });
  });
});
