/**
 * Planning mode (Plan Notebook, ADR-0014): notebook pages that are also boards.
 *
 * One item can show on two views: a dated item appears in its day on every Week page that
 * covers that date, and the same item can be placed on any Board page. Items, pages, ink and
 * connectors are plain data stored as encrypted vault records like the rest of the workspace.
 * Everything here is pure so it can be tested without a browser.
 */
import { getStroke } from "perfect-freehand";
import type { PlanCost } from "./plancosts.ts";
import { addDays, epochDay } from "./plaindate.ts";

/** Page size in page units: phone proportions, so a page is readable on an iPhone without zooming. */
export const PAGE_W = 420;
export const PAGE_H = 1000;

export type PlanTemplate = "week" | "board" | "matrix" | "blank";
import { actionsText, type ActionItem } from "./actions.ts";
export type PlanItemKind = "note" | "task" | "north";
export type NorthRef = { type: "trip" | "rule" | "account" | "schengen"; id: string };

export interface PlanItem {
  id: string;
  kind: PlanItemKind;
  text: string;
  color?: string;
  /** Plain date the item belongs to; puts it in that day on Week pages. */
  due?: string;
  /** Local date-time "YYYY-MM-DDTHH:MM" for a reminder. */
  remindAt?: string;
  done?: boolean;
  ref?: NorthRef;
  /** Planner details (owner feedback 2026-12-06): typed plans with their own priority and deadline. */
  priority?: Priority;
  /** Your order inside a window (slice 47): set by dragging; lower first. */
  rank?: number;
  /** Deadline time on the item's day, "HH:MM"; in a window it is the planned finish. */
  time?: string;
  /** Planned start on the item's day, "HH:MM" (Windows v2, slice 39). */
  start?: string;
  /** Planned duration in minutes. */
  durationMin?: number;
  category?: string;
  notes?: string;
  /** Slice 77: action items for this plan (points to bring up, ideas, next steps). */
  actions?: ActionItem[];
  /** Slice 81: what this plan cost (spent) or will cost (planned). Counted in its window, Timeline and Compass. */
  costs?: PlanCost[];
  /** Slice 138: its action items are things to buy, each with its price. */
  storeRun?: boolean;
  /** Slice 150: time as currency: its kind of time, your multiplier (0.5–1.5×) and what it is worth to you (minor units). */
  timeKind?: import("./timecurrency.ts").TimeKind;
  mult?: number;
  worthMinor?: number;
  /** Slice 143: receipts scanned into this store run, kept as history. */
  receipts?: import("./receipt.ts").Receipt[];
  /** Progress (owner feedback 2026-12-06, slice 20). Optional: plans saved before it read as Committed or Done. */
  status?: PlanStatus;
  /** The owner chose to leave this unfinished plan on its past day; it is not offered for carry-over again. */
  stayed?: boolean;
  /** Alerts, in minutes before the deadline (slice 30). Unset: at the time. */
  alerts?: number[];
  /** Windows mode (slice 32): the window it is in, how often it was carried, dropped, and its record. */
  windowId?: string;
  carried?: number;
  dropped?: boolean;
  log?: Array<{ at: string; windowId: string; outcome: "done" | "carried" | "dropped" | "moved"; to?: "next" | "later" | "tomorrow" | "drop" | string }>;
  /** Slice 42: who or what the plan is waiting on (status "waiting"), shown beside its follow-up time. */
  followUp?: string;
  /** Slice 42: repeats; when it is done the next one is added by itself. */
  repeat?: Repeat;
  /** Slice 42: the id of the next repeat once it was added, so it is added only once. */
  repeatNext?: string;
  /** Slice 44: when it was marked done (local stamp), for the burndown line. */
  doneAt?: string;
  /** Slice 45: clocked in to (and out of) this plan, local stamps "YYYY-MM-DDTHH:MM". Slice 113: `edited` is when a start or end was fixed by hand. */
  clock?: { in: string; out?: string; edited?: string };
  /** Slice 63: earlier work sessions (the latest one is `clock`), oldest first. */
  sessions?: Array<{ in: string; out: string; edited?: string }>;
  /** Slice 63: notes left when a plan was stopped without being complete, oldest first. */
  stops?: StopNote[];
  /** Slice 46: the 2-minute start, show-ups and level (a repeating plan carries it to its next repeat). */
  habit?: import("./habits.ts").Habit;
  /** Slice 91: kept in this city's time (a plan in a window follows the window unless it has its own), and cities the owner said no to. */
  tz?: import("./timezones.ts").ItemZone;
  tzNo?: string[];
  /** Slice 92: the goal or short-term label this plan works towards. */
  goalId?: string;
  createdAt: string;
}

/** Slice 63: why a plan was stopped, what is next and when it should be complete ("YYYY-MM-DDTHH:MM"). */
export interface StopNote { at: string; why?: string; next?: string; by?: string }
export type PlanStatus = "committed" | "in_progress" | "waiting" | "done" | "tbd";
export type Repeat = "daily" | "weekdays" | "weekly" | "monthly";
export const STATUSES: Array<{ id: PlanStatus; label: string; color: string; glyph: string }> = [
  { id: "committed", label: "Committed", color: "#1b3a5c", glyph: "●" },
  { id: "in_progress", label: "In progress", color: "#2f80ed", glyph: "◐" },
  { id: "waiting", label: "Waiting", color: "#9b6bd1", glyph: "⧗" },
  { id: "tbd", label: "TBD", color: "#8a7b62", glyph: "?" },
  { id: "done", label: "Done", color: "#4a9d7c", glyph: "✓" },
];
/** A plan's progress. `done` stays the source of truth for Done so older data and reminders keep working. */
export function statusOf(i: Pick<PlanItem, "done" | "status">): PlanStatus {
  if (i.done) return "done";
  return i.status && i.status !== "done" ? i.status : "committed";
}
/** Set a plan's progress, keeping `done` in step. */
export function withStatus<T extends PlanItem>(i: T, s: PlanStatus, at?: string): T {
  // Slice 44: the time it was done feeds the burndown line; undoing clears it.
  if (s !== "done") { const { doneAt: _d, ...rest } = i; return { ...rest, status: s, done: false } as T; }
  // Done ends any clock session still open at that minute (slice 49 fix): a done plan is never "running".
  const n = at?.slice(0, 16);
  let out: T = { ...i, status: s, done: true, ...(n ? { doneAt: n } : {}) };
  if (out.clock && !out.clock.out) {
    const end = n ?? out.doneAt;
    if (end) out = { ...out, clock: { in: out.clock.in, out: end < out.clock.in ? out.clock.in : end } };
  }
  if (out.habit?.ringAt) { const { ringAt: _r, ...h } = out.habit; out = { ...out, habit: h }; }
  return out;
}

/**
 * Move plans to another day. A reminder on the old day moves with the plan and keeps its time;
 * a reminder on any other day is left as it is.
 */
export function movePlans(items: readonly PlanItem[], ids: readonly string[], to: string): PlanItem[] {
  const set = new Set(ids);
  return items.map((i) => {
    if (!set.has(i.id)) return i;
    const remindAt = i.remindAt && i.due && i.remindAt.slice(0, 10) === i.due ? `${to}${i.remindAt.slice(10)}` : i.remindAt;
    const { stayed: _s, ...rest } = i;
    // A plan moved to another day leaves its window there (Notebook, Timeline and Windows agree).
    return { ...rest, due: to, remindAt, ...(i.due !== to ? { windowId: undefined } : {}) };
  });
}

/** Unfinished plans from days before today that the owner has not decided about yet, oldest first. */
export function carryOver(items: readonly PlanItem[], today: string): PlanItem[] {
  return sortPlans(items.filter((i) => i.due && i.due < today && statusOf(i) !== "done" && !i.stayed && !i.dropped))
    .sort((a, b) => a.due!.localeCompare(b.due!));
}

export type PlanFocus = { kind: "all" } | { kind: "week" } | { kind: "day"; date: string };
/** The dates a focus covers, or null for everything. "week" is the week that contains today. */
export function focusRange(f: PlanFocus, today: string): { from: string; to: string } | null {
  if (f.kind === "all") return null;
  if (f.kind === "day") return { from: f.date, to: f.date };
  const from = mondayOf(today);
  return { from, to: addDays(from, 6) };
}
export function inFocus(i: Pick<PlanItem, "due">, r: { from: string; to: string } | null): boolean {
  return !r || (!!i.due && i.due >= r.from && i.due <= r.to);
}

export type Priority = "high" | "medium" | "low";
export const PRIORITIES: Array<{ id: Priority; label: string; color: string }> = [
  { id: "high", label: "High", color: "#d9534f" },
  { id: "medium", label: "Medium", color: "#e0a325" },
  { id: "low", label: "Low", color: "#4a9d7c" },
];
const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
/** Completion weight (slice 47): a high plan counts 3, medium (or none) 2, low 1. */
export const PRIORITY_WEIGHT: Record<Priority, number> = { high: 3, medium: 2, low: 1 };
export const priorityWeight = (p?: Priority): number => PRIORITY_WEIGHT[p ?? "medium"];

/** Planner order: open before done, then priority (high first), then deadline time, then creation. */
export function sortPlans<T extends Pick<PlanItem, "done" | "status" | "priority" | "time" | "createdAt">>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => Number(statusOf(a) === "done") - Number(statusOf(b) === "done")
    || RANK[a.priority ?? "medium"] - RANK[b.priority ?? "medium"]
    || (a.time ?? "99:99").localeCompare(b.time ?? "99:99")
    || a.createdAt.localeCompare(b.createdAt));
}

/** Order inside a window (slice 47): open first, then your dragged order, then priority, then start time, then creation. */
export function windowOrder<T extends Pick<PlanItem, "done" | "status" | "priority" | "start" | "createdAt" | "rank">>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => Number(statusOf(a) === "done") - Number(statusOf(b) === "done")
    || (a.rank ?? 1e9) - (b.rank ?? 1e9)
    || RANK[a.priority ?? "medium"] - RANK[b.priority ?? "medium"]
    || (a.start ?? "99:99").localeCompare(b.start ?? "99:99")
    || a.createdAt.localeCompare(b.createdAt));
}
/** Put `id` before `beforeId` (or last when null) in the order `ids`; every plan in `ids` gets its rank. */
export function reorderPlans(items: readonly PlanItem[], ids: readonly string[], id: string, beforeId: string | null): PlanItem[] {
  const rest = ids.filter((x) => x !== id);
  const at = beforeId === null ? rest.length : Math.max(0, rest.indexOf(beforeId));
  const order = [...rest.slice(0, at), id, ...rest.slice(at)];
  return items.map((i) => (order.includes(i.id) ? { ...i, rank: order.indexOf(i.id) } : i));
}
/** Tap the dot: high → medium → low → high. */
export function cyclePriority(items: readonly PlanItem[], id: string): PlanItem[] {
  const next: Record<Priority, Priority> = { high: "medium", medium: "low", low: "high" };
  return items.map((i) => (i.id === id ? { ...i, priority: next[i.priority ?? "medium"] } : i));
}

/** One line about a day: how many plans, how many open and high priority, and planned time. */
export function daySummary(list: readonly PlanItem[]): { total: number; open: number; high: number; minutes: number; text: string } {
  const open = list.filter((i) => statusOf(i) !== "done");
  const high = open.filter((i) => i.priority === "high").length;
  const going = open.filter((i) => statusOf(i) === "in_progress").length;
  const minutes = open.reduce((s, i) => s + (i.durationMin ?? 0), 0);
  const parts = [`${list.length} plan${list.length === 1 ? "" : "s"}`];
  if (list.length && open.length < list.length) parts.push(`${list.length - open.length} done`);
  if (going) parts.push(`${going} in progress`);
  if (high) parts.push(`${high} high`);
  if (minutes) parts.push(formatMinutes(minutes));
  return { total: list.length, open: open.length, high, minutes, text: list.length ? parts.join(" · ") : "No plans" };
}

export function formatMinutes(m: number): string {
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
}

export interface Stroke {
  id: string;
  tool: "pen" | "highlighter" | "shape";
  color: string;
  size: number;
  /** Flattened [x, y, pressure, x, y, pressure, ...], rounded to 0.1 to keep records small. */
  points: number[];
}

export interface PlanLink { id: string; from: string; to: string; label?: string }

export interface PlanPage {
  id: string;
  name: string;
  template: PlanTemplate;
  /** Monday of the week shown, for Week pages. */
  weekStart?: string;
  order: number;
  placements: Record<string, { x: number; y: number }>;
  strokes: Stroke[];
  links: PlanLink[];
  createdAt: string;
}

export interface Rect { x: number; y: number; w: number; h: number }

// ---------------------------------------------------------------- pages and weeks

/** Monday of the week containing `iso`. */
export function mondayOf(iso: string): string {
  const dow = (((epochDay(iso) + 3) % 7) + 7) % 7; // 1970-01-01 was a Thursday → Monday = 0
  return addDays(iso, -dow);
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Day frames of a Week page: Monday..Sunday then a Notes frame, two columns by four rows. */
export function weekFrames(weekStart: string): Array<Rect & { label: string; date?: string }> {
  const m = 12, gap = 10, cols = 2, rows = 4;
  const w = (PAGE_W - 2 * m - gap) / cols, h = (PAGE_H - 2 * m - gap * (rows - 1)) / rows;
  return Array.from({ length: 8 }, (_, i) => {
    const x = m + (i % cols) * (w + gap), y = m + Math.floor(i / cols) * (h + gap);
    return i < 7 ? { x, y, w, h, label: WEEKDAYS[i]!, date: addDays(weekStart, i) } : { x, y, w, h, label: "Notes" };
  });
}

/** Quadrants of a Matrix page (urgent/important). */
export function matrixFrames(): Array<Rect & { label: string }> {
  const m = 12, gap = 10, w = (PAGE_W - 2 * m - gap) / 2, h = (PAGE_H - 2 * m - gap) / 2;
  return [
    { x: m, y: m, w, h, label: "Urgent · important" },
    { x: m + w + gap, y: m, w, h, label: "Important · not urgent" },
    { x: m, y: m + h + gap, w, h, label: "Urgent · not important" },
    { x: m + w + gap, y: m + h + gap, w, h, label: "Later" },
  ];
}

export function newPage(template: PlanTemplate, id: string, now: string, today: string, order: number, name?: string): PlanPage {
  const names: Record<PlanTemplate, string> = { week: "Week", board: "Board", matrix: "Matrix", blank: "Page" };
  return { id, name: name ?? names[template], template, weekStart: template === "week" ? mondayOf(today) : undefined,
    order, placements: {}, strokes: [], links: [], createdAt: now };
}

/** The notebook a new owner starts with: a Week page. (The Board page was removed in slice 39.) */
export function starterNotebook(now: string, today: string, ids: [string, ...string[]]): PlanPage[] {
  return [newPage("week", ids[0], now, today, 0)];
}

/** Slice 39 removed Board pages. Their notes stay in planItems (Timeline "No date", Windows tray); only the pages go. */
export function withoutBoards(pages: readonly PlanPage[]): PlanPage[] | null {
  if (!pages.some((p) => p.template === "board")) return null;
  return pages.filter((p) => p.template !== "board").map((p, order) => ({ ...p, order }));
}

/** Items shown in each day of a Week page (dated items, undone first, then by creation). */
export function itemsByDay(items: readonly PlanItem[], weekStart: string): Map<string, PlanItem[]> {
  const out = new Map<string, PlanItem[]>();
  for (let i = 0; i < 7; i++) out.set(addDays(weekStart, i), []);
  for (const it of items) if (it.due && !it.dropped && out.has(it.due)) out.get(it.due)!.push(it);
  for (const [k, list] of out) out.set(k, sortPlans(list));
  return out;
}

/** Where an item lives: the Week pages covering its date and the pages it is placed on. */
export function livesOn(item: PlanItem, pages: readonly PlanPage[]): Array<{ pageId: string; label: string }> {
  const out: Array<{ pageId: string; label: string }> = [];
  for (const p of pages) {
    if (p.template === "week" && item.due && p.weekStart && item.due >= p.weekStart && item.due <= addDays(p.weekStart, 6)) {
      out.push({ pageId: p.id, label: `${p.name} · ${WEEKDAYS[epochDay(item.due) - epochDay(p.weekStart)]}` });
    } else if (p.placements[item.id]) out.push({ pageId: p.id, label: p.name });
  }
  return out;
}

/** Remove an item everywhere: placements and connectors that point at it go too. */
export function removeItem(items: PlanItem[], pages: PlanPage[], id: string): { items: PlanItem[]; pages: PlanPage[] } {
  return {
    items: items.filter((i) => i.id !== id),
    pages: pages.map((p) => {
      if (!p.placements[id] && !p.links.some((l) => l.from === id || l.to === id)) return p;
      const { [id]: _gone, ...placements } = p.placements;
      return { ...p, placements, links: p.links.filter((l) => l.from !== id && l.to !== id) };
    }),
  };
}

// ---------------------------------------------------------------- reminders

/** Reminders that are due (at or before `now`) and not done, oldest first. */
export function dueReminders(items: readonly PlanItem[], now: string): PlanItem[] {
  return items.filter((i) => i.remindAt && !i.done && i.remindAt <= now.slice(0, 16))
    .sort((a, b) => a.remindAt!.localeCompare(b.remindAt!));
}

/** Reminders coming up within `hours` after `now`. */
export function upcomingReminders(items: readonly PlanItem[], now: string, hours = 24): PlanItem[] {
  const end = new Date(Date.parse(now) + hours * 3_600_000);
  const endLocal = localStamp(end);
  return items.filter((i) => i.remindAt && !i.done && i.remindAt > now.slice(0, 16) && i.remindAt <= endLocal)
    .sort((a, b) => a.remindAt!.localeCompare(b.remindAt!));
}

/** "YYYY-MM-DDTHH:MM" in the device's local time. */
export function localStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Text handed to iPhone Reminders (share sheet or Shortcut): the item, and its time if set. */
export function reminderText(item: Pick<PlanItem, "text" | "remindAt" | "due" | "actions">): string {
  const when = item.remindAt ? item.remindAt.replace("T", " ") : item.due;
  const open = (item.actions ?? []).filter((a) => !a.done).map((a) => `☐ ${a.text}`).join("\n");
  return [item.text.trim(), when, open].filter(Boolean).join("\n");
}

/** Opens the owner's one-time "NORTH Reminder" Shortcut, which adds the text to Reminders. */
export const REMINDER_SHORTCUT = "NORTH Reminder";
export function shortcutURL(item: Pick<PlanItem, "text" | "remindAt" | "due">, name = REMINDER_SHORTCUT): string {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(reminderText(item))}`;
}

/**
 * A calendar file (iCalendar) for a plan, with an alert, so it can be added to Calendar with no
 * setup. Times are "floating" (the phone's local time). Null when the plan has no day or reminder.
 * Start: the reminder time, else the day and deadline time, else the whole day with a 09:00 alert.
 */
export function calendarFile(item: Pick<PlanItem, "id" | "text" | "notes" | "actions" | "due" | "time" | "remindAt" | "durationMin">, nowISO: string): string | null {
  const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const ymd = (d: string) => d.replace(/-/g, "");
  const local = (stamp: string) => `${ymd(stamp.slice(0, 10))}T${stamp.slice(11, 13)}${stamp.slice(14, 16)}00`;
  const start = item.remindAt ?? (item.due && item.time ? `${item.due}T${item.time}` : undefined);
  if (!start && !item.due) return null;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NORTH//Plan Notebook//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${item.id}@north.plan`, `DTSTAMP:${nowISO.replace(/[-:]/g, "").slice(0, 15)}Z`];
  if (start) {
    const mins = item.durationMin ?? 30;
    const end = new Date(Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10), +start.slice(11, 13), +start.slice(14, 16) + mins));
    const endStamp = end.toISOString().slice(0, 16);
    lines.push(`DTSTART:${local(start)}`, `DTEND:${local(endStamp)}`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${ymd(item.due!)}`, `DTEND;VALUE=DATE:${ymd(addDays(item.due!, 1))}`);
  }
  lines.push(`SUMMARY:${esc(item.text.trim() || "Plan")}`);
  const desc = [actionsText(item.actions), item.notes ?? ""].filter(Boolean).join("\n\n");
  if (desc) lines.push(`DESCRIPTION:${esc(desc)}`);
  lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(item.text.trim() || "Plan")}`, start ? "TRIGGER:PT0M" : "TRIGGER:PT9H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- ink

const round = (n: number) => Math.round(n * 10) / 10;

export function packPoints(pts: ReadonlyArray<readonly [number, number, number?]>): number[] {
  const out: number[] = [];
  for (const [x, y, p] of pts) out.push(round(x), round(y), round(p ?? 0.5));
  return out;
}
export function unpackPoints(flat: readonly number[]): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i + 2 < flat.length; i += 3) out.push([flat[i]!, flat[i + 1]!, flat[i + 2]!]);
  return out;
}

/** SVG path for a stroke. Pen ink varies in width with pressure/speed; highlighter is flat. */
export function strokePath(s: Pick<Stroke, "tool" | "size" | "points">): string {
  const pts = unpackPoints(s.points);
  if (pts.length === 0) return "";
  if (s.tool === "shape") return polyline(pts);
  const outline = getStroke(pts, {
    size: s.size, thinning: s.tool === "highlighter" ? 0 : 0.6, smoothing: 0.5, streamline: 0.45,
    simulatePressure: !pts.some(([, , p]) => p !== 0.5), last: true,
    start: { taper: s.tool === "pen" ? s.size * 2 : 0, cap: true }, end: { taper: s.tool === "pen" ? s.size * 2 : 0, cap: true },
  });
  return outlineToPath(outline as Array<[number, number]>);
}

function polyline(pts: ReadonlyArray<readonly number[]>): string {
  return pts.map(([x, y], i) => `${i ? "L" : "M"}${round(x!)} ${round(y!)}`).join(" ");
}

function outlineToPath(points: Array<[number, number]>): string {
  if (points.length < 2) return "";
  const avg = (a: number, b: number) => round((a + b) / 2);
  let d = `M${round(points[0]![0])} ${round(points[0]![1])} Q`;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i]!, [x1, y1] = points[(i + 1) % points.length]!;
    d += `${round(x0)} ${round(y0)} ${avg(x0, x1)} ${avg(y0, y1)} `;
  }
  return d + "Z";
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Does the eraser at (x, y) with radius r touch the stroke? */
export function strokeHit(s: Stroke, x: number, y: number, r: number): boolean {
  const pts = unpackPoints(s.points), reach = r + s.size / 2;
  if (pts.length === 1) return Math.hypot(pts[0]![0] - x, pts[0]![1] - y) <= reach;
  for (let i = 1; i < pts.length; i++) {
    if (distToSegment(x, y, pts[i - 1]![0], pts[i - 1]![1], pts[i]![0], pts[i]![1]) <= reach) return true;
  }
  return false;
}

export type Snapped =
  | { kind: "line"; points: Array<[number, number, number]> }
  | { kind: "ellipse"; points: Array<[number, number, number]>; cx: number; cy: number; rx: number; ry: number }
  | { kind: "rect"; points: Array<[number, number, number]>; x: number; y: number; w: number; h: number };

/**
 * Turn a rough hand-drawn line, circle or box into a clean one (the "draw and hold" gesture).
 * Returns null when the stroke is none of these, so the ink is kept as drawn.
 */
export function snapShape(flat: readonly number[]): Snapped | null {
  const pts = unpackPoints(flat);
  if (pts.length < 4) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const w = maxX - minX, h = maxY - minY, diag = Math.hypot(w, h);
  if (diag < 20) return null;
  const [sx, sy] = pts[0]!, [ex, ey] = pts[pts.length - 1]!;
  const chord = Math.hypot(ex - sx, ey - sy);

  // Straight line: every point close to the chord.
  if (chord > diag * 0.8) {
    const dev = Math.max(...pts.map(([x, y]) => distToSegment(x, y, sx, sy, ex, ey)));
    if (dev < Math.max(6, chord * 0.06)) return { kind: "line", points: [[sx, sy, 0.5], [ex, ey, 0.5]] };
    return null;
  }
  if (chord > diag * 0.3 || w < 15 || h < 15) return null; // not closed

  const cx = minX + w / 2, cy = minY + h / 2, rx = w / 2, ry = h / 2;
  const ellErr = pts.reduce((a, [x, y]) => a + Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1), 0) / pts.length;
  const rectErr = pts.reduce((a, [x, y]) => a + Math.min(Math.abs(x - minX), Math.abs(x - maxX), Math.abs(y - minY), Math.abs(y - maxY)), 0) / pts.length / Math.min(w, h);
  if (rectErr < 0.06 && rectErr * 2 < ellErr) {
    const r: Array<[number, number, number]> = [[minX, minY, 0.5], [maxX, minY, 0.5], [maxX, maxY, 0.5], [minX, maxY, 0.5], [minX, minY, 0.5]];
    return { kind: "rect", points: r, x: minX, y: minY, w, h };
  }
  if (ellErr < 0.18) {
    const ring: Array<[number, number, number]> = [];
    for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; ring.push([round(cx + rx * Math.cos(a)), round(cy + ry * Math.sin(a)), 0.5]); }
    return { kind: "ellipse", points: ring, cx, cy, rx, ry };
  }
  return null;
}

// ---------------------------------------------------------------- cards

export const CARD_W = 170;
export const CARD_H = 62;

/** Split text into lines of at most `max` characters, at word boundaries, up to `lines` lines. */
export function wrapText(text: string, max: number, lines: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (next.length <= max) { cur = next; continue; }
    if (cur) out.push(cur);
    cur = word.length > max ? word.slice(0, max - 1) + "…" : word;
    if (out.length === lines) break;
  }
  if (cur && out.length < lines) out.push(cur);
  if (out.length === lines && text.trim().length > out.join(" ").length) { const l = out[lines - 1]!; out[lines - 1] = (l.length < max ? l : l.slice(0, max - 1)) + "…"; }
  return out;
}

/** Point where the line from a's centre to b's centre leaves a's box (connectors start at edges). */
export function edgePoint(a: Rect, b: Rect): [number, number] {
  const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
  const dx = bx - ax, dy = by - ay;
  if (dx === 0 && dy === 0) return [ax, ay];
  const t = Math.min(dx ? (a.w / 2) / Math.abs(dx) : Infinity, dy ? (a.h / 2) / Math.abs(dy) : Infinity);
  return [round(ax + dx * t), round(ay + dy * t)];
}

/** Keep a card on the page. */
export function clampToPage(x: number, y: number, w = CARD_W, h = CARD_H): { x: number; y: number } {
  return { x: Math.round(Math.max(0, Math.min(PAGE_W - w, x))), y: Math.round(Math.max(0, Math.min(PAGE_H - h, y))) };
}
