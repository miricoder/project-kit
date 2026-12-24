import { describe, expect, it } from "vitest";
import { changeRest, dropRest, ledger, postponeRest, spendBank, swapRests, type TimeWindow } from "@north/domain";

// Slice 102: manage rests from the time bank. Synthetic data only.
const NOW = "2027-03-03T06:00:00.000Z";
const WED = "2027-03-03", TUE = "2027-03-02";
// Yesterday a window's reward of 90 min was kept in the bank, so 90 min carry into today.
const kept: TimeWindow = { id: "y", date: TUE, start: `${TUE}T09:00`, end: `${TUE}T10:00`, title: "Yesterday", category: "growth", must: false, criteria: [], itemIds: [], alerts: [], createdAt: NOW,
  offer: { at: `${TUE}T09:00`, target: `${TUE}T09:30`, rate: 1, minutes: 90, status: "earned", earned: 90, mode: "bank" } };
const setup = () => {
  const a = spendBank([kept], [], WED, `${WED}T12:00`, 20, "Drive home", `${WED}T13:30`, "a", NOW);
  const b = spendBank(a.windows, [], WED, `${WED}T12:00`, 30, "Walk to the station", `${WED}T14:00`, "b", NOW);
  return b.windows;
};
const bank = (ws: TimeWindow[]) => ledger(ws, [], WED, `${WED}T12:00`).bank;

describe("Slice 102: manage rests from the time bank", () => {
  it("changes what, when and how long, within the bank", () => {
    const ws = setup();
    expect(bank(ws)).toBe(40);
    const r = changeRest(ws, [], "a", `${WED}T12:00`, { title: "Read", start: `${WED}T15:00`, minutes: 30 });
    expect(r.window).toMatchObject({ title: "Read", start: `${WED}T15:00`, end: `${WED}T15:30`, reward: { fromBank: 30 } });
    expect(bank(r.windows)).toBe(30);
    // Asking for more than the bank holds is capped at what it has.
    const big = changeRest(ws, [], "a", `${WED}T12:00`, { minutes: 500 });
    expect(big.capped).toBe(true);
    expect(big.window.reward?.fromBank).toBe(60);
    expect(bank(big.windows)).toBe(0);
    expect(() => changeRest(ws, [], "a", `${WED}T12:00`, { start: `2027-03-04T09:00` })).toThrow(/own day/);
    expect(() => changeRest([kept], [], "y", `${WED}T12:00`, {})).toThrow(/Not a rest/);
  });
  it("postpones, keeping its length, and never past midnight", () => {
    const ws = setup();
    const r = postponeRest(ws, [], "b", `${WED}T12:00`, 60);
    expect(r.window).toMatchObject({ start: `${WED}T15:00`, end: `${WED}T15:30`, reward: { fromBank: 30 } });
    expect(bank(r.windows)).toBe(40);
    const late = changeRest(ws, [], "b", `${WED}T12:00`, { start: `${WED}T23:20` }).windows;
    expect(() => postponeRest(late, [], "b", `${WED}T12:00`, 15)).toThrow(/day left/);
  });
  it("swaps times with another rest the same day", () => {
    const ws = swapRests(setup(), "a", "b");
    expect(ws.find((w) => w.id === "a")).toMatchObject({ start: `${WED}T14:00`, end: `${WED}T14:20` });
    expect(ws.find((w) => w.id === "b")).toMatchObject({ start: `${WED}T13:30`, end: `${WED}T14:00` });
    expect(() => swapRests(ws, "a", "y")).toThrow();
  });
  it("removes a rest and gives its minutes back to the bank", () => {
    const r = dropRest(setup(), "b");
    expect(r.back).toBe(30);
    expect(r.windows.map((w) => w.id)).toEqual(["y", "a"]);
    expect(bank(r.windows)).toBe(70);
  });
  it("removing a reward keeps its window's offer in the bank", () => {
    const w: TimeWindow = { ...kept, id: "w", date: WED, start: `${WED}T09:00`, end: `${WED}T10:00`, offer: { ...kept.offer!, mode: "at", rewardId: "r", earned: 25 } };
    const rw: TimeWindow = { ...kept, id: "r", date: WED, start: `${WED}T18:00`, end: `${WED}T18:25`, rest: true, offer: undefined, reward: { forId: "w", status: "earned" } };
    const before = ledger([w, rw], [], WED, `${WED}T12:00`).bank;
    const r = dropRest([w, rw], "r");
    expect(r.windows.find((x) => x.id === "w")?.offer).toMatchObject({ mode: "bank", earned: 25 });
    expect(r.windows.find((x) => x.id === "w")?.offer?.rewardId).toBeUndefined();
    expect(ledger(r.windows, [], WED, `${WED}T12:00`).bank).toBe(before + 25);
  });
});
