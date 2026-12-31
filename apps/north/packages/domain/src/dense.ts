/**
 * Slice 152 (FEAT-PLAN-002 PBI-3): the dense timeline on Today. Pure helpers: which layout this device shows, the hour
 * marks of a window, a window's one-line summary, and the kinds of time used that day for the legend.
 */
import type { PlanItem } from "./plan.ts";
import { statusOf } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import { workedMin } from "./focus.ts";
import { fmtDur, TIME_KINDS, timeKindOf, type TimeKind } from "./timecurrency.ts";

export type PlanLayout = "cards" | "timeline";
export const PLAN_LAYOUT_KEY = "north.plan.layout";
/** The layout saved on this device; anything else is the cards. */
export const layoutOf = (stored: string | null | undefined): PlanLayout => (stored === "timeline" ? "timeline" : "cards");

/** The whole hours a window covers, from the hour it starts in to the last hour before it ends: "09:00", "10:00", … */
export function hourMarks(start: string, end: string): string[] {
  const s = Number(start.slice(11, 13)), sm = Number(start.slice(14, 16));
  const sameDay = start.slice(0, 10) === end.slice(0, 10);
  const e = sameDay ? Number(end.slice(11, 13)) + (Number(end.slice(14, 16)) > 0 ? 1 : 0) : 24;
  const out: string[] = [];
  for (let h = s; h < Math.max(e, s + 1); h++) out.push(`${String(h).padStart(2, "0")}:00`);
  if (sm > 0) out[0] = start.slice(11, 16);
  return out;
}

export interface DenseSummary { done: number; total: number; plannedMin: number; workedMin: number; line: string }
/** One line for a folded window: "2 of 5 done · 1h 30m planned · 40m worked". */
export function denseSummary(plans: readonly PlanItem[], now: string): DenseSummary {
  const done = plans.filter((i) => statusOf(i) === "done").length;
  const plannedMin = plans.reduce((a, i) => a + (i.durationMin ?? 0), 0);
  const worked = plans.reduce((a, i) => a + workedMin(i, now), 0);
  const parts = [plans.length ? `${done} of ${plans.length} done` : "No plans yet"];
  if (plannedMin) parts.push(`${fmtDur(plannedMin)} planned`);
  if (worked) parts.push(`${fmtDur(worked)} worked`);
  return { done, total: plans.length, plannedMin, workedMin: worked, line: parts.join(" · ") };
}

/** The kinds of time used by these plans, in the usual order, with how many plans each: for the legend. */
export function kindsUsed(plans: ReadonlyArray<{ item: PlanItem; window: Pick<TimeWindow, "category" | "rest"> | null }>): Array<{ kind: TimeKind; label: string; count: number }> {
  const n = new Map<TimeKind, number>();
  for (const p of plans) { const k = timeKindOf(p.item, p.window).kind; n.set(k, (n.get(k) ?? 0) + 1); }
  return TIME_KINDS.filter((k) => n.has(k.id)).map((k) => ({ kind: k.id, label: k.label, count: n.get(k.id)! }));
}
