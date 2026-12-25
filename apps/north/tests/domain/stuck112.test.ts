import { describe, expect, it } from "vitest";
import { stats, type PlanItem, type TimeWindow } from "../../packages/domain/src/index.ts";

const D = "2026-12-25";
const win = (id: string, start: string, end: string, extra: Partial<TimeWindow> = {}): TimeWindow =>
  ({ id, date: D, start: `${D}T${start}`, end: `${D}T${end}`, category: "growth", criteria: [], itemIds: ["p"], createdAt: `${D}T06:00`, ...extra } as TimeWindow);
const rolled = (extra: Partial<PlanItem> = {}): PlanItem => ({
  id: "p", kind: "task", text: "Resume Fine Tuning", createdAt: `${D}T06:00`, carried: 4, windowId: "w930",
  log: [{ at: `${D}T12:00`, windowId: "w1", outcome: "carried", to: "next" }], ...extra,
});

describe("A plan with a window doesn't need a decision (slice 112)", () => {
  it("owner's case: rolled 4×, clocked in 17:14 in window 18:30–21:30 that hasn't ended → not stuck", () => {
    const i = rolled({ clock: { in: `${D}T17:14` } } as Partial<PlanItem>);
    const s = stats([win("w930", "18:30", "21:30")], [i], D, D, `${D}T18:21`);
    expect(s.stuck).toEqual([]);
  });
  it("moved into the window by the owner after its last roll → not stuck", () => {
    const i = rolled({ log: [{ at: `${D}T12:00`, windowId: "w1", outcome: "carried", to: "next" }, { at: `${D}T13:00`, windowId: "w930", outcome: "moved", to: "window" }] } as Partial<PlanItem>);
    expect(stats([win("w930", "18:30", "21:30")], [i], D, D, `${D}T18:21`).stuck).toEqual([]);
  });
  it("only rolled there automatically, never touched → still needs a decision", () => {
    expect(stats([win("w930", "18:30", "21:30")], [rolled()], D, D, `${D}T18:21`).stuck.map((i) => i.text)).toEqual(["Resume Fine Tuning"]);
  });
  it("its window has ended or closed → needs a decision again", () => {
    const i = rolled({ clock: { in: `${D}T17:14` } } as Partial<PlanItem>);
    expect(stats([win("w930", "18:30", "21:30")], [i], D, D, `${D}T21:45`).stuck).toHaveLength(1);
    expect(stats([win("w930", "18:30", "21:30", { closed: { at: `${D}T19:00`, focus: 3, score: 0 } })], [i], D, D, `${D}T18:21`).stuck).toHaveLength(1);
  });
  it("owner's real order: worked 17:14–18:20 in an earlier window, clocked out, then rolled into 930 → not stuck", () => {
    const i = rolled({
      sessions: [{ in: `${D}T17:14`, out: `${D}T18:20` }],
      log: [{ at: `${D}T12:00`, windowId: "w1", outcome: "carried", to: "next" }, { at: `${D}T18:20`, windowId: "w2", outcome: "carried", to: "next" }],
    } as Partial<PlanItem>);
    expect(stats([win("w930", "18:30", "21:30")], [i], D, D, `${D}T18:21`).stuck).toEqual([]);
  });
  it("marked in progress (complete by 23:00) → not stuck; work only on an earlier day doesn't count", () => {
    expect(stats([win("w930", "18:30", "21:30")], [rolled({ status: "in_progress" } as Partial<PlanItem>)], D, D, `${D}T18:21`).stuck).toEqual([]);
    const old = rolled({ sessions: [{ in: "2026-12-24T10:00", out: "2026-12-24T11:00" }] } as Partial<PlanItem>);
    expect(stats([win("w930", "18:30", "21:30")], [old], D, D, `${D}T18:21`).stuck).toHaveLength(1);
  });
});
