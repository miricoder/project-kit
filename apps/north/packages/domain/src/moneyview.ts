/**
 * Slice 140 (PBI 44, owner 2026-12-30 "Build this design"): the Money tab answers one question per screen.
 * A switch picks Today, This month or This year, and every number is for that span only:
 * how much was spent against the limit or plan, where it went, what is coming, and what you have.
 * No new money rules: Today uses the daily limit's own sums (budgetStatus, daySpendLines), so it reads the
 * same as Today's "Spent today"; the month and the year use spendItems, the single source of the year view
 * and the money story, so every figure agrees with the rest of Money.
 */
import { addDays, eachDay, monthBounds, monthKey } from "./plaindate.ts";
import { budgetStatus, daySpendLines, type SpendLimit } from "./daybudget.ts";
import { spendItems, type MoneyInput, type SpendItem } from "./moneystory.ts";
import { recordsSince } from "./yearview.ts";
import { PLAN_COST_LABEL } from "./plancosts.ts";
import type { PlanItem } from "./plan.ts";

export type MoneySpan = "day" | "month" | "year";
export interface MvLine { id: string; text: string; where: string; date: string; at?: string; amountMinor: number; storeRun?: true }
export interface MvKind { key: string; label: string; amountMinor: number; share: number; note: string; lines: MvLine[] }
export interface MvComing { name: string; date: string; amountMinor: number }
export type MvDay = { date: string; state: "within" | "over" | "none" | "ahead" };
export interface MvMonth { key: string; amountMinor: number; kind: "past" | "now" | "ahead" }
export interface MoneyView {
  span: MoneySpan; from: string; to: string;
  /** Spent in the span up to today. */
  spentMinor: number;
  /** Today: the daily limit. Month and year: what the whole span is expected to cost (spent + still expected). */
  ofMinor: number | null;
  /** Spent less the limit (today only); negative is left. */
  overMinor: number | null;
  kinds: MvKind[];
  /** Today only: costs logged for today and not yet paid. */
  stillPlanned: MvLine[];
  coming: MvComing[];
  comingMinor: number;
  days?: MvDay[];
  months?: MvMonth[];
  incomeMinor?: number; keptMinor?: number; keptPerDayMinor?: number;
  /** Year only: income less spending still expected after today, to Dec 31. */
  restOfYearMinor?: number;
  /** Month and year: a day-to-day estimate is part of what is expected. */
  livingPerDayMinor?: number;
}
export interface MoneyViewInput {
  input: MoneyInput;
  /** Plans with window and day costs folded in (withWindowCosts), as Today uses them. */
  items: readonly PlanItem[];
  windows: ReadonlyArray<{ id: string; title: string }>;
  limit: SpendLimit | undefined;
  span: MoneySpan;
}

const DAILY = "Daily living";
const sum = (xs: ReadonlyArray<{ amountMinor: number }>) => xs.reduce((s, x) => s + x.amountMinor, 0);
const share = (a: number, total: number) => (total > 0 ? a / total : 0);

function byClass(items: readonly SpendItem[]): MvKind[] {
  const total = sum(items);
  const m = new Map<string, MvKind>();
  for (const [i, x] of items.entries()) {
    const k = m.get(x.cls) ?? { key: x.cls, label: x.cls, amountMinor: 0, share: 0, note: "", lines: [] };
    k.amountMinor += x.amountMinor;
    k.lines.push({ id: `${x.cls}:${i}`, text: x.label, where: x.group, date: x.date, amountMinor: x.amountMinor });
    m.set(x.cls, k);
  }
  return [...m.values()].map((k) => {
    const groups = new Map<string, number>();
    for (const l of k.lines) groups.set(l.where, (groups.get(l.where) ?? 0) + l.amountMinor);
    const top = [...groups].sort((a, b) => b[1] - a[1]).map(([g]) => g);
    const note = `${top.slice(0, 2).join(" · ")}${top.length > 2 ? ` · ${top.length - 2} more` : ""}`;
    return { ...k, share: share(k.amountMinor, total), note, lines: k.lines.sort((a, b) => b.amountMinor - a.amountMinor) };
  }).sort((a, b) => b.amountMinor - a.amountMinor);
}

const comingFrom = (items: readonly SpendItem[]): MvComing[] =>
  items.filter((x) => x.group !== DAILY).map((x) => ({ name: x.label, date: x.date, amountMinor: x.amountMinor }))
    .sort((a, b) => a.date.localeCompare(b.date) || b.amountMinor - a.amountMinor);

export function moneyView({ input, items, windows, limit, span }: MoneyViewInput): MoneyView {
  const today = input.today;
  if (span === "day") {
    const s = budgetStatus(limit, items, today);
    const lines = daySpendLines(items, today, windows);
    const spent = lines.filter((l) => l.status === "spent");
    const kinds = new Map<string, MvKind>();
    for (const l of spent) {
      const k = kinds.get(l.kind) ?? { key: l.kind, label: PLAN_COST_LABEL[l.kind], amountMinor: 0, share: 0, note: "", lines: [] };
      k.amountMinor += l.amountMinor;
      k.lines.push({ id: l.id, text: l.text, where: l.plan ?? (l.window ? l.window : "Not in a window"), date: today, ...(l.at ? { at: l.at } : {}), amountMinor: l.amountMinor, ...(l.storeRun ? { storeRun: true as const } : {}) });
      kinds.set(l.kind, k);
    }
    const out = [...kinds.values()].map((k) => {
      const by = new Map<string, number>();
      for (const l of k.lines) by.set(l.where, (by.get(l.where) ?? 0) + 1);
      const note = [...by].map(([w, n]) => (n > 1 ? `${w} · ${n} items` : k.lines.find((l) => l.where === w)!.text + (w === "Not in a window" ? "" : ` · ${w}`))).slice(0, 2).join(" · ");
      return { ...k, share: share(k.amountMinor, s.spent), note };
    }).sort((a, b) => b.amountMinor - a.amountMinor);
    const week = spendItems(input, addDays(today, 1), addDays(today, 7)).items.filter((x) => !x.optional);
    const coming = comingFrom(week);
    return {
      span, from: today, to: today, spentMinor: s.spent, ofMinor: s.limit, overMinor: s.limit === null ? null : s.spent - s.limit,
      kinds: out,
      stillPlanned: lines.filter((l) => l.status === "planned").map((l) => ({ id: l.id, text: l.text, where: l.plan ?? l.window ?? "Not in a window", date: today, ...(l.at ? { at: l.at } : {}), amountMinor: l.amountMinor })),
      coming, comingMinor: sum(coming),
    };
  }
  if (span === "month") {
    const [from, to] = monthBounds(monthKey(today));
    const all = spendItems(input, from, to).items.filter((x) => !x.optional);
    const past = all.filter((x) => x.date <= today), ahead = all.filter((x) => x.date > today);
    const coming = comingFrom(ahead);
    const days: MvDay[] = eachDay(from, to).map((d) => {
      if (d > today) return { date: d, state: "ahead" };
      const st = budgetStatus(limit, items, d).state;
      return { date: d, state: st === "none" ? "none" : st === "over" ? "over" : "within" };
    });
    return { span, from, to, spentMinor: sum(past), ofMinor: sum(all), overMinor: null, kinds: byClass(past), stillPlanned: [], coming, comingMinor: sum(coming), days,
      ...(input.livingPerDayMinor > 0 ? { livingPerDayMinor: input.livingPerDayMinor } : {}) };
  }
  // Slice 144: the year starts at your first record, as Your year does; bills are not counted for months with no pay on record.
  const y = today.slice(0, 4), jan1 = `${y}-01-01`, first = recordsSince(input), to = `${y}-12-31`;
  const from = first > jan1 ? first : jan1;
  const whole = spendItems(input, from, to);
  const all = whole.items.filter((x) => !x.optional);
  const past = all.filter((x) => x.date <= today);
  const rest = spendItems(input, addDays(today, 1), to);
  const restSpend = sum(rest.items.filter((x) => !x.optional));
  const spendMinor = sum(all), keptMinor = whole.incomeMinor - spendMinor;
  const days = eachDay(from, to).length;
  const now = monthKey(today);
  const months: MvMonth[] = Array.from({ length: 12 }, (_, i) => {
    const key = `${y}-${String(i + 1).padStart(2, "0")}`;
    const [a, b] = monthBounds(key);
    return { key, amountMinor: sum(all.filter((x) => x.date >= a && x.date <= b)), kind: key < now ? "past" : key === now ? "now" : "ahead" };
  });
  const coming = comingFrom(all.filter((x) => x.date > today && x.cls === "Trips & events"));
  return { span, from, to, spentMinor: sum(past), ofMinor: spendMinor, overMinor: null, kinds: byClass(all), stillPlanned: [], coming, comingMinor: sum(coming), months,
    incomeMinor: whole.incomeMinor, keptMinor, keptPerDayMinor: Math.round(keptMinor / days), restOfYearMinor: rest.incomeMinor - restSpend,
    ...(input.livingPerDayMinor > 0 ? { livingPerDayMinor: input.livingPerDayMinor } : {}) };
}
