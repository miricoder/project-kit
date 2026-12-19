import { describe, expect, it } from "vitest";
import { emailBody, emailFileDoc, emailFileName, emailSelection, emailSubject, emailSummary, newPlanCost, validEmail, ENGINE_VERSION, type PlanItem, type TimeWindow } from "@north/domain";
import { createArchive, readArchive, restoreWorkspace } from "@north/storage";

// SYNTHETIC data only. Slice 84: email my windows to myself.
const at = "2027-03-03T08:00:00.000Z";
const win = (id: string, date: string, start: string, end: string, title: string, extra: Partial<TimeWindow> = {}): TimeWindow =>
  ({ id, date, start: `${date}T${start}`, end: `${date}T${end}`, title, category: "work", must: false, criteria: [], itemIds: [], alerts: [], createdAt: at, ...extra }) as TimeWindow;
const plan = (id: string, windowId: string, text: string, extra: Partial<PlanItem> = {}): PlanItem => ({ id, kind: "task", text, windowId, createdAt: at, status: "committed", ...extra });

const windows: TimeWindow[] = [
  win("w1", "2027-03-03", "08:30", "10:30", "Morning focus", { actions: [{ id: "wa", text: "Clear the desk", at }] }),
  win("w2", "2027-03-03", "18:00", "19:00", "Gym"),
  win("w3", "2027-03-05", "10:00", "12:00", "Pack up"),
  win("w4", "2027-03-03", "23:00", "07:00", "Sleep", { rest: true, end: "2027-03-04T07:00" }),
  win("w5", "2027-04-20", "09:00", "10:00", "Far away"),
];
const items: PlanItem[] = [
  plan("p1", "w1", "Answer the synthetic inbox", { priority: "low" }),
  plan("p2", "w1", "Write the trip checklist", { priority: "high", actions: [{ id: "a1", text: "Book the airport ride", at }, { id: "a2", text: "Old idea", at, done: true }] }),
  plan("p3", "w1", "Call the bank", { priority: "medium", status: "in_progress" }),
  plan("p4", "w2", "Leg day", { done: true, status: "done" }),
  plan("p5", "w3", "Brunch with friends", { costs: [newPlanCost({ id: "c1", text: "Brunch", amountMinor: 1_800, kind: "food", status: "planned", at })] }),
  plan("p6", "w3", "Dropped one", { dropped: true }),
];

describe("Email my windows (slice 84)", () => {
  it("Scenario: Email my windows for the next 7 days to my confirmed address", () => {
    const s = emailSelection(windows, items, { range: "week", today: "2027-03-03" });
    expect(s.windows.map((w) => w.id)).toEqual(["w1", "w2", "w3"]);          // the empty sleep window and April are left out
    expect(s.items.map((i) => i.id).sort()).toEqual(["p1", "p2", "p3", "p4", "p5"]); // a dropped plan never goes
    expect(emailSubject(s)).toBe("NORTH windows · Wed 3 Mar – Tue 9 Mar");
    expect(emailSummary(s)).toBe("Wed 3 Mar – Tue 9 Mar · 3 windows · 5 plans");
    expect(emailBody(s)).toMatch(/^Wed 3 Mar\n08:30–10:30 Morning focus · 0\/3 done/);
    expect(emailBody(s)).toContain("\n\nFri 5 Mar\n10:00–12:00 Pack up · 0/1 done");
    expect(emailFileName("2027-03-03")).toBe("north-windows-2027-03-03.north");
    // One window, and today only.
    const one = emailSelection(windows, items, { range: "window", today: "2027-03-03", windowId: "w3" });
    expect([one.windows.length, emailSubject(one)]).toEqual([1, "NORTH windows · Fri 5 Mar"]);
    expect(emailSelection(windows, items, { range: "today", today: "2027-03-03" }).windows.map((w) => w.id)).toEqual(["w1", "w2"]);
    expect(emailSelection(windows, items, { range: "month", today: "2027-03-03" }).windows.map((w) => w.id)).toEqual(["w1", "w2", "w3"]);
    expect(validEmail("owner@example.com")).toBe(true);
    expect(validEmail("not an email")).toBe(false);
  });

  it("Scenario: The email lists plans in priority order with status and open action items", () => {
    const body = emailBody(emailSelection(windows, items, { range: "today", today: "2027-03-03" }));
    const lines = body.split("\n");
    const at = (t: string) => lines.findIndex((l) => l.includes(t));
    expect(at("Write the trip checklist")).toBeLessThan(at("Call the bank"));
    expect(at("Call the bank")).toBeLessThan(at("Answer the synthetic inbox"));
    expect(lines[at("Write the trip checklist")]).toBe("  ● High · Write the trip checklist · Committed");
    expect(lines[at("Call the bank")]).toBe("  ● Medium · Call the bank · In progress");
    expect(lines[at("Write the trip checklist") + 1]).toBe("      ☐ Book the airport ride");
    expect(body).not.toContain("Old idea");                               // done action items are left out
    expect(body).toContain("  ☐ Clear the desk");                          // the window's own open items
    expect(body).toContain("18:00–19:00 Gym · 1/1 done\n  ✓ Leg day · Done");
  });

  it("Scenario: Plan costs stay out of the email unless I include them", async () => {
    const off = emailSelection(windows, items, { range: "week", today: "2027-03-03" });
    expect(emailBody(off)).not.toMatch(/\$|💵/);
    expect(JSON.stringify(emailFileDoc(off))).not.toMatch(/amountMinor|"costs"/);
    const on = emailSelection(windows, items, { range: "week", today: "2027-03-03", includeCosts: true });
    expect(emailBody(on)).toContain("      💵 $18 planned");
    expect(JSON.stringify(emailFileDoc(on))).toContain("\"amountMinor\":1800");
    // The selection never changes the owner's own plans.
    expect(items[4]!.costs).toHaveLength(1);
  });

  it("Scenario: No windows in the range means nothing to send", () => {
    const s = emailSelection(windows, items, { range: "today", today: "2027-03-04" });
    expect(s.windows).toEqual([]);
    expect(emailSummary(s)).toMatch(/0 windows · 0 plans/);
    expect(emailBody(s)).toBe("No windows in this range.");
  });

  it("Scenario: The emailed restore file is locked and restores today", async () => {
    const s = emailSelection(windows, items, { range: "week", today: "2027-03-03" });
    const bytes = await createArchive(emailFileDoc(s) as never, "synthetic-file-password", { engineVersion: ENGINE_VERSION });
    expect(new TextDecoder().decode(bytes)).not.toContain("Write the trip checklist");   // locked: no plan text readable
    expect((await readArchive(bytes, "wrong-password-0000")).ok).toBe(false);
    const read = await readArchive(bytes, "synthetic-file-password");
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    // An emptied workspace gets every window and plan back with its own id.
    const empty = { schemaVersion: 1, currency: "USD", accounts: [], transactions: [], rules: [], trips: [], presence: [], modules: [], windows: [], planItems: [] };
    const back = await restoreWorkspace(empty as never, read, { mode: "merge", backup: async () => {} }) as unknown as { windows: TimeWindow[]; planItems: PlanItem[]; accounts: unknown[] };
    expect(back.windows.map((w) => w.id)).toEqual(["w1", "w2", "w3"]);
    expect(back.planItems.find((p) => p.id === "p2")!.actions!.map((a) => a.text)).toEqual(["Book the airport ride", "Old idea"]);
    expect(back.accounts).toEqual([]);                                       // nothing about money comes with it
  });
});
