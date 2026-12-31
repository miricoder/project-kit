/**
 * Slice 133 (PBI 8, deck slide 16 "Dashboard option A: Calm, one answer first"; owner-approved 2026-12-28,
 * "Approve my picks": A as the landing, Month first, a monthly bill counts on the day it's paid):
 * one number you act on and three lines under it.
 *
 * - Safe to spend today: cash as of today, less bills (and planned card payments) due before payday, spread over the
 *   days left. With no payday in sight it runs to the end of the month. No checking account is unknown, never $0.
 * - This month: what you planned to spend so far (the daily limit, else the daily living rate) against what everyday
 *   spending has been so far.
 * - Next bill: the next bill on the day it's paid, and where it's paid from.
 * - Check: anything that needs a look (a balance older than two weeks, a card due with nothing planned).
 * Maybe-money (optional rules) is never counted.
 */
import { snapshot, type Account } from "./ledger.ts";
import { addDays, diffDays, eachDay, monthBounds, monthKey } from "./plaindate.ts";
import { occurrences } from "./recurrence.ts";
import { spendItems, type MoneyInput } from "./moneystory.ts";
import { limitFor, type SpendLimit } from "./daybudget.ts";
import { cardChecks, cardLines, type CardCheck, type CardPayment } from "./cards.ts";

export const STALE_DAYS = 14;

export type Safe =
  | { state: "unknown" }
  | { state: "ok"; perDayMinor: number; cashMinor: number; billsMinor: number; until: string; payday: boolean; days: number;
      /** Slice 145: the sum behind it. Each cash account with its balance and the date of its latest record (null: none). */
      cash: Array<{ id: string; name: string; amountMinor: number; asOf: string | null }>;
      /** Bills and planned card payments due today to `until`, on the day they're paid. */
      bills: Array<{ name: string; amountMinor: number; date: string }> };
export interface MonthPace { plannedMinor: number; spentMinor: number; aheadMinor: number }
export interface NextBill { name: string; amountMinor: number; date: string; from?: string }
export type CalmCheck = { kind: "stale"; id: string; name: string; ageDays: number } | { kind: "card"; id: string; name: string; due: string; offer: CardCheck["offer"] };
export interface MoneyCalm { month: string; safe: Safe; pace: MonthPace | null; next: NextBill | null; checks: CalmCheck[] }

export interface CalmInput {
  input: MoneyInput; accounts: readonly Account[]; payments?: readonly CardPayment[]; limit?: SpendLimit;
}

const CASH: ReadonlySet<Account["kind"]> = new Set(["checking", "cash"]);

/** Bills from rules on the day they're paid, `from` to `to`, less what matched transactions already paid that month. */
function billsBetween(input: MoneyInput, from: string, to: string): Array<{ name: string; amountMinor: number; date: string; accountId: string }> {
  if (from > to) return [];
  const out: Array<{ name: string; amountMinor: number; date: string; accountId: string }> = [];
  for (const r of input.rules) {
    if (r.kind !== "expense" || r.certainty === "optional" || r.currency !== input.currency) continue;
    for (const date of occurrences(r, from, to)) {
      const [a, b] = monthBounds(monthKey(date));
      const paid = input.transactions.some((t) => t.matchedCommitmentId === r.id && t.date >= a && t.date <= b);
      if (!paid) out.push({ name: r.name ?? r.category ?? "Bill", amountMinor: r.amountMinor, date, accountId: r.accountId });
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || y.amountMinor - x.amountMinor);
}

/** The next payday after today: the first expected income (not maybe-money) within 45 days. */
export function nextPayday(input: MoneyInput): string | null {
  let best: string | null = null;
  for (const r of input.rules) {
    if (r.kind !== "income" || r.certainty === "optional" || r.currency !== input.currency) continue;
    const d = occurrences(r, addDays(input.today, 1), addDays(input.today, 45))[0];
    if (d && (!best || d < best)) best = d;
  }
  return best;
}

/** Slice 145: the date of each account's latest real record up to today; null when it has none (its balance is unknown). */
export function balanceAsOf(accounts: readonly Account[], txns: MoneyInput["transactions"], today: string): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const a of accounts) out[a.id] = null;
  for (const t of txns) {
    if (t.status === "projected" || t.date > today) continue;
    for (const p of t.postings) if (p.accountId in out && (out[p.accountId] === null || t.date > out[p.accountId]!)) out[p.accountId] = t.date;
  }
  return out;
}

export function moneyCalm({ input, accounts, payments = [], limit }: CalmInput): MoneyCalm {
  const today = input.today;
  const known = new Set(accounts.map((a) => a.id));
  // Only real rows on accounts NORTH still has (a removed account's rows are not counted, nor do they break this).
  const actual = input.transactions.filter((t) => t.status !== "projected" && t.date <= today && t.postings.every((p) => known.has(p.accountId)));
  const bal = snapshot(accounts, actual, input.currency).balances;
  const cashAccts = accounts.filter((a) => CASH.has(a.kind) && a.currency === input.currency);

  // Safe to spend today.
  let safe: Safe = { state: "unknown" };
  if (cashAccts.some((a) => a.kind === "checking")) {
    const payday = nextPayday(input);
    const until = payday ? addDays(payday, -1) : monthBounds(monthKey(today))[1];
    const cashMinor = cashAccts.reduce((s, a) => s + (bal[a.id] ?? 0), 0);
    const cardPays = payments.filter((p) => p.status === "planned" && p.date <= until);
    const cardPay = cardPays.reduce((s, p) => s + p.amountMinor, 0);
    const due = billsBetween(input, today, until);
    const billsMinor = due.reduce((s, b) => s + b.amountMinor, 0) + cardPay;
    const days = Math.max(1, diffDays(until, today) + 1);
    const asOf = balanceAsOf(cashAccts, actual, today);
    const cash = cashAccts.map((a) => ({ id: a.id, name: a.name, amountMinor: bal[a.id] ?? 0, asOf: asOf[a.id] ?? null }));
    const bills = [...due.map(({ name, amountMinor, date }) => ({ name, amountMinor, date })),
      ...cardPays.map((p) => ({ name: `${accounts.find((a) => a.id === p.cardId)?.name ?? "Card"} payment`, amountMinor: p.amountMinor, date: p.date < today ? today : p.date }))]
      .sort((x, y) => x.date.localeCompare(y.date) || y.amountMinor - x.amountMinor);
    safe = { state: "ok", perDayMinor: Math.floor((cashMinor - billsMinor) / days), cashMinor, billsMinor, until, payday: !!payday, days, cash, bills };
  }

  // This month against the plan, so far.
  const [m0] = monthBounds(monthKey(today));
  let plannedMinor = 0;
  for (const d of eachDay(m0, today)) plannedMinor += limitFor(limit, d) ?? input.livingPerDayMinor ?? 0;
  const spentMinor = spendItems({ ...input, livingPerDayMinor: 0 }, m0, today).items
    .filter((i) => i.cls === "Day-to-day" && !i.optional).reduce((s, i) => s + i.amountMinor, 0);
  const pace = plannedMinor > 0 ? { plannedMinor, spentMinor, aheadMinor: plannedMinor - spentMinor } : null;

  // Next bill, on the day it's paid.
  const nb = billsBetween(input, today, addDays(today, 62))[0];
  const next = nb ? { name: nb.name, amountMinor: nb.amountMinor, date: nb.date, ...(accounts.find((a) => a.id === nb.accountId) ? { from: accounts.find((a) => a.id === nb.accountId)!.name } : {}) } : null;

  // Check: balances older than two weeks, cards due with nothing planned.
  const checks: CalmCheck[] = [];
  for (const a of accounts.filter((x) => x.kind !== "card")) {
    const last = actual.filter((t) => t.postings.some((p) => p.accountId === a.id)).reduce<string | null>((m, t) => (!m || t.date > m ? t.date : m), null);
    if (!last) continue;
    const age = diffDays(today, last);
    if (age > STALE_DAYS) checks.push({ kind: "stale", id: `stale:${a.id}`, name: a.name, ageDays: age });
  }
  const lines = cardLines(accounts, bal, payments, today);
  for (const c of cardChecks(lines, payments, today)) checks.push({ kind: "card", id: `card:${c.cardId}`, name: c.name, due: c.due, offer: c.offer });

  return { month: monthKey(today), safe, pace, next, checks };
}
