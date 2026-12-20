/**
 * Goals (owner request 2026-12-07): races, trips and other plans with what they will cost, whether
 * they are decided yet, and what changed last. The owner orders them by hand, reviews them any time,
 * and chooses which ones count in the forecast. See ADR-0017.
 */
import { addDays, diffDays, eachDay, parts } from "./plaindate.ts";
import type { Rule } from "./recurrence.ts";
import { parseCsv } from "./imports.ts";

export type GoalDecision = "booked" | "decided" | "waiting" | "undecided" | "dropped";
export const GOAL_DECISIONS: ReadonlyArray<{ id: GoalDecision; label: string; hint: string; color: string }> = [
  { id: "booked", label: "Booked", hint: "Paid or committed", color: "#4fd3a0" },
  { id: "decided", label: "Decided", hint: "Going, not booked yet", color: "#45bfff" },
  { id: "waiting", label: "Waiting", hint: "Depends on something (a ticket, a date)", color: "#baa8ff" },
  { id: "undecided", label: "Undecided", hint: "Still thinking", color: "#f6c76c" },
  { id: "dropped", label: "Dropped", hint: "Not doing it", color: "#8a96a3" },
];
export type GoalPriority = "high" | "medium" | "low";
export type GoalCostKey = "event" | "flight" | "hotel" | "living" | "other";
export const GOAL_COSTS: ReadonlyArray<{ id: GoalCostKey; label: string; color: string; category: string }> = [
  { id: "event", label: "Race / event", color: "#f6c76c", category: "event" },
  { id: "flight", label: "Flight", color: "#45bfff", category: "fare" },
  { id: "hotel", label: "Hotel", color: "#baa8ff", category: "lodging" },
  { id: "living", label: "Living while away", color: "#4fd3a0", category: "living" },
  { id: "other", label: "Other", color: "#a8b4c2", category: "other" },
];

export interface GoalChange { at: string; text: string }
export interface Goal {
  id: string; name: string; place?: string;
  /** First and last day; a goal without dates is shown as "date to be decided" and is not in the forecast. */
  from?: string; to?: string;
  decision: GoalDecision; priority?: GoalPriority;
  /** What it will cost, in minor units, per line. */
  costs: Partial<Record<GoalCostKey, number>>;
  /** Counted in the forecast (owner's switch). */
  inPlan: boolean;
  /** The owner's own order (0 = top). */
  order: number;
  tripId?: string; decideBy?: string; waitingFor?: string; notes?: string;
  createdAt: string; updatedAt: string;
  /** Newest first; what changed and when ("the latest"). */
  history?: GoalChange[];
  /** Alerts before the start, in minutes (slice 30). Unset: 2 weeks, 1 week and 1 day before. */
  alerts?: number[];
  /** Alerts before the decide-by day, in minutes. Unset: 3 days before and on the day. */
  decideAlerts?: number[];
  /** Slice 92: an effort goal or short-term label with the 1% rule (no costs, never in the forecast). */
  effort?: import("./onepercent.ts").GoalEffort;
}

const isDate = (s: string | undefined): s is string => { if (!s) return false; try { parts(s); return true; } catch { return false; } };
export const decisionOf = (id: GoalDecision) => GOAL_DECISIONS.find((d) => d.id === id)!;

/** Days the goal lasts, both ends included; null without dates. */
export function goalDays(g: Pick<Goal, "from" | "to">): number | null {
  if (!isDate(g.from)) return null;
  const to = isDate(g.to) && g.to >= g.from ? g.to : g.from;
  return diffDays(to, g.from) + 1;
}
export function goalTotal(g: Pick<Goal, "costs">): number {
  return GOAL_COSTS.reduce((s, c) => s + (g.costs[c.id] ?? 0), 0);
}
/** Whether the goal's money is in the forecast: switched on, not dropped, and dated. */
export const countsInForecast = (g: Goal): boolean => g.inPlan && g.decision !== "dropped" && isDate(g.from);

/** "in 59 days", "today", "now (day 3 of 7)", "ended 4 days ago", or "date to be decided". */
export function goalWhen(g: Pick<Goal, "from" | "to">, today: string): string {
  if (!isDate(g.from)) return "Date to be decided";
  const end = isDate(g.to) && g.to >= g.from ? g.to : g.from;
  const until = diffDays(g.from, today);
  if (until > 1) return `in ${until} days`;
  if (until === 1) return "tomorrow";
  if (until === 0) return "today";
  if (today <= end) return `now · day ${1 - until} of ${goalDays(g)}`;
  const ago = diffDays(today, end);
  return ago === 1 ? "ended yesterday" : `ended ${ago} days ago`;
}

/** The owner's order, or by date (undated last), always stable. */
export function sortGoals(goals: readonly Goal[], by: "mine" | "date" = "mine"): Goal[] {
  return [...goals].sort((a, b) => by === "mine"
    ? a.order - b.order || a.createdAt.localeCompare(b.createdAt)
    : (a.from ?? "9999").localeCompare(b.from ?? "9999") || a.order - b.order);
}
/** Put one goal at a new position in the owner's order; every goal gets a clean order number. */
export function moveGoal(goals: readonly Goal[], id: string, toIndex: number): Goal[] {
  const list = sortGoals(goals);
  const from = list.findIndex((g) => g.id === id);
  if (from < 0) return [...goals];
  const [g] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(list.length, toIndex)), 0, g!);
  return list.map((x, i) => (x.order === i ? x : { ...x, order: i }));
}

/** Goals that still need a decision: waiting or undecided, soonest deadline first. */
export function needsDecision(goals: readonly Goal[]): Goal[] {
  return goals.filter((g) => g.decision === "undecided" || g.decision === "waiting")
    .sort((a, b) => (a.decideBy ?? a.from ?? "9999").localeCompare(b.decideBy ?? b.from ?? "9999") || a.order - b.order);
}

const fmtMoney = (minor: number) => `$${(minor / 100).toLocaleString("en-US", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Apply an edit and record, in plain words, what changed (kept newest first, last 30). */
export function updateGoal(g: Goal, patch: Partial<Omit<Goal, "id" | "createdAt" | "history">>, at: string): Goal {
  const next: Goal = { ...g, ...patch, costs: { ...g.costs, ...(patch.costs ?? {}) }, updatedAt: at };
  const notes: string[] = [];
  if (patch.decision && patch.decision !== g.decision) notes.push(`${decisionOf(g.decision).label} → ${decisionOf(patch.decision).label}`);
  if (patch.name !== undefined && patch.name !== g.name) notes.push(`Renamed to “${patch.name}”`);
  if ((patch.from !== undefined && patch.from !== g.from) || (patch.to !== undefined && patch.to !== g.to))
    notes.push(next.from ? `Dates ${next.from}${next.to && next.to !== next.from ? ` – ${next.to}` : ""}` : "Dates cleared");
  if (patch.costs && goalTotal(next) !== goalTotal(g)) notes.push(`Cost ${fmtMoney(goalTotal(g))} → ${fmtMoney(goalTotal(next))}`);
  if (patch.inPlan !== undefined && patch.inPlan !== g.inPlan) notes.push(patch.inPlan ? "Now counted in the forecast" : "Taken out of the forecast");
  if (patch.priority && patch.priority !== g.priority) notes.push(`Priority ${patch.priority}`);
  if (patch.waitingFor !== undefined && patch.waitingFor !== g.waitingFor && patch.waitingFor) notes.push(`Waiting for: ${patch.waitingFor}`);
  if (patch.decideBy !== undefined && patch.decideBy !== g.decideBy && patch.decideBy) notes.push(`Decide by ${patch.decideBy}`);
  if (patch.notes !== undefined && patch.notes !== g.notes) notes.push("Notes updated");
  if ((patch.alerts !== undefined && String(patch.alerts) !== String(g.alerts)) || (patch.decideAlerts !== undefined && String(patch.decideAlerts) !== String(g.decideAlerts))) notes.push("Reminders changed");
  if (notes.length) next.history = [{ at, text: notes.join(" · ") }, ...(g.history ?? [])].slice(0, 30);
  return next;
}

export function newGoal(id: string, name: string, at: string, order: number, init: Partial<Goal> = {}): Goal {
  return { id, name, decision: "undecided", costs: {}, inPlan: false, order, createdAt: at, updatedAt: at,
    ...init, history: [{ at, text: "Added" }] };
}

/**
 * Forecast entries for a goal: each cost line is a one-time expense on the first day.
 * Lines the linked trip already prices (its flights or stays) are skipped so nothing counts twice.
 */
export function goalRules(g: Goal, accountId: string, skip: { flight?: boolean; hotel?: boolean } = {}): Rule[] {
  if (!countsInForecast(g)) return [];
  return GOAL_COSTS.filter((c) => (g.costs[c.id] ?? 0) > 0 && !(c.id === "flight" && skip.flight) && !(c.id === "hotel" && skip.hotel))
    .map((c) => ({
      id: `goal:${g.id}:${c.id}`, kind: "expense" as const, amountMinor: g.costs[c.id]!, currency: "USD", accountId,
      schedule: { type: "once" as const, date: g.from! }, certainty: g.decision === "booked" ? "committed" as const : "estimate" as const,
      category: c.category, name: `${g.name} · ${c.label}`, ...(g.tripId ? { linkedTripId: g.tripId } : {}),
    }));
}
/** Days away on goals that carry their own living cost: daily living at home is not counted on them. */
export function awayDays(goals: readonly Goal[]): string[] {
  const out = new Set<string>();
  for (const g of goals) if (countsInForecast(g) && (g.costs.living ?? 0) > 0) {
    const n = goalDays(g)!;
    for (const d of eachDay(g.from!, addDays(g.from!, n - 1))) out.add(d);
  }
  return [...out].sort();
}

// ------------------------------------------------------------------ goals file (CSV)
export const GOALS_HEADER = ["goal", "from", "to", "place", "decision", "priority", "event", "flight", "hotel", "living", "other", "in_plan", "decide_by", "waiting_for", "notes"] as const;
export interface GoalRow { row: number; goal?: Omit<Goal, "id" | "order" | "createdAt" | "updatedAt" | "history">; error?: string }

/** True when a file's first row is the goals header (any order, any case). */
export function isGoalsFile(rows: readonly string[][]): boolean {
  const h = (rows[0] ?? []).map((x) => x.trim().toLowerCase());
  return h.includes("goal") && h.includes("decision") && GOAL_COSTS.some((c) => h.includes(c.id));
}
/** Read a goals file. Every row is checked on its own; a bad row says why and the rest still load. */
export function parseGoals(text: string): GoalRow[] {
  const rows = parseCsv(text);
  const h = (rows[0] ?? []).map((x) => x.trim().toLowerCase());
  const at = (r: string[], k: string) => (h.indexOf(k) >= 0 ? (r[h.indexOf(k)] ?? "").trim() : "");
  const money = (s: string, label: string) => {
    if (!s) return 0;
    const m = /^\$?\s*(\d+(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?$/.exec(s.replace(/\s/g, ""));
    if (!m) throw new Error(`${label} "${s.slice(0, 20)}" is not an amount`);
    return Number(m[1]!.replace(/,/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  };
  return rows.slice(1).map((r, i) => {
    const row = i + 2;
    if (r.every((c) => !c.trim())) return { row, error: "Empty row" };
    try {
      const name = at(r, "goal"); if (!name) throw new Error("goal name is missing");
      const from = at(r, "from"), to = at(r, "to"), decideBy = at(r, "decide_by");
      for (const [k, v] of [["from", from], ["to", to], ["decide_by", decideBy]] as const) if (v && !isDate(v)) throw new Error(`${k} "${v}" is not a date (YYYY-MM-DD)`);
      if (to && !from) throw new Error("to needs a from date");
      if (from && to && to < from) throw new Error("to is before from");
      const decision = (at(r, "decision").toLowerCase() || "undecided") as GoalDecision;
      if (!GOAL_DECISIONS.some((d) => d.id === decision)) throw new Error(`decision must be one of ${GOAL_DECISIONS.map((d) => d.id).join(", ")}`);
      const priority = at(r, "priority").toLowerCase();
      if (priority && !["high", "medium", "low"].includes(priority)) throw new Error("priority must be high, medium or low");
      const costs: Goal["costs"] = {};
      for (const c of GOAL_COSTS) { const v = money(at(r, c.id), c.id); if (v) costs[c.id] = v; }
      const ip = at(r, "in_plan").toLowerCase();
      if (ip && !["yes", "no", "true", "false", "y", "n"].includes(ip)) throw new Error("in_plan must be yes or no");
      const inPlan = ip ? ["yes", "true", "y"].includes(ip) : decision === "booked" || decision === "decided";
      return { row, goal: { name, decision, costs, inPlan,
        ...(at(r, "place") ? { place: at(r, "place") } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}),
        ...(priority ? { priority: priority as GoalPriority } : {}), ...(decideBy ? { decideBy } : {}),
        ...(at(r, "waiting_for") ? { waitingFor: at(r, "waiting_for") } : {}), ...(at(r, "notes") ? { notes: at(r, "notes") } : {}) } };
    } catch (e) { return { row, error: (e as Error).message }; }
  });
}
/** Merge a goals file into the list: a goal with the same name (and start date, if both have one) is updated, not duplicated. */
export function mergeGoals(existing: readonly Goal[], rows: readonly GoalRow[], ids: () => string, at: string): { goals: Goal[]; added: number; updated: number } {
  let goals = [...existing], added = 0, updated = 0;
  const key = (n: string) => n.trim().toLowerCase();
  for (const r of rows) {
    if (!r.goal) continue;
    const i = goals.findIndex((g) => key(g.name) === key(r.goal!.name) && (!g.from || !r.goal!.from || g.from === r.goal!.from));
    if (i >= 0) { goals[i] = updateGoal(goals[i]!, r.goal, at); updated++; }
    else { goals = [...goals, newGoal(ids(), r.goal.name, at, goals.length, r.goal)]; added++; }
  }
  return { goals, added, updated };
}
