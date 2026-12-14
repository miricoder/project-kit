/**
 * Flexibility (slice 42, owner feedback 2026-12-13): move a plan to any day and time in one step, mark it
 * as waiting on someone with a follow-up reminder, repeat plans, and snooze reminders.
 *
 * Pure: callers pass the clock and ids.
 */
import { addDays, daysInMonth, parts } from "./plaindate.ts";
import { statusOf, withStatus, type PlanItem, type Repeat } from "./plan.ts";
import { assignToWindow, type TimeWindow } from "./windows.ts";

export const REPEATS: Array<{ id: Repeat; label: string }> = [
  { id: "daily", label: "Every day" }, { id: "weekdays", label: "Every weekday" }, { id: "weekly", label: "Every week" }, { id: "monthly", label: "Every month" },
];

const pad = (n: number) => String(n).padStart(2, "0");
const toMin = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);
const fromMin = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

export interface MoveTarget {
  /** The new day; null puts the plan in Later (no date). */
  date: string | null;
  /** Planned start on that day, "HH:MM"; omitted means any time that day. */
  start?: string;
  /** Waiting on someone: status Waiting, with what it waits on. */
  waiting?: boolean;
  followUp?: string;
  /** Remind me at the new day and time (09:00 when no time is given). */
  remind?: boolean;
}

/**
 * Move a plan to another day and time. It leaves its window; when a window on the new day covers the new
 * start, it goes into that window. A planned length is kept (a 10:00–10:30 plan moved to 14:00 ends 14:30).
 * Without a new start, a deadline stays and a planned start is cleared.
 */
export function moveTo(windows: readonly TimeWindow[], items: readonly PlanItem[], id: string, to: MoveTarget, now: string):
  { windows: TimeWindow[]; items: PlanItem[]; window?: TimeWindow } {
  const it = items.find((i) => i.id === id);
  if (!it) return { windows: [...windows], items: [...items] };
  const n = now.slice(0, 16);
  const len = it.start && it.time && toMin(it.time) > toMin(it.start) ? toMin(it.time) - toMin(it.start) : it.durationMin;
  const start = to.date && to.start ? to.start : undefined;
  const time = start ? (len && toMin(start) + len < 24 * 60 ? fromMin(toMin(start) + len) : undefined) : it.start ? undefined : it.time;
  const remindAt = to.remind && to.date ? `${to.date}T${start ?? "09:00"}` : it.remindAt && it.remindAt > n ? it.remindAt : undefined;
  const status = to.waiting ? "waiting" : statusOf(it) === "waiting" || statusOf(it) === "done" ? "committed" : statusOf(it);
  const { stayed: _s, windowId: _w, start: _st, time: _t, remindAt: _r, followUp: _f, ...rest } = it;
  const moved: PlanItem = withStatus({
    ...rest,
    due: to.date ?? undefined,
    ...(start ? { start } : {}), ...(time ? { time } : {}), ...(remindAt ? { remindAt } : {}),
    ...(to.waiting && to.followUp?.trim() ? { followUp: to.followUp.trim().slice(0, 120) } : to.waiting && it.followUp ? { followUp: it.followUp } : {}),
    ...(to.remind && it.alerts === undefined ? { alerts: [0] } : {}),
    log: [...(it.log ?? []), { at: n, windowId: it.windowId ?? "", outcome: "moved" as const, to: to.date ? `${to.date}${start ? `T${start}` : ""}` : "later" }],
  }, status);
  let r = { windows: windows.map((w) => (w.itemIds.includes(id) ? { ...w, itemIds: w.itemIds.filter((x) => x !== id) } : w)), items: items.map((i) => (i.id === id ? moved : i)) };
  const at = to.date && start ? `${to.date}T${start}` : null;
  const into = at ? r.windows.find((w) => !w.closed && !w.rest && !w.level && w.category !== "sleep" && w.date === to.date && w.start <= at && at < w.end) : undefined;
  if (into) r = assignToWindow(r.windows, r.items, id, into.id);
  return { ...r, ...(into ? { window: into } : {}) };
}

/** The next weekday `dow` (0 Sunday … 6 Saturday) after `today`; the same weekday means a week later. */
export function nextWeekday(today: string, dow: number): string {
  const d = new Date(`${today}T12:00`).getDay();
  return addDays(today, ((dow - d + 7) % 7) || 7);
}

/** The day a repeating plan comes back after `date`. Monthly keeps the day of the month (the 31st becomes the last day). */
export function nextOccurrence(date: string, repeat: Repeat): string {
  if (repeat === "daily") return addDays(date, 1);
  if (repeat === "weekly") return addDays(date, 7);
  if (repeat === "weekdays") {
    let d = addDays(date, 1);
    while ([0, 6].includes(new Date(`${d}T12:00`).getDay())) d = addDays(d, 1);
    return d;
  }
  const [y, m, day] = parts(date);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(day, daysInMonth(ny, nm)))}`;
}

/**
 * Repeating plans: each done plan that repeats and has a day gets its next one (same text, times, length,
 * priority, category, notes, alerts and repeat) once. Its reminder moves with it when it was on the plan's day.
 */
export function spawnRepeats(items: readonly PlanItem[], newId: () => string, createdAt: string): { items: PlanItem[]; added: number } {
  const out: PlanItem[] = [];
  let added = 0;
  for (const i of items) {
    if (!i.repeat || !i.due || i.repeatNext || i.dropped || statusOf(i) !== "done") { out.push(i); continue; }
    const id = newId(), due = nextOccurrence(i.due, i.repeat);
    const remindAt = i.remindAt && i.remindAt.slice(0, 10) === i.due ? `${due}${i.remindAt.slice(10)}` : undefined;
    out.push({ ...i, repeatNext: id });
    out.push({
      id, kind: i.kind, text: i.text, due, repeat: i.repeat, status: "committed", createdAt,
      ...(i.ref ? { ref: i.ref } : {}), ...(i.priority ? { priority: i.priority } : {}), ...(i.start ? { start: i.start } : {}), ...(i.time ? { time: i.time } : {}),
      ...(i.durationMin ? { durationMin: i.durationMin } : {}), ...(i.category ? { category: i.category } : {}), ...(i.notes ? { notes: i.notes } : {}),
      ...(i.alerts ? { alerts: i.alerts } : {}), ...(remindAt ? { remindAt } : {}),
      ...(i.habit ? { habit: (({ ringAt: _r, ...h }) => h)(i.habit) } : {}),
    });
    added++;
  }
  return { items: added ? out : [...items], added };
}

/** Snooze a reminder until `until` ("YYYY-MM-DDTHH:MM"). */
export function snooze(items: readonly PlanItem[], id: string, until: string): PlanItem[] {
  return items.map((i) => (i.id === id ? { ...i, remindAt: until.slice(0, 16) } : i));
}

/** "Follow up Mon 10:00"-style line for a waiting plan, or null. */
export function followUpLine(i: Pick<PlanItem, "status" | "done" | "remindAt" | "due" | "start" | "followUp">): string | null {
  if (statusOf(i) !== "waiting") return null;
  const at = i.remindAt ?? (i.due ? `${i.due}T${i.start ?? ""}` : "");
  const when = at ? `${new Date(`${at.slice(0, 10)}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}${at.length > 11 ? ` ${at.slice(11, 16)}` : ""}` : "";
  return [i.followUp ? `Waiting on ${i.followUp}` : "Waiting", when && `follow up ${when}`].filter(Boolean).join(" · ");
}

// ---------------------------------------------------------------- quick update (slice 58)
const stampAdd = (stamp: string, min: number) => {
  const d = new Date(`${stamp.slice(0, 16)}:00Z`); d.setUTCMinutes(d.getUTCMinutes() + min);
  return d.toISOString().slice(0, 16);
};
/**
 * In progress, finished by a time: `eta` is minutes from now or a clock time "HH:MM" later today.
 * The plan's finish becomes that time (on that day); a planned start at or after it is cleared.
 * Returns null for a clock time that is not after now.
 */
export function inProgressBy(items: readonly PlanItem[], id: string, eta: number | string, now: string): { items: PlanItem[]; by: string } | null {
  const n = now.slice(0, 16), it = items.find((i) => i.id === id);
  if (!it) return null;
  const by = typeof eta === "number" ? stampAdd(n, Math.max(1, Math.round(eta))) : `${n.slice(0, 10)}T${eta}`;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(by) || by <= n) return null;
  const time = by.slice(11, 16), due = by.slice(0, 10);
  const { start, ...rest } = withStatus(it, "in_progress");
  const next: PlanItem = { ...rest, due, time, ...(start && due === n.slice(0, 10) && toMin(start) < toMin(time) ? { start } : {}) };
  return { items: items.map((i) => (i.id === id ? next : i)), by };
}

export interface PostponeChoice { id: "hour" | "next" | "tonight" | "tomorrow"; label: string; to: MoveTarget }
/**
 * Where "Postpone" can send a plan from now: an hour from now (to the next 5 minutes), the next window
 * that has not started, tonight at 20:00 (before 19:30), and tomorrow at 09:00.
 */
export function postponeChoices(windows: readonly TimeWindow[], now: string): PostponeChoice[] {
  const n = now.slice(0, 16), today = n.slice(0, 10);
  const out: PostponeChoice[] = [];
  const h = stampAdd(n, 60), m = toMin(h.slice(11, 16)), up = Math.ceil(m / 5) * 5;
  const hour = up >= 24 * 60 ? stampAdd(`${h.slice(0, 10)}T23:55`, 5) : `${h.slice(0, 10)}T${fromMin(up)}`;
  out.push({ id: "hour", label: `In 1 hour · ${hour.slice(11, 16)}`, to: { date: hour.slice(0, 10), start: hour.slice(11, 16) } });
  const next = windows.filter((w) => !w.closed && !w.rest && !w.level && !w.reward && w.category !== "sleep" && w.start > n).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (next) out.push({ id: "next", label: `Next window · ${next.title.length > 24 ? `${next.title.slice(0, 23)}…` : next.title} ${next.start.slice(11, 16)}`, to: { date: next.date, start: next.start.slice(11, 16) } });
  if (n.slice(11, 16) < "19:30") out.push({ id: "tonight", label: "Tonight · 20:00", to: { date: today, start: "20:00" } });
  out.push({ id: "tomorrow", label: "Tomorrow · 09:00", to: { date: addDays(today, 1), start: "09:00" } });
  return out;
}
