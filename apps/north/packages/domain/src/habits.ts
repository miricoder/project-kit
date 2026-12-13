/**
 * Slice 46: the 2-minute start (Atomic Habits, ch. 13 and 16). A plan can have a 2-minute start;
 * clocking in opens a short ring (2 min, or the level's minutes for a repeating plan); lasting it
 * out is a show-up. Repeating plans level up (2 → 10 → 25 min → the full plan) after 5 show-ups
 * in 7 days, when the owner chooses; after a missed day NORTH offers only the 2-minute version.
 */
import { addDays } from "./plaindate.ts";
import type { PlanItem } from "./plan.ts";

export interface Habit {
  /** The smallest first step ("Open the draft and write one sentence"); "" when the owner skipped it. */
  starter?: string;
  /** 1–4 for repeating plans (LEVELS). */
  level?: number;
  /** The day the current level started; show-ups count from here. */
  since?: string;
  /** Days ("YYYY-MM-DD") the owner showed up, newest last, at most 60. */
  showUps?: string[];
  /** Don't offer the next level before this day ("Stay at this level for now"). */
  stayUntil?: string;
  /** Full ISO time the ring started (seconds matter), cleared when it ends or is skipped. */
  ringAt?: string;
  /** The ring's length when it started (2 after a missed day, else the level's minutes). */
  ringMin?: number;
}
/** Ring minutes per level; level 4 is the full plan, with no ring. */
export const LEVELS = [2, 10, 25, 0] as const;
export const LEVEL_NAMES = ["2 min", "10 min", "25 min", "full plan"] as const;
export const UNLOCK_SHOWUPS = 5, UNLOCK_DAYS = 7;

export const isHabit = (i: Pick<PlanItem, "repeat">) => !!i.repeat;
export const levelOf = (i: PlanItem) => (isHabit(i) ? Math.min(4, Math.max(1, i.habit?.level ?? 1)) : 1);
/** Minutes of the ring when clocking in: 2 for any plan, the level's minutes for a repeating one (0: no ring). */
export const ringMinutes = (i: PlanItem) => LEVELS[levelOf(i) - 1]!;
export const hasStarter = (i: PlanItem) => !!i.habit?.starter;
/** Asked once: a plan whose starter is unset (not skipped). */
export const needsStarter = (i: PlanItem) => i.habit?.starter === undefined;

const VERBS: Array<[RegExp, (rest: string) => string[]]> = [
  [/^(write|draft)\b/i, (r) => [`Open ${r || "the draft"} and write one sentence`, `Write one sentence`, `List 3 points`]],
  [/^(read|study|review)\b/i, (r) => [`Open ${r || "it"} and read one page`, `Read one paragraph`, `Open my notes`]],
  [/^(run|jog|walk|exercise|work ?out|train|gym)\b/i, () => [`Put on my running shoes`, `Step outside the door`, `One minute of warm-up`]],
  [/^(yoga|stretch|meditate)\b/i, () => [`Roll out the mat`, `Sit down and take 3 breaths`, `One stretch`]],
  [/^(call|phone|ring)\b/i, (r) => [`Open the contact for ${r || "the call"}`, `Write the first thing to say`, `Dial`]],
  [/^(email|reply|message|text)\b/i, (r) => [`Open the thread${r ? ` for ${r}` : ""} and write the first line`, `Write the subject line`, `Open my inbox`]],
  [/^(clean|tidy|fold|wash)\b/i, () => [`Put away one thing`, `Fold one item`, `Clear one surface`]],
  [/^(learn|practice|practise)\b/i, (r) => [`Open ${r || "the lesson"} and do one exercise`, `Do one exercise`, `Open the app`]],
];
/** Three suggested 2-minute starts for a plan, from its first word. */
export function suggestStarters(text: string): string[] {
  const t = text.trim();
  const m = /^(\S+)\s*(.*)$/.exec(t);
  const rest = (m?.[2] ?? "").replace(/^(the|a|an|my)\s+/i, "");
  for (const [re, f] of VERBS) if (re.test(t)) return f(rest ? `the ${rest}` : "").map((s) => s.replace(/\s+/g, " ").trim());
  return [`Open what I need for "${t}"`, `Do the first 2 minutes of ${t.charAt(0).toLowerCase()}${t.slice(1)}`, `Write the first step`];
}
const patch = (items: readonly PlanItem[], id: string, f: (h: Habit, i: PlanItem) => Habit): PlanItem[] =>
  items.map((i) => (i.id === id ? { ...i, habit: f({ ...(i.habit ?? {}) }, i) } : i));
/** Save (or skip with "") the plan's 2-minute start. */
export const setStarter = (items: readonly PlanItem[], id: string, starter: string) => patch(items, id, (h) => ({ ...h, starter: starter.trim().slice(0, 120) }));
/** Start the ring (full ISO time). */
export const startRing = (items: readonly PlanItem[], id: string, at: string, minutes?: number) =>
  patch(items, id, (h, i) => { const m = minutes ?? ringMinutes(i); return m > 0 && h.starter ? { ...h, ringAt: at, ringMin: m } : h; });
export const stopRing = (items: readonly PlanItem[], id: string) => patch(items, id, (h) => { const { ringAt: _r, ringMin: _m, ...rest } = h; return rest; });
/** Seconds left on the ring at `nowMs`, or null when no ring runs. */
export function ringLeft(i: PlanItem, nowMs: number): number | null {
  if (!i.habit?.ringAt) return null;
  const total = (i.habit.ringMin ?? ringMinutes(i)) * 60;
  return Math.max(0, total - Math.floor((nowMs - Date.parse(i.habit.ringAt)) / 1000));
}
/** Record a show-up for the day (once a day). */
export const showUp = (items: readonly PlanItem[], id: string, date: string) =>
  patch(items, id, (h) => ({ ...h, showUps: [...new Set([...(h.showUps ?? []), date])].sort().slice(-60) }));
export const showedUpOn = (i: PlanItem, date: string) => !!i.habit?.showUps?.includes(date);
/** Show-ups in the 7 days ending `today`, counted from the current level's start. */
export function recentShowUps(i: PlanItem, today: string): number {
  const from = [addDays(today, -(UNLOCK_DAYS - 1)), i.habit?.since ?? "0000-00-00"].sort().pop()!;
  return (i.habit?.showUps ?? []).filter((d) => d >= from && d <= today).length;
}
/** The next level can be unlocked: a repeating plan below the full plan with 5 show-ups in 7 days at this level. */
export const canUnlock = (i: PlanItem, today: string) =>
  isHabit(i) && levelOf(i) < 4 && recentShowUps(i, today) >= UNLOCK_SHOWUPS && !(i.habit?.stayUntil && today < i.habit.stayUntil);
export const levelUp = (items: readonly PlanItem[], id: string, today: string) =>
  patch(items, id, (h, i) => { const { stayUntil: _s, ...rest } = h; return { ...rest, level: Math.min(4, levelOf(i) + 1), since: today }; });
export const stayAtLevel = (items: readonly PlanItem[], id: string, today: string) => patch(items, id, (h) => ({ ...h, stayUntil: addDays(today, UNLOCK_DAYS) }));
/** Never miss twice: a repeating plan that was shown up for before, but not yesterday (nor yet today). */
export function missedYesterday(i: PlanItem, today: string): boolean {
  const s = i.habit?.showUps ?? [];
  if (!isHabit(i) || !s.length || s.includes(today)) return false;
  return !s.includes(addDays(today, -1)) && s[s.length - 1]! < addDays(today, -1);
}
/** Days in a row shown up, ending today (or yesterday when today is not yet). */
export function streak(i: PlanItem, today: string): number {
  const s = new Set(i.habit?.showUps ?? []);
  let d = s.has(today) ? today : addDays(today, -1), n = 0;
  while (s.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
/** The 7 days ending today, each shown up for or not (for the week dots). */
export const weekDots = (i: PlanItem, today: string) =>
  Array.from({ length: 7 }, (_, k) => { const d = addDays(today, k - 6); return { date: d, on: showedUpOn(i, d) }; });
/** Show-ups on a day across plans. */
export const showUpsOn = (items: readonly PlanItem[], date: string) => items.filter((i) => showedUpOn(i, date) && !i.repeatNext).length
  + items.filter((i) => showedUpOn(i, date) && i.repeatNext && !items.some((n) => n.id === i.repeatNext && showedUpOn(n, date))).length;
