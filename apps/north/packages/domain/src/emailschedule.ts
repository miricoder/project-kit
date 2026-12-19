/**
 * Slice 86: after a window changes, ask once whether to email it, now or later; and repeating email
 * routines. Times are local "YYYY-MM-DDTHH:MM" stamps. NORTH's server sends each scheduled email at its
 * time, from a copy this device prepared (and refreshes whenever the plans change), so the restore file
 * stays locked with the owner's password and the server never unlocks it (ADR-0019 amendment 47).
 */
import type { PlanItem } from "./plan.ts";
import { statusOf } from "./plan.ts";
import type { TimeWindow } from "./windows.ts";
import { windowPlans } from "./focus.ts";
import { addDays } from "./plaindate.ts";
import { dayLabel, type EmailPick } from "./emailwindows.ts";

/** What a scheduled email holds: one window, that window's day, or the next 7 days from that day. */
export type EmailWhat = "window" | "day" | "week";
export const EMAIL_WHATS: Array<{ id: EmailWhat; label: string }> = [
  { id: "window", label: "This window" }, { id: "day", label: "That day" }, { id: "week", label: "Next 7 days" },
];
/** A one-off email at a set time (Later…). `day` is the day the email covers (or starts from). */
export interface EmailJob { id: string; at: string; what: EmailWhat; windowId?: string; day: string; createdAt: string }
/** A repeating email: every day, or one weekday (0 = Sunday), at a time. "day" sends that day's windows. */
export interface EmailRoutine { id: string; every: "day" | number; time: string; what: "day" | "week"; createdAt: string; skip?: string[] }
/** Kept on this device only (inside the locked vault, never in device sync). */
export interface EmailPlan { ask?: boolean; jobs?: EmailJob[]; routines?: EmailRoutine[]; seen?: string[]; uploaded?: boolean }
/** One email that is coming up, or is due. `key` is stable: "job:<id>" or "r:<id>:<date>". */
export interface EmailSlot { key: string; at: string; what: EmailWhat; windowId?: string; day: string; source: "job" | "routine"; id: string }

/** QStash delays a message at most 7 days, so NORTH prepares emails 6 days ahead. */
export const EMAIL_AHEAD_DAYS = 6;
/** The ask waits for 2 minutes without more changes, or for the owner to leave the window. */
export const ASK_QUIET_MS = 120_000;
const DUE_GRACE_MIN = 10, LOOKBACK_DAYS = 3, MAX_SEEN = 60;

const pad = (n: number) => String(n).padStart(2, "0");
const toMs = (s: string) => Date.parse(`${s}:00Z`);
const fromMs = (ms: number) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
/** Local stamp plus minutes (calendar arithmetic only; the device turns stamps into real times). */
export const addMinutes = (stamp: string, min: number) => fromMs(toMs(stamp) + min * 60_000);
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The Later… choices: In 1 hour, Tonight 21:00 (until 20:45) and Tomorrow 07:00. */
export function laterChoices(now: string): Array<{ id: "hour" | "tonight" | "tomorrow"; label: string; at: string }> {
  const t = toMs(now) + 60 * 60_000, hour = fromMs(Math.ceil(t / 300_000) * 300_000);
  const today = now.slice(0, 10), tonight = `${today}T21:00`;
  return [
    { id: "hour", label: "In 1 hour", at: hour },
    ...(now < `${today}T20:45` ? [{ id: "tonight" as const, label: "Tonight", at: tonight }] : []),
    { id: "tomorrow", label: "Tomorrow", at: `${addDays(today, 1)}T07:00` },
  ];
}

/** The latest time a Later email can be set for (6 days ahead). */
export const latestLater = (now: string) => addMinutes(now, EMAIL_AHEAD_DAYS * 24 * 60);

/** "21:00" today, "Tomorrow 07:00", "Sun 20 Dec 07:00". */
export function whenLabel(at: string, now: string): string {
  const d = at.slice(0, 10), t = at.slice(11, 16), today = now.slice(0, 10);
  if (d === today) return `Today ${t}`;
  if (d === addDays(today, 1)) return `Tomorrow ${t}`;
  return `${dayLabel(d)} ${t}`;
}
export function routineLabel(r: Pick<EmailRoutine, "every" | "time">): string {
  return `${r.every === "day" ? "Every day" : WEEKDAYS[r.every] ?? "Weekly"} ${r.time}`;
}
export const routineWhatLabel = (what: EmailRoutine["what"]) => (what === "day" ? "That day's windows" : "Next 7 days");
export function slotWhatLabel(s: Pick<EmailSlot, "what" | "day">, windows: readonly TimeWindow[] = [], windowId?: string): string {
  if (s.what === "window") return windows.find((w) => w.id === windowId)?.title || "One window";
  return s.what === "day" ? `${dayLabel(s.day)}'s windows` : `7 days from ${dayLabel(s.day)}`;
}

const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
/** A routine's times from `from` (inclusive) to `to` (exclusive), skipping skipped days and days before it was made. */
function routineSlots(r: EmailRoutine, from: string, to: string): EmailSlot[] {
  if (!validTime(r.time)) return [];
  const out: EmailSlot[] = [];
  for (let d = from.slice(0, 10); d <= to.slice(0, 10); d = addDays(d, 1)) {
    if (r.every !== "day" && weekday(d) !== r.every) continue;
    const at = `${d}T${r.time}`;
    if (at < from || at >= to || at < r.createdAt || r.skip?.includes(d)) continue;
    out.push({ key: `r:${r.id}:${d}`, at, what: r.what, day: d, source: "routine", id: r.id });
  }
  return out;
}
const jobSlot = (j: EmailJob): EmailSlot => ({ key: `job:${j.id}`, at: j.at, what: j.what, windowId: j.windowId, day: j.day, source: "job", id: j.id });

/** Every email coming up in the next 6 days, soonest first. */
export function upcomingEmails(plan: EmailPlan | undefined, now: string): EmailSlot[] {
  const to = addMinutes(now, EMAIL_AHEAD_DAYS * 24 * 60);
  const jobs = (plan?.jobs ?? []).filter((j) => j.at > now && j.at <= to).map(jobSlot);
  const routines = (plan?.routines ?? []).flatMap((r) => routineSlots(r, now, to));
  return [...jobs, ...routines].sort((a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key));
}

/**
 * Emails whose time passed (10 minutes ago or more, up to 3 days back) that the server did not send:
 * NORTH was not open to prepare them, or sending failed. The owner sees "1 scheduled email is waiting".
 */
export function waitingEmails(plan: EmailPlan | undefined, now: string, sent: ReadonlySet<string>): EmailSlot[] {
  const until = addMinutes(now, -DUE_GRACE_MIN), from = addMinutes(now, -LOOKBACK_DAYS * 24 * 60);
  const seen = new Set(plan?.seen ?? []);
  const jobs = (plan?.jobs ?? []).filter((j) => j.at <= until && j.at >= from).map(jobSlot);
  const routines = (plan?.routines ?? []).flatMap((r) => routineSlots(r, from, addMinutes(until, 1)));
  return [...jobs, ...routines].filter((s) => !sent.has(s.key) && !seen.has(s.key)).sort((a, b) => a.at.localeCompare(b.at));
}

/** Tidies the plan: sent or old one-off emails go, old skips and seen marks are trimmed. */
export function tidyEmailPlan(plan: EmailPlan, now: string, sent: ReadonlySet<string>): EmailPlan {
  const old = addMinutes(now, -LOOKBACK_DAYS * 24 * 60), today = now.slice(0, 10);
  const jobs = (plan.jobs ?? []).filter((j) => !sent.has(`job:${j.id}`) && j.at >= old);
  const routines = (plan.routines ?? []).map((r) => (r.skip?.some((d) => d < today) ? { ...r, skip: r.skip.filter((d) => d >= today) } : r));
  const seen = (plan.seen ?? []).slice(-MAX_SEEN);
  return { ...plan, jobs, routines, seen };
}

/** What to put in the email for a slot (the same picker the Email windows sheet uses). */
export function slotPick(s: Pick<EmailSlot, "what" | "day" | "windowId">): EmailPick {
  if (s.what === "window") return { range: "window", windowId: s.windowId, today: s.day };
  return { range: s.what === "day" ? "today" : "week", today: s.day };
}

/** Cancels one coming email: a one-off goes, a routine skips that day. */
export function cancelSlot(plan: EmailPlan, s: Pick<EmailSlot, "source" | "id" | "day">): EmailPlan {
  if (s.source === "job") return { ...plan, jobs: (plan.jobs ?? []).filter((j) => j.id !== s.id) };
  return { ...plan, routines: (plan.routines ?? []).map((r) => (r.id === s.id ? { ...r, skip: [...new Set([...(r.skip ?? []), s.day])] } : r)) };
}

// ------------------------------------------------------------------ ask once after a window changes

/** What counts as a change: the window's time or name, and which plans it has and their status. */
export function windowMark(w: TimeWindow, items: readonly PlanItem[]): string {
  const plans = windowPlans(w, items).filter((i) => !i.dropped).map((i) => `${i.id}:${statusOf(i)}`).sort();
  return `${w.start}|${w.end}|${w.title}|${plans.join(",")}`;
}
export function windowMarks(windows: readonly TimeWindow[], items: readonly PlanItem[]): Record<string, string> {
  return Object.fromEntries(windows.map((w) => [w.id, windowMark(w, items)]));
}

export interface AskState { base: Record<string, string>; sessions: Record<string, { last: number; asked: boolean }> }
export const askStart = (marks: Record<string, string>): AskState => ({ base: marks, sessions: {} });

/**
 * Notes the windows that changed. A change that touches more than 2 windows at once (device sync, a
 * restore) is not the owner editing a window, so it only moves the baseline.
 */
export function askNote(s: AskState, marks: Record<string, string>, now: number): AskState {
  const changed = Object.keys(marks).filter((id) => s.base[id] !== marks[id]);
  const sessions = { ...s.sessions };
  for (const id of Object.keys(sessions)) if (!(id in marks)) delete sessions[id];
  if (changed.length > 2) return { base: marks, sessions };
  for (const id of changed) sessions[id] = { last: now, asked: sessions[id]?.asked ?? false };
  return { base: marks, sessions };
}

/**
 * Which window to ask about now, if any: one just left, or one with 2 minutes of quiet. Each burst of
 * changes asks once; a burst ends after 2 quiet minutes, so later changes can ask again.
 */
export function askDue(s: AskState, now: number, left: string | null = null): { state: AskState; ask: string | null } {
  const sessions = { ...s.sessions };
  let ask: string | null = null, best = -1;
  for (const [id, x] of Object.entries(sessions)) {
    const quiet = now - x.last >= ASK_QUIET_MS;
    if (x.asked) { if (quiet) delete sessions[id]; continue; }
    if ((id === left || quiet) && x.last > best) { ask = id; best = x.last; }
  }
  if (ask) sessions[ask] = { ...sessions[ask]!, asked: true };
  return { state: { ...s, sessions }, ask };
}
