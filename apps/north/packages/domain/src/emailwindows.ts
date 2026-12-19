/**
 * Slice 84: email my windows to myself. Picks the windows in a range, writes the readable email
 * (subject and body grouped by day) and the restore file's contents. Costs stay out unless asked.
 */
import type { PlanItem } from "./plan.ts";
import { statusOf, STATUSES, windowOrder } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import { windowPlans } from "./focus.ts";
import { addDays } from "./plaindate.ts";
import { costLabel, planCostSum } from "./plancosts.ts";
import { usd } from "./budget.ts";

/** Slice 88: "week" and "month" look ahead from today; "past7" and "past30" look back and end today. */
export type EmailRange = "window" | "today" | "past7" | "week" | "past30" | "month";
export const EMAIL_RANGES: Array<{ id: EmailRange; label: string }> = [
  { id: "window", label: "Window" }, { id: "today", label: "Today" },
  { id: "past7", label: "Past 7 days" }, { id: "week", label: "Next 7 days" },
  { id: "past30", label: "Past 30 days" }, { id: "month", label: "Next 30 days" },
];
export interface EmailPick { range: EmailRange; today: string; windowId?: string; includeCosts?: boolean }
export interface EmailSelection { from: string; to: string; windows: TimeWindow[]; items: PlanItem[]; includeCosts: boolean }

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Sat 19 Dec". */
export function dayLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${WEEK[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
const firstDay = (w: TimeWindow) => w.date ?? w.start.slice(0, 10);
/** A timed window belongs to its day (a night's sleep to the evening it starts); a span window runs to its last day. */
const lastDay = (w: TimeWindow) => {
  if (!w.level) return firstDay(w);
  const end = w.end.slice(0, 10), last = w.end.slice(11, 16) === "00:00" ? addDays(end, -1) : end;
  return last > firstDay(w) ? last : firstDay(w);
};
const live = (i: PlanItem) => !i.dropped && i.kind !== "north";
const noCosts = (i: PlanItem): PlanItem => { if (!i.costs) return i; const { costs: _c, ...rest } = i; return rest as PlanItem; };

/** The windows (and their plans) a range covers. Rest and reward windows with no plans are left out. */
export function emailSelection(windows: readonly TimeWindow[], items: readonly PlanItem[], pick: EmailPick): EmailSelection {
  const includeCosts = !!pick.includeCosts;
  let from = pick.today, to = pick.today;
  if (pick.range === "week") to = addDays(pick.today, 6);
  if (pick.range === "month") to = addDays(pick.today, 29);
  if (pick.range === "past7") from = addDays(pick.today, -6);
  if (pick.range === "past30") from = addDays(pick.today, -29);
  let chosen: TimeWindow[];
  if (pick.range === "window") {
    const w = windows.find((x) => x.id === pick.windowId);
    chosen = w ? [w] : [];
    if (w) { from = firstDay(w); to = lastDay(w); }
  } else {
    chosen = windows.filter((w) => firstDay(w) <= to && lastDay(w) >= from);
  }
  const plansOf = (w: TimeWindow) => windowPlans(w, items).filter(live);
  chosen = chosen.filter((w) => !((w.rest || w.reward) && plansOf(w).length === 0))
    .sort((a, b) => firstDay(a).localeCompare(firstDay(b)) || a.start.localeCompare(b.start));
  const seen = new Set<string>(), picked: PlanItem[] = [];
  for (const w of chosen) for (const i of plansOf(w)) if (!seen.has(i.id)) { seen.add(i.id); picked.push(includeCosts ? i : noCosts(i)); }
  return { from, to, windows: chosen.map((w) => structuredClone(w)), items: picked, includeCosts };
}

/** "NORTH windows · Sat 19 Dec – Fri 25 Dec" (one day: "NORTH windows · Sat 19 Dec"). */
export function emailSubject(s: Pick<EmailSelection, "from" | "to">): string {
  return `NORTH windows · ${dayLabel(s.from)}${s.to !== s.from ? ` – ${dayLabel(s.to)}` : ""}`;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** "Sat 19 Dec – Fri 25 Dec · 9 windows · 24 plans". */
export function emailSummary(s: EmailSelection): string {
  return `${dayLabel(s.from)}${s.to !== s.from ? ` – ${dayLabel(s.to)}` : ""} · ${plural(s.windows.length, "window")} · ${plural(s.items.length, "plan")}`;
}

const PRIO: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };
const fmtMinor = (m: number) => usd(m / 100);

/** One window as lines: its time and name, then each plan in window order with priority, status and open action items. */
export function windowLines(w: TimeWindow, s: EmailSelection): string[] {
  const plans = windowOrder(windowPlans(w, s.items).filter(live));
  const done = plans.filter((p) => statusOf(p) === "done").length;
  const time = w.level ? `${dayLabel(firstDay(w))} – ${dayLabel(lastDay(w))}` : `${w.start.slice(11, 16)}–${w.end.slice(11, 16)}`;
  const out = [`${time} ${w.title || "Window"}${plans.length ? ` · ${done}/${plans.length} done` : ""}`];
  for (const p of plans) {
    const st = statusOf(p), label = STATUSES.find((x) => x.id === st)?.label ?? "";
    out.push(st === "done" ? `  ✓ ${p.text} · Done` : `  ● ${PRIO[p.priority ?? "medium"]} · ${p.text} · ${label}`);
    for (const a of p.actions ?? []) if (!a.done) out.push(`      ☐ ${a.text}`);
    if (s.includeCosts && p.costs?.length) out.push(`      💵 ${costLabel(planCostSum(p), fmtMinor)}`);
  }
  for (const a of w.actions ?? []) if (!a.done) out.push(`  ☐ ${a.text}`);
  return out;
}

/** The readable body, grouped by day. */
export function emailBody(s: EmailSelection): string {
  if (!s.windows.length) return "No windows in this range.";
  const lines: string[] = [];
  let day = "";
  for (const w of s.windows) {
    const d = firstDay(w);
    if (d !== day) { if (day) lines.push(""); lines.push(dayLabel(d)); day = d; }
    lines.push(...windowLines(w, s));
  }
  lines.push("", "The attached file restores these windows in NORTH: Workspace → Data & privacy → Restore windows from an email, with the password you chose when you sent it.");
  return lines.join("\n");
}

/** What the attached restore file holds: the windows and their plans only, never money from Compass or Forecast. */
export function emailFileDoc(s: EmailSelection, currency = "USD"): Record<string, unknown> {
  return { schemaVersion: 1, currency, kind: "north-windows", range: { from: s.from, to: s.to }, windows: s.windows, planItems: s.items };
}
/** A .north file: Workspace → Data & privacy → Restore windows from an email reads it (slice 85). */
export const emailFileName = (today: string) => `north-windows-${today}.north`;

/** A plain check of an email address (the server checks again and sends a confirmation link). */
export function validEmail(v: string): boolean {
  const s = v.trim();
  return s.length <= 254 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i.test(s);
}
