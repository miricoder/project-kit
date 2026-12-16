/**
 * Slice 75: checks on a window's budget, computed by NORTH (no model): lines listed twice, kinds spent over
 * plan, and lines on a day outside the window. The on-phone assistant never does arithmetic.
 */
import type { TimeWindow } from "./windows.ts";
import { budgetRows, usd, windowDays } from "./budget.ts";

export interface BudgetCheck { kind: "duplicate" | "over" | "outside"; text: string }
const short = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function budgetChecks(w: Pick<TimeWindow, "budget" | "start" | "end">): BudgetCheck[] {
  const lines = w.budget?.lines ?? [], out: BudgetCheck[] = [], seen = new Map<string, number>();
  for (const l of lines) {
    const k = [l.source, l.kind, l.text.trim().toLowerCase(), l.amount, l.day ?? "", l.paidOn ?? ""].join("|");
    seen.set(k, (seen.get(k) ?? 0) + 1);
    if (seen.get(k) === 2) out.push({ kind: "duplicate", text: `“${l.text}” ${usd(l.amount)} is listed twice.` });
  }
  for (const r of budgetRows(w).rows) {
    if (r.spent > r.plan) out.push({ kind: "over", text: r.plan ? `${r.label}: spent ${usd(r.spent)}, ${usd(Math.round((r.spent - r.plan) * 100) / 100)} over plan.` : `${r.label}: spent ${usd(r.spent)} with nothing planned.` });
  }
  const days = new Set(windowDays(w));
  for (const l of lines) if (l.day && !days.has(l.day)) out.push({ kind: "outside", text: `“${l.text}” is on ${short(l.day)}, outside this window.` });
  return out;
}
