/**
 * Slice 109: the walkthrough's sample day. SYNTHETIC only (ADR-0001): the demo workspace plus one invented day of
 * windows, plans, a rest from the time bank with a cost, a goal on the 1% rule and a daily spending limit, all made
 * relative to the current time so the steps show a living day. Held in memory by the store; never saved or synced.
 */
import { addDays, newGoal, type PlanItem, type TimeWindow } from "@north/domain";
import { demoWorkspace, type Workspace } from "@north/test-fixtures";

const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export function sampleDay(today: string, now: Date = new Date()): Workspace {
  const ws = demoWorkspace(today, now.toISOString());
  const at = (m: number) => `${today}T${hm(m)}`;
  const m = now.getHours() * 60 + now.getMinutes();
  // The working window runs from 40 minutes ago for two hours, kept inside today.
  const s = Math.min(Math.max(m - 40, 180), 1260), e = s + 120;
  const plan = (id: string, text: string, extra: Partial<PlanItem> = {}): PlanItem =>
    ({ id, kind: "task", text, due: today, status: "committed", createdAt: at(Math.max(s - 200, 0)), ...extra });
  const items: PlanItem[] = [
    plan("tour-p1", "Read the project brief", { windowId: "tour-w1", done: true, status: "done", durationMin: 45, priority: "high" }),
    plan("tour-p2", "Sketch the home page", { windowId: "tour-w1", done: true, status: "done", durationMin: 60 }),
    plan("tour-p3", "Pick a domain name", { windowId: "tour-w2", done: true, status: "done", durationMin: 20, start: hm(s), time: hm(s + 20), clock: { in: at(s), out: at(s + 28) }, doneAt: at(s + 28),
      costs: [{ id: "tour-c1", text: "Domain name", amountMinor: 1200, kind: "work", status: "spent", at: at(s + 15) }] }),
    plan("tour-p4", "Write the about page", { windowId: "tour-w2", durationMin: 45, start: hm(s + 30), time: hm(s + 75), priority: "high",
      actions: [{ id: "tour-a1", text: "Ask for two photos", done: false, at: at(s) }] }),
    plan("tour-p5", "Export project photos", { windowId: "tour-w2", durationMin: 30, start: hm(s + 80), time: hm(s + 110) }),
    plan("tour-p6", "Spanish, 20 minutes", { durationMin: 20, goalId: "tour-g1" }),
  ];
  const win = (id: string, title: string, a: number, b: number, extra: Partial<TimeWindow> = {}): TimeWindow =>
    ({ id, date: today, start: at(a), end: at(b), title, category: "growth", must: false, criteria: [], itemIds: [], alerts: [10], source: "owner", createdAt: at(Math.max(a - 60, 0)), ...extra } as TimeWindow);
  const windows: TimeWindow[] = [
    win("tour-w1", "Morning focus", s - 150, s - 30, { itemIds: ["tour-p1", "tour-p2"], clockIn: at(s - 150), clockOut: at(s - 30), closed: { at: at(s - 30), score: 1, focus: 4 },
      // Finished early and banked the freed time: the coffee break below is paid from it.
      offer: { at: at(s - 90), target: at(s - 60), rate: 1, minutes: 30, status: "earned", mode: "bank", doneAt: at(s - 60), earned: 30, planIds: ["tour-p1", "tour-p2"] } }),
    win("tour-w2", "Build portfolio site", s, e, { itemIds: ["tour-p3", "tour-p4", "tour-p5"], clockIn: at(s), category: "work" }),
    win("tour-w3", "Coffee break", e, e + 15, { title: "Coffee break", rest: true, category: "self", reward: { status: "earned", fromBank: 15 },
      costs: [{ id: "tour-c2", text: "Coffee and a snack", amountMinor: 650, kind: "food", status: "spent", at: at(e + 5) }] }),
  ];
  const goal = newGoal("tour-g1", "Learn Spanish", now.toISOString(), 0,
    { effort: { kind: "goal", totalMin: 6000, weeklyMin: 210, deadline: addDays(today, 180), start: addDays(today, -14), source: "owner" } });
  return { ...ws, name: "Walkthrough sample", demo: true, planItems: [...(ws.planItems ?? []), ...items], windows: [...(ws.windows ?? []), ...windows],
    goals: [...(ws.goals ?? []), goal], dayBudget: { limits: [{ from: addDays(today, -30), minor: 4000 }] } };
}
