/** Location-based daily living rates from calendar days, with explicit exclusions (spec §04). */
import { eachDay } from "./plaindate.ts";
import { expenseOf, type Transaction } from "./ledger.ts";

export const EXCLUDED_CATEGORIES = new Set(["lodging", "housing", "rent", "tax", "insurance", "fare", "travel", "flight", "tuition"]);

export interface RateProfile {
  location: string; from: string; to: string; perDayMinor: number; totalMinor: number;
  calendarDays: number; spendDays: number; medianMinor: number; meanMinor: number; p75Minor: number;
  exclusions: Array<{ id: string; reason: string }>; sourceIds: string[]; confidence: "low" | "medium" | "high"; estimated: boolean;
}

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return Math.round(sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo));
}

export function deriveRate(txns: readonly Transaction[], w: { location: string; from: string; to: string; excludeIds?: string[] }): RateProfile {
  const days = eachDay(w.from, w.to);
  const perDay = new Map(days.map((d) => [d, 0]));
  const exclusions: RateProfile["exclusions"] = [];
  const sourceIds: string[] = [];
  for (const t of txns) {
    if (t.date < w.from || t.date > w.to) continue;
    if (t.type === "card-payment" || t.type === "transfer") { exclusions.push({ id: t.id, reason: `${t.type} is not spending` }); continue; }
    if (t.type !== "expense" && t.type !== "refund") continue;
    if (t.category && EXCLUDED_CATEGORIES.has(t.category)) { exclusions.push({ id: t.id, reason: `${t.category} is budgeted separately` }); continue; }
    if (w.excludeIds?.includes(t.id)) { exclusions.push({ id: t.id, reason: "excluded by owner" }); continue; }
    perDay.set(t.date, perDay.get(t.date)! + expenseOf(t));
    sourceIds.push(t.id);
  }
  const values = [...perDay.values()];
  const total = values.reduce((s, v) => s + v, 0);
  const sorted = [...values].sort((a, b) => a - b);
  const spendDays = values.filter((v) => v !== 0).length;
  const n = days.length;
  return {
    location: w.location, from: w.from, to: w.to, perDayMinor: Math.round(total / n), totalMinor: total,
    calendarDays: n, spendDays, medianMinor: quantile(sorted, 0.5), meanMinor: Math.round(total / n), p75Minor: quantile(sorted, 0.75),
    exclusions, sourceIds, confidence: n >= 90 && spendDays >= 30 ? "high" : n >= 28 && spendDays >= 10 ? "medium" : "low", estimated: false,
  };
}
