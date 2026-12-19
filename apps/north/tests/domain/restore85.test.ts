import { describe, expect, it } from "vitest";
import { applyWindowsFile, emailFileDoc, emailSelection, newPlanCost, previewWindowsFile, readWindowsFile, restoredLine, windowsFileReason, ENGINE_VERSION, type PlanItem, type TimeWindow, type WindowsFile } from "@north/domain";
import { createArchive, readArchive } from "@north/storage";

// SYNTHETIC data only. Slice 85: restore windows from a file I emailed myself.
const at = "2027-03-03T08:00:00.000Z";
const PASS = "synthetic restore pw";
const win = (id: string, date: string, start: string, end: string, title: string, extra: Partial<TimeWindow> = {}): TimeWindow =>
  ({ id, date, start: `${date}T${start}`, end: `${date}T${end}`, title, category: "work", must: false, criteria: [], itemIds: [], alerts: [], createdAt: at, ...extra }) as TimeWindow;
const plan = (id: string, windowId: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text, windowId, createdAt: at, status: "committed", ...extra });

const windows: TimeWindow[] = [
  win("w1", "2027-03-03", "08:30", "10:30", "Morning focus", { actions: [{ id: "wa", text: "Clear the desk", at }] }),
  win("w2", "2027-03-03", "18:00", "19:00", "Gym"),
  win("w3", "2027-03-05", "10:00", "12:00", "Pack up"),
];
const items: PlanItem[] = [
  plan("p1", "w1", "Write the trip checklist", { priority: "high", actions: [{ id: "a1", text: "Book the airport ride", at }] }),
  plan("p2", "w1", "Call the bank", { status: "in_progress" }),
  plan("p3", "w2", "Leg day", { done: true, status: "done" }),
  plan("p4", "w3", "Brunch with friends", { costs: [newPlanCost({ id: "c1", text: "Brunch", amountMinor: 1_800, kind: "food", status: "planned", at })] }),
];
/** The file as it comes out of an email, unlocked with its password. */
async function emailed(includeCosts = false): Promise<WindowsFile> {
  const sel = emailSelection(windows, items, { range: "week", today: "2027-03-03", includeCosts });
  const bytes = await createArchive(emailFileDoc(sel, "USD") as never, PASS, { engineVersion: ENGINE_VERSION });
  const r = await readArchive(bytes, PASS);
  if (!r.ok) throw new Error(r.reason);
  const f = readWindowsFile(r.data);
  if (!f.ok) throw new Error(f.reason);
  return f.file;
}
const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id).sort();

describe("Restore windows from an email (slice 85)", () => {
  it("Scenario: Restore every window and plan from an emailed file into an empty workspace", async () => {
    const f = await emailed();
    const p = previewWindowsFile({ windows: [], planItems: [] }, f);
    expect([p.windowsToAdd, p.plansToAdd, p.windowsHere, p.nothingNew]).toEqual([3, 4, 0, false]);
    const out = applyWindowsFile({ windows: [], planItems: [] }, f, "add");
    expect(ids(out.windows)).toEqual(["w1", "w2", "w3"]);
    expect(ids(out.planItems)).toEqual(["p1", "p2", "p3", "p4"]);
    // On the right days and times, with their action items and status.
    expect(out.windows.find((w) => w.id === "w3")).toMatchObject({ date: "2027-03-05", start: "2027-03-05T10:00", end: "2027-03-05T12:00", title: "Pack up" });
    expect(out.windows.find((w) => w.id === "w1")!.actions).toEqual([{ id: "wa", text: "Clear the desk", at }]);
    expect(out.planItems.find((i) => i.id === "p1")!.actions).toEqual([{ id: "a1", text: "Book the airport ride", at }]);
    expect(out.planItems.find((i) => i.id === "p3")).toMatchObject({ done: true, status: "done", windowId: "w2" });
    expect(restoredLine(p, "add")).toBe("Back: 3 windows, 4 plans.");
  });

  it("Scenario: The preview counts what will be added and what is already here", async () => {
    const f = await emailed();
    // This device still has Morning focus (renamed since) and one of its plans; a plan of its own too.
    const mine = { windows: [{ ...windows[0]!, title: "Deep work" }], planItems: [{ ...items[0]!, text: "Checklist (edited)" }, plan("own", "w1", "My own plan")] };
    const p = previewWindowsFile(mine, f);
    expect([p.windowsToAdd, p.plansToAdd, p.windowsHere, p.plansHere]).toEqual([2, 3, 1, 1]);
    expect(p.rows.map((r) => [r.label, r.here])).toEqual([["Wed 3 Mar · Gym", false], ["Fri 5 Mar · Pack up", false], ["Wed 3 Mar · Morning focus", true]]);
    const out = applyWindowsFile(mine, f, "add");
    // Nothing already here changes.
    expect(out.windows.find((w) => w.id === "w1")!.title).toBe("Deep work");
    expect(out.planItems.find((i) => i.id === "p1")!.text).toBe("Checklist (edited)");
    expect(out.planItems.find((i) => i.id === "own")).toBeDefined();
    expect(ids(out.planItems)).toEqual(["own", "p1", "p2", "p3", "p4"]);
  });

  it("Scenario: Restoring the same file twice adds nothing", async () => {
    const f = await emailed();
    const once = applyWindowsFile({ windows: [], planItems: [] }, f, "add");
    const p = previewWindowsFile(once, f);
    expect([p.windowsToAdd, p.plansToAdd, p.nothingNew]).toEqual([0, 0, true]);
    const twice = applyWindowsFile(once, f, "add");
    expect(twice).toEqual(once);
  });

  it("Scenario: A changed, foreign or newer file changes nothing and says why", async () => {
    const sel = emailSelection(windows, items, { range: "week", today: "2027-03-03" });
    const bytes = await createArchive(emailFileDoc(sel) as never, PASS, { engineVersion: ENGINE_VERSION });
    const outer = JSON.parse(new TextDecoder().decode(bytes));
    // Edited after it was sent.
    const edited = { ...outer, ct: outer.ct.slice(0, 40) + (outer.ct[40] === "A" ? "B" : "A") + outer.ct.slice(41) };
    const r1 = await readArchive(new TextEncoder().encode(JSON.stringify(edited)), PASS);
    expect(r1.ok).toBe(false);
    expect(windowsFileReason((r1 as { reason: string }).reason)).toBe("Wrong password, or the file was changed after it was sent.");
    // Another app's file.
    const r2 = await readArchive(new TextEncoder().encode('{"hello":"world"}'), PASS);
    expect(windowsFileReason((r2 as { reason: string }).reason)).toBe("This file is not an emailed NORTH windows file.");
    // A newer NORTH.
    const r3 = await readArchive(new TextEncoder().encode(JSON.stringify({ ...outer, formatVersion: 2 })), PASS);
    expect(windowsFileReason((r3 as { reason: string }).reason)).toBe("This file was made by a newer NORTH. Update NORTH, then try again.");
    expect(readWindowsFile({ schemaVersion: 2, kind: "north-windows", windows: [] })).toEqual({ ok: false, reason: "This file was made by a newer NORTH. Update NORTH, then try again." });
    // A full backup, or windows that cannot be read.
    expect(readWindowsFile({ schemaVersion: 1, accounts: [], transactions: [] })).toEqual({ ok: false, reason: "This is a full NORTH backup. Use Restore from a .north file below." });
    expect(readWindowsFile({ schemaVersion: 1, kind: "north-windows", windows: [{ id: "x" }] })).toEqual({ ok: false, reason: "The windows in this file cannot be read." });
  });

  it("Scenario: Replace with the emailed version, then Undo", async () => {
    const f = await emailed();
    const mine = { windows: [{ ...windows[0]!, title: "Deep work" }, win("w9", "2027-03-04", "09:00", "10:00", "Mine only")], planItems: [{ ...items[0]!, text: "Checklist (edited)" }] };
    const before = structuredClone(mine);
    const out = applyWindowsFile(mine, f, "replace");
    expect(out.windows.find((w) => w.id === "w1")!.title).toBe("Morning focus");          // back as emailed
    expect(out.planItems.find((i) => i.id === "p1")!.text).toBe("Write the trip checklist");
    expect(out.windows.find((w) => w.id === "w9")!.title).toBe("Mine only");             // outside the file: untouched
    expect(ids(out.windows)).toEqual(["w1", "w2", "w3", "w9"]);
    expect(mine).toEqual(before);                                                         // nothing changed in place, so Undo is the old copy
    const p = previewWindowsFile(mine, f);
    expect(restoredLine(p, "replace", p.windowsHere)).toBe("Back as emailed: 1 window put back, 2 windows and 3 plans added.");
  });

  it("Scenario: Plan costs come back with their plans", async () => {
    const withCosts = applyWindowsFile({ windows: [], planItems: [] }, await emailed(true), "add");
    expect(withCosts.planItems.find((i) => i.id === "p4")!.costs).toEqual(items[3]!.costs);
    const without = applyWindowsFile({ windows: [], planItems: [] }, await emailed(false), "add");
    expect(without.planItems.find((i) => i.id === "p4")!.costs).toBeUndefined();
  });

  it("Scenario: Restore never touches Compass, Forecast or settings", async () => {
    const ws = { windows: [], planItems: [], accounts: [{ id: "chk" }], rules: [{ id: "r1" }], settings: { theme: "dark" } };
    const out = applyWindowsFile(ws, await emailed(), "replace");
    expect(Object.keys(out).sort()).toEqual(["planItems", "windows"]);                    // the only fields the app patches
  });
});
