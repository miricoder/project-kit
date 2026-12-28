/**
 * Reminders before a deadline (owner request, slice 30, ADR-0018).
 *
 * A plan or goal has a deadline and a list of alerts, each a number of minutes before it. Every
 * alert becomes one "nudge" with its own NORTH-styled wording. The same nudges drive:
 *   - notifications while NORTH is open,
 *   - a calendar file with one short event per nudge, so the iPhone notifies even when NORTH is
 *     closed (the event title is the notification title, so each alert reads in NORTH's style),
 *   - later, push notifications sent by a server (the nudge is the payload).
 * Times are the phone's local wall-clock time ("YYYY-MM-DDTHH:MM"); all-day deadlines are 09:00.
 */
import { goalTotal, decisionOf, type Goal } from "./goals.ts";
import { statusOf, type PlanItem } from "./plan.ts";

export const ALERT_PRESETS: ReadonlyArray<{ min: number; label: string }> = [
  { min: 0, label: "At the time" },
  { min: 15, label: "15 min before" },
  { min: 60, label: "1 hour before" },
  { min: 120, label: "2 hours before" },
  { min: 1440, label: "1 day before" },
  { min: 4320, label: "3 days before" },
  { min: 10080, label: "1 week before" },
  { min: 20160, label: "2 weeks before" },
  { min: 43200, label: "30 days before" },
];
export type AlertUnit = "minutes" | "hours" | "days" | "weeks";
export const UNIT_MIN: Record<AlertUnit, number> = { minutes: 1, hours: 60, days: 1440, weeks: 10080 };
/** Most alerts one deadline can have. */
export const MAX_ALERTS = 12;
/** Furthest an alert can be before its deadline: one year. */
export const MAX_ALERT_MIN = 366 * 1440;

/** Default alerts: plans at the time; goals 2 weeks, 1 week and 1 day before; decisions 3 days before and on the day. */
export const DEFAULT_PLAN_ALERTS: readonly number[] = [0];
export const DEFAULT_GOAL_ALERTS: readonly number[] = [20160, 10080, 1440];
export const DEFAULT_DECIDE_ALERTS: readonly number[] = [4320, 0];

/** Sorted (furthest first), de-duplicated, valid alerts. */
export function cleanAlerts(list: readonly number[]): number[] {
  return [...new Set(list.filter((m) => Number.isInteger(m) && m >= 0 && m <= MAX_ALERT_MIN))].sort((a, b) => b - a).slice(0, MAX_ALERTS);
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** "At the time", "3 days before", "1 week before", "90 minutes before". */
export function alertLabel(min: number): string {
  const p = ALERT_PRESETS.find((x) => x.min === min);
  if (p) return p.label;
  return `${span(min)} before`;
}
function span(min: number): string {
  if (min % 10080 === 0) return plural(min / 10080, "week");
  if (min % 1440 === 0) return plural(min / 1440, "day");
  if (min % 60 === 0) return plural(min / 60, "hour");
  return plural(min, "minute");
}

// Local wall-clock arithmetic: a floating stamp is treated as UTC so no time zone shifts it.
const toMs = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16));
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 16);
export const shiftStamp = (s: string, minutes: number) => fromMs(toMs(s) + minutes * 60_000);

export interface AlertTarget {
  /** Stable key, used for event ids and to notify once. */
  key: string;
  kind: "plan" | "goal" | "decide" | "window" | "start" | "stay" | "pay";
  name: string;
  /** Second line: status, cost, place or priority. */
  detail: string;
  /** "YYYY-MM-DDTHH:MM"; all-day deadlines are 09:00. */
  deadline: string;
  allDay: boolean;
  /** Last day for multi-day goals (the calendar event spans it). */
  until?: string;
  alerts: number[];
  /** An extra reminder at an exact time (a plan's "Remind me at"). */
  extraAt?: string;
  /** Hash route that opens the plan or goal, e.g. "#/goals". */
  route: string;
  undecided?: boolean;
}

export interface Nudge {
  key: string;
  at: string;
  /** Notification title, NORTH style: "⚑ ATHX Las Vegas · in 7 days". */
  title: string;
  /** Second line: "Decided · $1,540 · Las Vegas". */
  body: string;
  /** One line of encouragement that fits how close it is. */
  motivation: string;
  route: string;
  minutesBefore: number | null;
}

const GLYPH: Record<AlertTarget["kind"], string> = { plan: "◆", goal: "⚑", decide: "?", window: "⏱", start: "▶", stay: "✈", pay: "$" };

function relative(t: AlertTarget, min: number): string {
  if (t.kind === "window") return min === 0 ? "ended" : `closes in ${span(min)}`;
  // Clock in (slice 44): before the start, at it, and nudges after it when not clocked in.
  if (t.kind === "start") return min > 0 ? `starts in ${span(min)}` : min === 0 ? "starts now" : `started ${span(-min)} ago · not clocked in`;
  if (t.kind === "stay") return min === 0 ? "last day" : `ends in ${span(min)}`;
  if (t.kind === "pay") return min === 0 ? "today" : "tomorrow";
  if (min === 0) return t.kind === "goal" ? "starts today" : t.kind === "decide" ? "decide today" : t.allDay ? "today" : "now";
  return t.kind === "decide" ? `decide in ${span(min)}` : `in ${span(min)}`;
}

function motivation(t: AlertTarget, min: number | null): string {
  if (t.kind === "start") return min !== null && min < 0 ? "Clock in now, shift the window or skip it: one tap in NORTH." : "Get set: clock in when you start and the pace line starts with you.";
  if (t.kind === "window") return min === 0 ? "Tap to close it out: mark what you met and decide where the rest goes." : min !== null && min <= 5 ? "Last minutes. Finish the one thing that moves the score." : "Check your criteria: what will you get done before it closes?";
  if (t.kind === "stay") return "Still there? Leaving as planned or staying longer: one tap in NORTH.";
  if (t.kind === "pay") return "Once it has left checking, tap Paid in NORTH. Nothing is paid by itself.";
  if (t.kind === "decide") return min === 0 ? "Decision day. Going or not going — one tap in NORTH." : "A decision is coming up. Check the cost and choose before prices move.";
  if (t.kind === "goal") {
    if (t.undecided) return "Still undecided. Decide while there is time to plan it well.";
    if (min === 0) return "Today's the day. You planned for this — go get it.";
    if (min !== null && min <= 6 * 1440) return "Final stretch. Check flights, stay and kit.";
    return "Lock in the details now and arrive ready.";
  }
  if (min === 0 || min === null) return "It's time. Start now — you already decided this matters.";
  return "Coming up. Clear the time you planned for it.";
}

/** Every nudge for one deadline, oldest first. */
export function nudges(t: AlertTarget): Nudge[] {
  const out: Nudge[] = t.alerts.map((m) => ({
    key: `${t.key}:${m}`, at: shiftStamp(t.deadline, -m),
    title: `${GLYPH[t.kind]} ${t.name} · ${relative(t, m)}`, body: t.detail, motivation: motivation(t, m), route: t.route, minutesBefore: m,
  }));
  if (t.extraAt && !t.alerts.some((m) => shiftStamp(t.deadline, -m) === t.extraAt))
    out.push({ key: `${t.key}:at:${t.extraAt}`, at: t.extraAt, title: `${GLYPH[t.kind]} ${t.name} · reminder`, body: t.detail, motivation: motivation(t, null), route: t.route, minutesBefore: null });
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

const money = (minor: number) => `$${Math.round(minor / 100).toLocaleString("en-US")}`;

/** A plan's deadline: its day and deadline time, its day at 09:00, or else its "Remind me at" time. Done plans have none. */
export function planTarget(i: PlanItem): AlertTarget | null {
  if (statusOf(i) === "done") return null;
  const name = i.text.trim() || "Plan";
  const detail = [i.priority ? `${i.priority[0]!.toUpperCase()}${i.priority.slice(1)} priority` : "", i.category ?? "", i.due && i.time ? `due ${i.time}` : ""].filter(Boolean).join(" · ") || "NORTH plan";
  // Slice 57: tapping it opens this plan's quick update.
  const base = { key: `plan:${i.id}`, kind: "plan" as const, name, detail, route: `#/plan?open=plan:${i.id.replace(/[^\w-]/g, "").slice(0, 64)}` };
  if (i.due) {
    const allDay = !i.time;
    return { ...base, deadline: `${i.due}T${i.time ?? "09:00"}`, allDay, alerts: cleanAlerts(i.alerts ?? (i.remindAt ? [] : DEFAULT_PLAN_ALERTS)), extraAt: i.remindAt };
  }
  if (i.remindAt) return { ...base, deadline: i.remindAt, allDay: false, alerts: cleanAlerts(i.alerts ?? DEFAULT_PLAN_ALERTS) };
  return null;
}

/** A goal's deadlines: its start (dated, not dropped) and, while undecided or waiting, its decide-by day. */
export function goalTargets(g: Goal): AlertTarget[] {
  if (g.decision === "dropped") return [];
  const total = goalTotal(g);
  const undecided = g.decision === "undecided" || g.decision === "waiting";
  const detail = [decisionOf(g.decision).label + (g.decision === "waiting" && g.waitingFor ? ` for ${g.waitingFor}` : ""), total ? money(total) : "", g.place ?? ""].filter(Boolean).join(" · ");
  const out: AlertTarget[] = [];
  if (g.from) out.push({ key: `goal:${g.id}`, kind: "goal", name: g.name, detail, deadline: `${g.from}T09:00`, allDay: true, until: g.to && g.to > g.from ? g.to : undefined,
    alerts: cleanAlerts(g.alerts ?? DEFAULT_GOAL_ALERTS), route: "#/goals", undecided });
  if (undecided && g.decideBy) out.push({ key: `decide:${g.id}`, kind: "decide", name: g.name, detail, deadline: `${g.decideBy}T09:00`, allDay: true,
    alerts: cleanAlerts(g.decideAlerts ?? DEFAULT_DECIDE_ALERTS), route: "#/goals", undecided });
  return out;
}

/** All nudges from plans and goals that are still ahead of `now` (local stamp), soonest first. */
export function upcomingNudges(items: readonly PlanItem[], goals: readonly Goal[], now: string, extra: readonly AlertTarget[] = []): Nudge[] {
  return [...extra.flatMap(nudges), ...items.flatMap((i) => { const t = planTarget(i); return t ? nudges(t) : []; }), ...goals.flatMap((g) => goalTargets(g).flatMap(nudges))]
    .filter((n) => n.at > now.slice(0, 16)).sort((a, b) => a.at.localeCompare(b.at));
}

/** Nudges that came due after `since` and by `now`: what to notify about while NORTH is open. */
export function nudgesDue(items: readonly PlanItem[], goals: readonly Goal[], since: string, now: string, extra: readonly AlertTarget[] = []): Nudge[] {
  return [...extra.flatMap(nudges), ...items.flatMap((i) => { const t = planTarget(i); return t ? nudges(t) : []; }), ...goals.flatMap((g) => goalTargets(g).flatMap(nudges))]
    .filter((n) => n.at > since.slice(0, 16) && n.at <= now.slice(0, 16)).sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * A calendar file for one or more deadlines. Each deadline is an event; each future alert is its
 * own five-minute event with an alert at its start, titled in NORTH's style, so the iPhone shows
 * that title when it fires — even with NORTH closed. Null when nothing is left to remind about.
 */
export function alertsCalendar(targets: readonly AlertTarget[], now: string, nowISO: string, appUrl: string): string | null {
  const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const ymd = (d: string) => d.slice(0, 10).replace(/-/g, "");
  const local = (s: string) => `${ymd(s)}T${s.slice(11, 13)}${s.slice(14, 16)}00`;
  const stamp = `${nowISO.replace(/[-:]/g, "").slice(0, 15)}Z`;
  const ev: string[] = [];
  for (const t of targets) {
    const ahead = nudges(t).filter((n) => n.at > now.slice(0, 16));
    if (!ahead.length && t.deadline.slice(0, 10) < now.slice(0, 10)) continue;
    const link = `${appUrl}${t.route}`;
    ev.push("BEGIN:VEVENT", `UID:${t.key.replace(/:/g, "-")}@north.app`, `DTSTAMP:${stamp}`);
    if (t.allDay) {
      const end = shiftStamp(`${(t.until ?? t.deadline).slice(0, 10)}T00:00`, 1440);
      ev.push(`DTSTART;VALUE=DATE:${ymd(t.deadline)}`, `DTEND;VALUE=DATE:${ymd(end)}`);
    } else ev.push(`DTSTART:${local(t.deadline)}`, `DTEND:${local(shiftStamp(t.deadline, 30))}`);
    ev.push(`SUMMARY:${esc(`${GLYPH[t.kind]} ${t.kind === "decide" ? `Decide: ${t.name}` : t.name}`)}`, `DESCRIPTION:${esc(`${t.detail}\nOpen in NORTH: ${link}`)}`, `URL:${link}`, "END:VEVENT");
    for (const n of ahead) {
      ev.push("BEGIN:VEVENT", `UID:${n.key.replace(/:/g, "-")}@north.app`, `DTSTAMP:${stamp}`,
        `DTSTART:${local(n.at)}`, `DTEND:${local(shiftStamp(n.at, 5))}`, `SUMMARY:${esc(n.title)}`, `LOCATION:${esc(n.body)}`,
        `DESCRIPTION:${esc(`${n.motivation}\n${n.body}\nOpen in NORTH: ${link}`)}`, `URL:${link}`, "TRANSP:TRANSPARENT",
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(n.title)}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
    }
  }
  if (!ev.length) return null;
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NORTH//Reminders//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:NORTH", ...ev, "END:VCALENDAR"].join("\r\n") + "\r\n";
}
