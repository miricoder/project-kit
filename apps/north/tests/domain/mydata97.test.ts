import { describe, expect, it } from "vitest";
import { fmtBytes, kindLabel, kindOf, planClean, redact, sizeByKind, type CleanData, type PlanItem, type TimeWindow } from "@north/domain";

describe("Data on this device (slice 97)", () => {
  it("groups stored records by kind with human names, biggest first", () => {
    const s = sizeByKind([{ id: "planItems/a", bytes: 300 }, { id: "planItems/b", bytes: 200 }, { id: "windows/w", bytes: 900 }, { id: "doc/dayBudget", bytes: 80 }, { id: "doc/newThing", bytes: 10 }]);
    expect(s.map((k) => [k.label, k.count, k.bytes])).toEqual([["Windows", 1, 900], ["Plans", 2, 500], ["Daily spending limit", 1, 80], ["Setting: newThing", 1, 10]]);
    expect(kindOf("planItems/x/y")).toBe("planItems");
    expect(kindLabel("doc/cloud")).toBe("Sync and email link (this device only)");
  });
  it("writes sizes the way people read them", () => {
    expect([fmtBytes(812), fmtBytes(4300), fmtBytes(52_000), fmtBytes(3_400_000)]).toEqual(["812 B", "4.2 KB", "51 KB", "3.2 MB"]);
  });
  it("never shows keys or passwords, even in the owner's own data", () => {
    expect(redact({ cloud: { key: "nk_synthetic", emailPass: "pw", push: true }, list: [{ token: "t" }] }))
      .toEqual({ cloud: { key: "•••• (hidden)", emailPass: "•••• (hidden)", push: true }, list: [{ token: "•••• (hidden)" }] });
  });
});

const plan = (id: string, due: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text: `Plan ${id}`, due, createdAt: `${due}T08:00`, ...extra } as PlanItem);
const win = (id: string, date: string, itemIds: string[]): TimeWindow => ({ id, date, start: `${date}T09:00`, end: `${date}T10:00`, title: `Window ${id}`, itemIds } as TimeWindow);
const data = (): CleanData => ({
  planItems: [plan("old", "2026-01-10", { windowId: "w1", goalId: "g1", costs: [{ id: "c1", text: "Old lunch", amountMinor: 900, kind: "food", status: "spent", at: "2026-01-10T12:00" }] }),
    plan("new", "2026-12-21", { windowId: "w2" }), plan("mid", "2026-06-01", { windowId: "w1" })],
  windows: [win("w1", "2026-01-10", ["old", "mid"]), win("w2", "2026-12-21", ["new"])],
  goals: [{ id: "g1", name: "Synthetic goal", from: "2026-01-01", to: "2026-02-01", createdAt: "2026-01-01T08:00" } as CleanData["goals"] extends (infer G)[] | undefined ? G : never],
  transactions: [{ id: "t1", type: "expense", date: "2025-12-31", postings: [] } as CleanData["transactions"][number], { id: "t2", type: "expense", date: "2026-12-21", postings: [] } as CleanData["transactions"][number]],
  presence: [], assistant: { keep: "phone", log: [{ id: "a1", at: "2025-11-01T10:00", job: "sort", where: "phone", model: "synthetic" } as never] },
});
const T = "2026-12-21";

describe("Keep or remove by date (slice 99)", () => {
  it("removes what falls in the period and keeps links whole", () => {
    const r = planClean(data(), { kinds: ["plans"], from: "", to: "2026-03-31", mode: "remove", includeToday: false, today: T });
    expect(r.counts).toEqual({ plans: 1 });
    expect(r.patch.planItems!.map((i) => i.id)).toEqual(["new", "mid"]);
    expect(r.patch.windows!.find((w) => w.id === "w1")!.itemIds).toEqual(["mid"]);
  });
  it("a removed window frees its plans and a removed goal unlinks them; costs go line by line", () => {
    const r = planClean(data(), { kinds: ["windows", "goals", "costs"], from: "2026-01-01", to: "2026-02-28", mode: "remove", includeToday: false, today: T });
    expect(r.counts).toEqual({ windows: 1, goals: 1, costs: 1 });
    const old = r.patch.planItems!.find((i) => i.id === "old")!;
    expect(old.windowId).toBeUndefined(); expect(old.goalId).toBeUndefined(); expect(old.costs).toEqual([]);
    expect(r.patch.planItems!.find((i) => i.id === "mid")!.windowId).toBeUndefined();
    expect(r.patch.windows!.map((w) => w.id)).toEqual(["w2"]);
  });
  it("keep mode takes out everything outside the period, but never today's records unless asked", () => {
    const k = { kinds: ["plans", "transactions", "assistant"] as const, from: "2026-05-01", to: "2026-07-31", mode: "keep" as const, today: T };
    const r = planClean(data(), { ...k, includeToday: false });
    expect(r.counts).toEqual({ plans: 1, transactions: 1, assistant: 1 });
    expect(r.heldToday).toBe(2);
    expect(r.patch.planItems!.map((i) => i.id)).toEqual(["new", "mid"]);
    expect(r.patch.transactions!.map((t) => t.id)).toEqual(["t2"]);
    expect(r.patch.assistant!.log).toEqual([]);
    const all = planClean(data(), { ...k, includeToday: true });
    expect(all.total).toBe(5); expect(all.heldToday).toBe(0);
  });
  it("changes nothing when nothing matches", () => {
    const r = planClean(data(), { kinds: ["plans", "windows", "costs"], from: "2020-01-01", to: "2020-12-31", mode: "remove", includeToday: false, today: T });
    expect(r.total).toBe(0); expect(r.patch).toEqual({});
  });
});
