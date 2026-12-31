import { describe, expect, it } from "vitest";
import { denseSummary, hourMarks, kindsUsed, layoutOf, type PlanItem, type TimeWindow } from "@north/domain";

const D = "2027-04-01";
const plan = (o: Partial<PlanItem> & { id: string; text: string }): PlanItem => ({ kind: "task", createdAt: `${D}T08:00:00Z`, due: D, status: "committed", ...o } as PlanItem);
const win = (o: Partial<TimeWindow>): Pick<TimeWindow, "category" | "rest"> => ({ category: "work", ...o } as TimeWindow);

describe("Dense timeline (slice 152)", () => {
  it("Scenario: The layout is saved on this device and is the cards unless I chose the timeline", () => {
    expect(layoutOf("timeline")).toBe("timeline");
    expect(layoutOf("cards")).toBe("cards");
    expect(layoutOf(null)).toBe("cards");
    expect(layoutOf("anything")).toBe("cards");
  });

  it("Scenario: A window shows the hours it covers in the gutter", () => {
    expect(hourMarks(`${D}T09:00`, `${D}T12:00`)).toEqual(["09:00", "10:00", "11:00"]);
    expect(hourMarks(`${D}T14:30`, `${D}T16:15`)).toEqual(["14:30", "15:00", "16:00"]);
    expect(hourMarks(`${D}T22:00`, "2027-04-02T01:00")).toEqual(["22:00", "23:00"]);
    expect(hourMarks(`${D}T09:00`, `${D}T09:20`)).toEqual(["09:00"]);
  });

  it("Scenario: A folded window says in one line how far it got", () => {
    const ps = [
      plan({ id: "a", text: "Client strategy deep dive", durationMin: 90, sessions: [{ in: `${D}T09:00`, out: `${D}T09:40` }] }),
      plan({ id: "b", text: "Inbox", durationMin: 30, status: "done", done: true }),
      plan({ id: "c", text: "Call" }),
    ];
    expect(denseSummary(ps, `${D}T10:00`)).toEqual({ done: 1, total: 3, plannedMin: 120, workedMin: 40, line: "1 of 3 done · 2h planned · 40m worked" });
    expect(denseSummary([], `${D}T10:00`).line).toBe("No plans yet");
  });

  it("Scenario: The legend shows the kinds of time used that day, in order", () => {
    const used = kindsUsed([
      { item: plan({ id: "a", text: "Inbox zero" }), window: win({}) },
      { item: plan({ id: "b", text: "Thing", timeKind: "deep" }), window: null },
      { item: plan({ id: "c", text: "Email replies" }), window: win({}) },
    ]);
    expect(used).toEqual([{ kind: "deep", label: "Deep work", count: 1 }, { kind: "shallow", label: "Shallow work", count: 2 }]);
    expect(kindsUsed([])).toEqual([]);
  });
});
