/**
 * Slice 122 (PBI 36, owner-approved design 2026-12-27; Done when answered 2026-12-28): one goal's page.
 *
 * "Done when" sets the target: Hours (that much work, by a date if given), or Days, Weeks, Months, Years or By a date
 * (keep at it that long, so many minutes a day). The page reads progress from real worked minutes only (the sessions
 * of done plans linked to it, past the 1% too), the pace of the last 7 days and when that pace would finish.
 */
import { addDays, daysInMonth, diffDays } from "./plaindate.ts";
import type { Goal } from "./goals.ts";
import { dailyGoal, type DoneWhen, type GoalEffort } from "./onepercent.ts";
import type { GoalCard } from "./goallist.ts";

function addMonths(iso: string, n: number): string {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10);
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12 + 1;
  return `${yy}-${String(mm).padStart(2, "0")}-${String(Math.min(d, daysInMonth(yy, mm))).padStart(2, "0")}`;
}
/** The last day of a span that starts on `start`: 365 days from 1 Jan ends 31 Dec. */
export function spanEnd(start: string, unit: Exclude<DoneWhen["unit"], "hours" | "date">, amount: number): string {
  const n = Math.max(1, Math.round(amount));
  if (unit === "days" || unit === "weeks") return addDays(start, (unit === "days" ? n : 7 * n) - 1);
  const after = addMonths(start, unit === "months" ? n : 12 * n);
  // 31 Jan + 1 month: Feb has no 31st, so the span runs to the end of February.
  return after.slice(8) === start.slice(8) ? addDays(after, -1) : after;
}

export type DoneWhenResult = { ok: true; effort: GoalEffort } | { ok: false; error: string };
/** Set "Done when"; the target in minutes and the deadline follow from it, so the 1% rule and the list read them as before. */
export function applyDoneWhen(e: GoalEffort, dw: DoneWhen & { by?: string }, today: string): DoneWhenResult {
  const { unit } = dw;
  if (unit === "hours") {
    if (!(dw.amount && dw.amount > 0 && dw.amount <= 10000)) return { ok: false, error: "Hours must be a number above 0." };
    if (dw.by && dw.by < today) return { ok: false, error: "The date must be today or later." };
    const { deadline: _d, ...rest } = e;
    return { ok: true, effort: { ...rest, doneWhen: { unit, amount: dw.amount }, totalMin: Math.round(dw.amount * 60), source: "owner", ...(dw.by ? { deadline: dw.by } : {}) } };
  }
  if (!(dw.dailyMin && dw.dailyMin > 0 && dw.dailyMin <= 1440)) return { ok: false, error: "Minutes a day must be between 1 and 1440." };
  let end: string;
  if (unit === "date") {
    if (!dw.by || dw.by < today) return { ok: false, error: "Pick a date from today on." };
    end = dw.by;
  } else {
    if (!(dw.amount && dw.amount >= 1 && dw.amount <= 3650)) return { ok: false, error: `The number of ${unit} must be 1 or more.` };
    end = spanEnd(e.start, unit, dw.amount);
  }
  const days = diffDays(end, e.start) + 1;
  return { ok: true, effort: { ...e, doneWhen: { unit, ...(unit === "date" ? {} : { amount: Math.round(dw.amount!) }), dailyMin: Math.round(dw.dailyMin) }, totalMin: days * Math.round(dw.dailyMin), deadline: end, source: "owner" } };
}

/** "120 h by Sun 27 Jun 2027"-style words for the target's kind: "365 days of 15 min", "Every day to …". */
export function doneWhenWords(e: GoalEffort | undefined, date: (d: string) => string): string | null {
  const dw = e?.doneWhen;
  if (!dw || dw.unit === "hours" || !dailyGoal(e)) return null;
  if (dw.unit === "date") return `${dw.dailyMin} min a day to ${date(e!.deadline!)}`;
  const n = dw.amount!, name = n === 1 ? dw.unit.slice(0, -1) : dw.unit;
  return `${n} ${name} of ${dw.dailyMin} min a day`;
}

export interface GoalPace {
  /** Average worked minutes a day over the last 7 days. */
  avg7: number;
  /** What is left and the minutes a day that keep the deadline. */
  leftMin: number | null; keepMin: number | null;
  /** When the last 7 days' pace would finish, and how many days before (+) or after (−) the deadline. */
  finish: string | null; early: number | null;
  /** For a goal kept at day by day: days met and days in the span. */
  daysMet: number | null; spanDays: number | null;
}
export function goalPace(c: GoalCard, today: string): GoalPace {
  const r = c.report, e = c.goal.effort!;
  const last7 = c.days14.slice(-7).reduce((a, b) => a + b, 0);
  const avg7 = last7 / 7;
  const leftMin = r.total ? Math.max(0, r.total - r.doneMin) : null;
  const finish = leftMin === null ? null : leftMin === 0 ? today : avg7 > 0 ? addDays(today, Math.ceil(leftMin / avg7)) : null;
  const early = finish && e.deadline ? diffDays(e.deadline, finish) : null;
  let daysMet: number | null = null, spanDays: number | null = null;
  if (dailyGoal(e) && e.deadline) {
    spanDays = diffDays(e.deadline, e.start) + 1;
    const per = new Map<string, number>();
    for (const s of c.sessions) per.set(s.day, (per.get(s.day) ?? 0) + s.min);
    daysMet = [...per.entries()].filter(([d, m]) => d >= e.start && d <= e.deadline! && m >= e.doneWhen!.dailyMin! - 1e-9).length;
  }
  return { avg7, leftMin, keepMin: r.paceMin, finish, early, daysMet, spanDays };
}

export interface BurnUp { from: string; to: string; total: number | null; worked: Array<{ day: string; min: number }>; needed: Array<{ day: string; min: number }> }
/** Worked minutes added up day by day from the start to today, and the straight line needed to the deadline. */
export function burnUp(c: GoalCard, today: string): BurnUp {
  const e = c.goal.effort!, total = c.report.total;
  const first = c.sessions.reduce((m, s) => (s.day < m ? s.day : m), e.start);
  const from = first < e.start ? first : e.start;
  const to = e.deadline && e.deadline > today ? e.deadline : today;
  const per = new Map<string, number>();
  for (const s of c.sessions) per.set(s.day, (per.get(s.day) ?? 0) + s.min);
  const worked: BurnUp["worked"] = [];
  let sum = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) { sum += per.get(d) ?? 0; worked.push({ day: d, min: sum }); }
  const needed = total && e.deadline ? [{ day: e.start, min: 0 }, { day: e.deadline, min: total }] : [];
  return { from, to, total, worked, needed };
}

/** Goals in the same list keep their own action items (slice 122); this adds, ticks or removes one. */
export function goalActions(g: Goal, change: { add?: string; toggle?: string; remove?: string }, id: string, at: string): Goal {
  const e = g.effort!, list = e.actions ?? [];
  const next = change.add !== undefined ? (change.add.trim() ? [...list, { id, text: change.add.trim().slice(0, 300), at }] : list)
    : change.toggle ? list.map((a) => (a.id === change.toggle ? { ...a, done: !a.done } : a))
    : change.remove ? list.filter((a) => a.id !== change.remove) : list;
  return { ...g, effort: { ...e, actions: next }, updatedAt: at };
}
