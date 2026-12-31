/**
 * Compass money story (slice 80, ADR-0019 amendment 41): income against spending for a year,
 * income streams with their type and rates, spending sorted into classes from most to least,
 * and what is past, due now and planned next.
 *
 * One source of truth: income and costs are the rules NORTH already forecasts with (imported
 * recurring rows, trips, goals, approved window budgets) plus real transactions. An income stream
 * is only a label on an income rule (its type and how it was entered); a stream added here also
 * adds its rule, so the forecast and this story always agree.
 */
import { expenseOf, incomeOf, type Transaction } from "./ledger.ts";
import { addDays, eachDay, monthBounds, monthKey } from "./plaindate.ts";
import { occurrences, type Rule, type Schedule } from "./recurrence.ts";
import { costDay, planCostSum, type PlanCost } from "./plancosts.ts";
import type { PlanItem } from "./plan.ts";

export const STREAM_TYPES = ["W-2", "C2C", "1099", "Business", "Side hustle", "Rental", "Other"] as const;
export type StreamType = (typeof STREAM_TYPES)[number];
export const STREAM_PERS = ["hour", "week", "2 weeks", "month", "year", "project"] as const;
export type StreamPer = (typeof STREAM_PERS)[number];
export const RATE_UNITS = ["hour", "day", "week", "month", "year"] as const;
export type RateUnit = (typeof RATE_UNITS)[number];

export interface StreamEntry { amountMinor: number; per: StreamPer; hoursPerWeek?: number; projectsPerYear?: number; tax: "after" | "before"; setAsidePct?: number }
/** The owner's label on an income rule. `entered` is kept when the stream was added in Compass. */
export interface IncomeStream { id: string; ruleId: string; type: StreamType; entered?: StreamEntry }

export const DEFAULT_SET_ASIDE_PCT = 25;
const HOURS = 40;

/** What reaches the account per period: before-tax pay minus the share set aside for tax. */
export function takeHome(e: StreamEntry): number {
  if (e.tax === "after") return e.amountMinor;
  const pct = Math.min(90, Math.max(0, e.setAsidePct ?? DEFAULT_SET_ASIDE_PCT));
  return Math.round(e.amountMinor * (100 - pct) / 100);
}

/** The income rule a new stream adds, so the forecast counts it. Hourly pay is paid weekly; yearly and project pay monthly. */
export function streamRule(o: { id: string; name: string; entry: StreamEntry; start: string; accountId: string; currency: string }): Rule {
  const e = o.entry, take = takeHome(e);
  if (!Number.isSafeInteger(e.amountMinor) || e.amountMinor <= 0) throw new Error("Enter an amount above zero");
  let amountMinor: number, schedule: Schedule;
  const day = Number(o.start.slice(8, 10));
  switch (e.per) {
    case "hour": amountMinor = Math.round(take * (e.hoursPerWeek ?? HOURS)); schedule = { type: "every-n-days", anchor: o.start, interval: 7 }; break;
    case "week": amountMinor = take; schedule = { type: "every-n-days", anchor: o.start, interval: 7 }; break;
    case "2 weeks": amountMinor = take; schedule = { type: "every-n-days", anchor: o.start, interval: 14 }; break;
    case "month": amountMinor = take; schedule = { type: "monthly", day }; break;
    case "year": amountMinor = Math.round(take / 12); schedule = { type: "monthly", day }; break;
    case "project": amountMinor = Math.round(take * Math.max(1, e.projectsPerYear ?? 1) / 12); schedule = { type: "monthly", day }; break;
  }
  return { id: `inc:${o.id}`, kind: "income", amountMinor, currency: o.currency, accountId: o.accountId, schedule,
    certainty: "estimate", category: "income", name: o.name.trim() || "Income", effectiveFrom: o.start };
}

/** A normal year of this rule (26 two-weekly pays, 12 monthly), so rates do not jump in a 27-payday year. */
export function yearlyOf(rule: Rule): number {
  const s = rule.schedule;
  switch (s.type) {
    case "monthly": return rule.amountMinor * (s.day2 ? 24 : 12);
    case "daily": return rule.amountMinor * 365;
    case "every-n-days": return s.interval % 7 === 0 ? rule.amountMinor * (52 / (s.interval / 7)) : Math.round(rule.amountMinor * 365 / s.interval);
    case "yearly": return rule.amountMinor;
    case "once": return 0;
  }
}

export interface StreamRow {
  ruleId: string; name: string; type: StreamType | null; added: boolean; currency: string;
  rates: Record<RateUnit, number>; hoursPerWeek: number; beforeTax?: { amountMinor: number; per: StreamPer; setAsidePct: number };
}
const ratesOf = (year: number, hours: number): Record<RateUnit, number> => ({
  year, month: Math.round(year / 12), week: Math.round(year / 52), day: Math.round(year / 365), hour: Math.round(year / 52 / hours),
});

/** Every income that repeats and is still running, labelled with its stream type when the owner set one. */
export function incomeStreams(rules: readonly Rule[], streams: readonly IncomeStream[], today: string): { rows: StreamRow[]; total: Record<RateUnit, number> } {
  const rows = rules.filter((r) => r.kind === "income" && r.schedule.type !== "once" && r.status !== "paused" && r.relation !== "refund" && (!r.effectiveTo || r.effectiveTo >= today))
    .map((r): StreamRow => {
      const meta = streams.find((s) => s.ruleId === r.id);
      const hours = meta?.entered?.per === "hour" ? meta.entered.hoursPerWeek ?? HOURS : HOURS;
      const e = meta?.entered;
      return { ruleId: r.id, name: r.name ?? "Income", type: meta?.type ?? null, added: r.id.startsWith("inc:"), currency: r.currency,
        rates: ratesOf(yearlyOf(r), hours), hoursPerWeek: hours,
        ...(e?.tax === "before" ? { beforeTax: { amountMinor: e.amountMinor, per: e.per, setAsidePct: e.setAsidePct ?? DEFAULT_SET_ASIDE_PCT } } : {}) };
    }).sort((a, b) => b.rates.year - a.rates.year);
  const total = Object.fromEntries(RATE_UNITS.map((u) => [u, rows.reduce((s, x) => s + x.rates[u], 0)])) as Record<RateUnit, number>;
  return { rows, total };
}

// ------------------------------------------------------------------ spending classes

export const SPEND_CLASSES = ["Day-to-day", "Trips & events", "Rent & home", "Car", "Insurance", "Phone & data", "Subscriptions", "Taxes", "Other"] as const;
export type SpendClass = (typeof SPEND_CLASSES)[number];
const TRIP = /\b(air ?fare|fare|flights?|lodging|hotel|stay|airbnb|transport|travel|trip|event|race|entry|visa)\b/i;

/** Which class a cost belongs to, from its trip link, category and name. */
export function classOf(x: { id?: string; category?: string; name?: string; linkedTripId?: string }): SpendClass {
  const c = (x.category ?? "").toLowerCase(), n = (x.name ?? "").toLowerCase();
  if (x.linkedTripId || x.id?.startsWith("goal:") || x.id?.startsWith("window:") || TRIP.test(c)) return "Trips & events";
  // A broad category ("utilities", "bills") says less than the name ("Phone plan"), so the name goes first then.
  const broad = /^(utilities|bills?|other|misc|general|expense|household)$/.test(c);
  const byCat = c && c !== "refund" ? classByWords(c) : null;
  return (broad ? classByWords(n) ?? byCat : byCat ?? classByWords(n)) ?? (c === "refund" && TRIP.test(n) ? "Trips & events" : "Other");
}
/** The category decides first ("tax" stays Taxes even when its name says car); the name only when the category says nothing. */
function classByWords(t: string): SpendClass | null {
  if (/rent|housing|mortgage|utilit|electric|water bill|home/.test(t)) return "Rent & home";
  if (/vehicle|\bcar\b|auto|fuel|gas|lease|parking|tesla/.test(t)) return "Car";
  if (/insurance/.test(t)) return "Insurance";
  if (/phone|connectivity|internet|mobile|\bdata\b|verizon|holafly/.test(t)) return "Phone & data";
  if (/subscription|membership|streaming/.test(t)) return "Subscriptions";
  if (/\btax/.test(t)) return "Taxes";
  if (/living|grocer|food|dining|restaurant|coffee|day-to-day/.test(t)) return "Day-to-day";
  return null;
}

export interface MoneyInput {
  rules: readonly Rule[]; transactions: readonly Transaction[]; currency: string; today: string;
  livingPerDayMinor: number; awayDays?: readonly string[];
  /** Names for trip ids (trips, goals), so trip costs group under the trip. */
  tripNames?: Readonly<Record<string, string>>;
  /** Slice 81: plans with costs (Eat, Work…). */
  plans?: readonly Pick<PlanItem, "text" | "due" | "costs" | "dropped">[];
  /** Trip and event windows: a plan cost on their days belongs to them; an approved budget already counts it. */
  spans?: ReadonlyArray<{ from: string; to: string; title: string; budgeted: boolean }>;
}
export interface SpendItem { label: string; amountMinor: number; date: string; group: string; optional: boolean; cls: SpendClass }

const groupOf = (r: Rule, names: Readonly<Record<string, string>>): string => {
  if (r.linkedTripId) return names[r.linkedTripId] ?? r.name?.split(/ — | · /)[0] ?? "Trip";
  if (r.id.startsWith("window:") || r.id.startsWith("goal:")) return r.name?.split(" · ")[0] ?? "Plan";
  return r.name ?? r.category ?? "Cost";
};

/**
 * Every cost from `from` to `to`: rule occurrences (less what matched transactions already paid
 * that month), real transactions not matched to a rule, and daily living after today on days at home.
 */
export function spendItems(input: MoneyInput, from: string, to: string): { items: SpendItem[]; incomeMinor: number; skipped: number } {
  const names = input.tripNames ?? {};
  const items: SpendItem[] = [];
  let incomeMinor = 0, skipped = 0;
  const matched = (ruleId: string, date: string, kind: "income" | "expense") => {
    const [a, b] = monthBounds(monthKey(date));
    return input.transactions.filter((t) => t.matchedCommitmentId === ruleId && t.date >= a && t.date <= b)
      .reduce((s, t) => s + (kind === "expense" ? expenseOf(t) : incomeOf(t)), 0);
  };
  for (const r of input.rules) {
    if (r.currency !== input.currency) { skipped++; continue; }
    for (const date of occurrences(r, from, to)) {
      const left = Math.max(0, r.amountMinor - matched(r.id, date, r.kind));
      if (!left) continue;
      if (r.kind === "income") { if (r.certainty !== "optional") incomeMinor += left; continue; }
      items.push({ label: r.name ?? r.category ?? "Cost", amountMinor: left, date, group: groupOf(r, names), optional: r.certainty === "optional", cls: classOf(r) });
    }
  }
  for (const t of input.transactions) {
    if (t.date < from || t.date > to || t.matchedCommitmentId) continue;
    incomeMinor += incomeOf(t);
    const e = expenseOf(t);
    if (e) { const cls = classOf({ category: t.category, name: t.payee }); items.push({ label: t.payee ?? t.category ?? "Spending", amountMinor: e, date: t.date, group: cls === "Trips & events" ? "Trip bookings" : t.payee ?? t.category ?? "Spending", optional: false, cls }); }
  }
  // Slice 81/83: plan costs, once each — every line, spent or still planned.
  const everyday = new Map<string, number>();
  for (const p of input.plans ?? []) {
    if (p.dropped || !p.costs?.length) continue;
    const day = costDay(p, p.costs[0]!);
    if (day < from || day > to) continue;
    const amountMinor = planCostSum(p).total;
    if (!amountMinor) continue;
    const span = input.spans?.find((w) => day >= w.from && day <= w.to);
    if (span?.budgeted) continue;   // the window's approved budget already counts this trip's spending
    const bills = p.costs.every((c: PlanCost) => c.kind === "bills");
    const cls: SpendClass = span ? "Trips & events" : bills ? "Other" : "Day-to-day";
    if (cls === "Day-to-day") everyday.set(day, (everyday.get(day) ?? 0) + amountMinor);
    items.push({ label: p.text, amountMinor, date: day, group: span ? span.title : `Plans · ${p.text}`, optional: false, cls });
  }
  if (input.livingPerDayMinor > 0) {
    const away = new Set(input.awayDays ?? []);
    const start = addDays(input.today, 1) > from ? addDays(input.today, 1) : from;
    const days = start <= to ? eachDay(start, to).filter((d) => !away.has(d)) : [];
    // Everyday plan costs (lunch, coffee) are part of daily living, not on top of it.
    const total = days.reduce((s, d) => s + Math.max(0, input.livingPerDayMinor - (everyday.get(d) ?? 0)), 0);
    if (total > 0) items.push({ label: `Daily living · ${days.length} days`, amountMinor: total, date: days[0]!, group: "Daily living", optional: false, cls: "Day-to-day" });
  }
  return { items, incomeMinor, skipped };
}

export type Tier = "most" | "medium" | "least";
export interface ClassRow { cls: SpendClass; amountMinor: number; share: number; tier: Tier; groups: Array<{ name: string; amountMinor: number; first: string }> }
export interface MoneyPeriod {
  from: string; to: string; days: number; incomeMinor: number; spendMinor: number; keptMinor: number; keptPerDayMinor: number;
  classes: ClassRow[]; maybeMinor: number; maybe: Array<{ name: string; amountMinor: number; first: string }>; skipped: number;
}
/** Most: a sixth or more of spending. Medium: 3% or more. Least: the rest. */
export const tierOf = (share: number): Tier => (share >= 1 / 6 ? "most" : share >= 0.03 ? "medium" : "least");

function groupBy(items: readonly SpendItem[]) {
  const m = new Map<string, { name: string; amountMinor: number; first: string }>();
  for (const i of items) { const g = m.get(i.group) ?? { name: i.group, amountMinor: 0, first: i.date }; g.amountMinor += i.amountMinor; if (i.date < g.first) g.first = i.date; m.set(i.group, g); }
  return [...m.values()].sort((a, b) => b.amountMinor - a.amountMinor);
}

export function moneyPeriod(input: MoneyInput, from: string, to: string): MoneyPeriod {
  const { items, incomeMinor, skipped } = spendItems(input, from, to);
  const sure = items.filter((i) => !i.optional), maybe = items.filter((i) => i.optional);
  const spendMinor = sure.reduce((s, i) => s + i.amountMinor, 0);
  const classes = SPEND_CLASSES.map((cls) => {
    const mine = sure.filter((i) => i.cls === cls), amountMinor = mine.reduce((s, i) => s + i.amountMinor, 0);
    const share = spendMinor > 0 ? amountMinor / spendMinor : 0;
    return { cls, amountMinor, share, tier: tierOf(share), groups: groupBy(mine) };
  }).filter((c) => c.amountMinor > 0).sort((a, b) => b.amountMinor - a.amountMinor);
  const days = eachDay(from, to).length, keptMinor = incomeMinor - spendMinor;
  return { from, to, days, incomeMinor, spendMinor, keptMinor, keptPerDayMinor: Math.round(keptMinor / days), classes,
    maybe: groupBy(maybe), maybeMinor: maybe.reduce((s, i) => s + i.amountMinor, 0), skipped };
}

export const yearBounds = (year: number): [string, string] => [`${year}-01-01`, `${year}-12-31`];

/** Past (this year to today), now (the rest of this month) and next (next calendar year), plus the next trip or event. */
export function pastNowNext(input: MoneyInput) {
  const y = Number(input.today.slice(0, 4)), tomorrow = addDays(input.today, 1);
  const [, monthEnd] = monthBounds(monthKey(input.today));
  const past = moneyPeriod(input, `${y}-01-01`, input.today);
  const now = tomorrow <= monthEnd ? moneyPeriod(input, tomorrow, monthEnd) : null;
  const next = moneyPeriod(input, ...yearBounds(y + 1));
  const ahead = spendItems(input, tomorrow, addDays(input.today, 400)).items.filter((i) => i.cls === "Trips & events" && i.group !== "Trip bookings");
  const firstDate = new Map<string, string>();
  for (const i of ahead) if (!firstDate.has(i.group) || i.date < firstDate.get(i.group)!) firstDate.set(i.group, i.date);
  const trips = [...firstDate].sort((a, b) => a[1].localeCompare(b[1])).slice(0, 2).map(([name, first]) => ({
    name, first, optional: ahead.filter((i) => i.group === name).every((i) => i.optional),
    amountMinor: ahead.filter((i) => i.group === name).reduce((s, i) => s + i.amountMinor, 0),
  }));
  return { year: y, past, now, next, trips };
}

/** What needs the owner now: checking under its reserve, and one-off costs due within 30 days. */
export function moneyNeeds(o: { checkingMinor: number; reserveMinor: number; rules: readonly Rule[]; today: string; fundingGap?: { date: string; amountMinor: number } | null }):
  Array<{ kind: "reserve" | "due" | "gap"; text: string; amountMinor: number; date?: string }> {
  const out: Array<{ kind: "reserve" | "due" | "gap"; text: string; amountMinor: number; date?: string }> = [];
  if (o.fundingGap) out.push({ kind: "gap", text: "Checking runs short", amountMinor: o.fundingGap.amountMinor, date: o.fundingGap.date });
  if (o.reserveMinor > 0 && o.checkingMinor < o.reserveMinor) out.push({ kind: "reserve", text: "Checking is under your reserve", amountMinor: o.reserveMinor - o.checkingMinor });
  const end = addDays(o.today, 30);
  const due = o.rules.filter((r) => r.kind === "expense" && r.schedule.type === "once" && !r.linkedTripId && !r.id.startsWith("window:") && !r.id.startsWith("goal:")
    && r.schedule.date >= o.today && r.schedule.date <= end && r.certainty !== "optional")
    .sort((a, b) => (a.schedule as { date: string }).date.localeCompare((b.schedule as { date: string }).date));
  for (const r of due.slice(0, 3)) out.push({ kind: "due", text: r.name ?? r.category ?? "Payment", amountMinor: r.amountMinor, date: (r.schedule as { date: string }).date });
  return out.slice(0, 4);
}
