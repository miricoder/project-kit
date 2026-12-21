import { describe, expect, it } from "vitest";
import { budgetStats, budgetStatus, daySpend, limitFor, setDayLimit, type SpendLimit, type PlanItem } from "@north/domain";

const plan = (id: string, due: string | undefined, costs: Array<[number, "spent" | "planned", string?]>, extra: Partial<PlanItem> = {}): PlanItem => ({
  id, text: `Plan ${id}`, kind: "task", createdAt: "2027-01-01T08:00", ...(due ? { due } : {}),
  costs: costs.map(([amountMinor, status, at], k) => ({ id: `${id}c${k}`, text: "Synthetic cost", amountMinor, kind: "other", status, at: at ?? `${due ?? "2027-01-01"}T09:00` })),
  ...extra,
} as PlanItem);

describe("Daily budget limit (slice 95)", () => {
  it("finds the limit for a day: one-day change first, else the latest everyday limit that has started", () => {
    let b: SpendLimit | undefined;
    expect(limitFor(b, "2027-01-05")).toBeNull();
    b = setDayLimit(b, "2027-01-05", 6000, "from");
    expect(limitFor(b, "2027-01-04")).toBeNull();
    expect(limitFor(b, "2027-01-05")).toBe(6000);
    expect(limitFor(b, "2027-02-01")).toBe(6000);
    b = setDayLimit(b, "2027-01-07", 2500, "day");
    expect(limitFor(b, "2027-01-07")).toBe(2500);
    expect(limitFor(b, "2027-01-08")).toBe(6000);
    b = setDayLimit(b, "2027-01-10", 8000, "from");
    expect(limitFor(b, "2027-01-09")).toBe(6000);
    expect(limitFor(b, "2027-01-10")).toBe(8000);
    expect(limitFor(b, "2027-01-07")).toBe(2500);
    expect(limitFor(setDayLimit(b, "2027-01-12", 0, "day"), "2027-01-12")).toBeNull();
    expect(limitFor(setDayLimit(b, "2027-01-06", 0, "from"), "2027-01-20")).toBeNull();
  });
  it("adds up a day's plan costs line by line, skipping dropped plans", () => {
    const items = [plan("a", "2027-01-05", [[1200, "spent"], [800, "planned"]]), plan("b", undefined, [[500, "spent", "2027-01-05T10:00"]]),
      plan("c", "2027-01-06", [[9999, "spent"]]), plan("d", "2027-01-05", [[700, "spent"]], { dropped: true } as Partial<PlanItem>)];
    expect(daySpend(items, "2027-01-05")).toEqual({ spent: 1700, planned: 800, total: 2500, count: 3 });
  });
  it("says whether the day is within, close to, about to go over or over its limit", () => {
    const b = setDayLimit(undefined, "2027-01-01", 2000, "from");
    expect(budgetStatus(undefined, [], "2027-01-05").state).toBe("none");
    expect(budgetStatus(b, [plan("a", "2027-01-05", [[1000, "spent"]])], "2027-01-05")).toMatchObject({ state: "within", left: 1000, pct: 0.5 });
    expect(budgetStatus(b, [plan("a", "2027-01-05", [[1700, "spent"]])], "2027-01-05").state).toBe("close");
    expect(budgetStatus(b, [plan("a", "2027-01-05", [[1000, "spent"], [1500, "planned"]])], "2027-01-05").state).toBe("warn");
    expect(budgetStatus(b, [plan("a", "2027-01-05", [[2600, "spent"]])], "2027-01-05")).toMatchObject({ state: "over", left: -600 });
  });
});

describe("Daily budget over time (slice 96)", () => {
  it("counts days kept and over, the streak, and how much was saved or overspent, never days still to come", () => {
    const b = setDayLimit(undefined, "2027-01-02", 2000, "from");
    const items = [plan("a", "2027-01-02", [[1500, "spent"]]), plan("b", "2027-01-03", [[2600, "spent"]]), plan("c", "2027-01-04", [[1000, "spent"], [5000, "planned"]]),
      plan("d", "2027-01-05", [[0, "spent"]]), plan("e", "2027-01-09", [[100, "spent"]])];
    const s = budgetStats(b, items, "2027-01-01", "2027-01-07", "2027-01-05");
    expect(s.days.map((d) => d.day)).toEqual(["2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"]);
    expect(s).toMatchObject({ within: 3, over: 1, streak: 2, spent: 5100, limitTotal: 8000, saved: 2900 });
    const worse = budgetStats(b, [plan("x", "2027-01-05", [[9000, "spent"]])], "2027-01-05", "2027-01-05", "2027-01-05");
    expect(worse).toMatchObject({ within: 0, over: 1, streak: 0, saved: -7000 });
    expect(budgetStats(undefined, items, "2027-01-01", "2027-01-07", "2027-01-05").days).toEqual([]);
  });
});
