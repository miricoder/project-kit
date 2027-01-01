/**
 * Slice 135 (PBI 8.3, deck slide 14 "how does it know rent from lunch? You say once; it asks, never guesses").
 * Once is the default. Repeats makes a bill that lands on its real due days ahead (every 4 weeks is not monthly).
 * The same thing, about the same amount, near the same day, three months running: it asks once, and never turns a
 * line into a bill by itself.
 */
import { addDays, monthKey } from "./plaindate.ts";
import type { Rule, Schedule } from "./recurrence.ts";
import type { Transaction } from "./ledger.ts";
import type { DayCost } from "./plancosts.ts";

export type BillRepeat = "once" | "weekly" | "every-4-weeks" | "monthly" | "yearly";
export const BILL_REPEATS: ReadonlyArray<[BillRepeat, string]> = [["once", "Once"], ["weekly", "Weekly"], ["every-4-weeks", "Every 4 weeks"], ["monthly", "Monthly"], ["yearly", "Yearly"]];

export function repeatSchedule(repeat: BillRepeat, day: string): Schedule {
  switch (repeat) {
    case "once": return { type: "once", date: day };
    case "weekly": return { type: "every-n-days", anchor: day, interval: 7 };
    case "every-4-weeks": return { type: "every-n-days", anchor: day, interval: 28 };
    case "monthly": return { type: "monthly", day: Number(day.slice(8, 10)) };
    case "yearly": return { type: "yearly", month: Number(day.slice(5, 7)), day: Number(day.slice(8, 10)) };
  }
}

/**
 * The bill an expense that repeats becomes: from the day after this one (this one is already counted on its day),
 * on its real due days. Once is no bill.
 */
export function repeatRule(o: { id: string; name: string; amountMinor: number; day: string; repeat: BillRepeat; accountId: string; payTo?: string }): Rule | null {
  if (o.repeat === "once") return null;
  const what = o.name.trim().slice(0, 80), to = (o.payTo ?? "").trim().slice(0, 60);
  const name = to ? `${what} → ${to}` : what;
  return { id: o.id, kind: "expense", amountMinor: o.amountMinor, currency: "USD", accountId: o.accountId, schedule: repeatSchedule(o.repeat, o.day),
    certainty: "committed", name, category: what, effectiveFrom: addDays(o.day, 1) };
}

/** Slice 161: the account a repeating cost is paid from: a credit card stays on its card; debit, cash or none is checking. */
export function billAccountId(cardId: string | undefined, accounts: readonly { id: string; kind: string }[]): string {
  const chk = accounts.find((a) => a.kind === "checking")?.id ?? "chk";
  if (!cardId || cardId === "cash") return chk;
  if (cardId.endsWith(":debit")) return cardId.slice(0, -":debit".length);
  return accounts.some((a) => a.id === cardId) ? cardId : chk;
}

/** "Phone plan 03/24" and "PHONE PLAN" are the same thing. */
export const billKey = (name: string) => name.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 3).join(" ");

export interface BillQuestion { key: string; name: string; amountMinor: number; day: number; months: number; lastDate: string; accountId?: string; category?: string }

interface Seen { name: string; date: string; amountMinor: number; accountId?: string; category?: string }
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };
const prevMonth = (key: string) => { const [y, m] = key.split("-").map(Number) as [number, number]; return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };

/**
 * Lines that look like a monthly bill: one a month, three months running up to this month or last, amounts within
 * 20% of each other, days within 6 of each other. Nothing already a bill (or answered "Not a bill") is asked again.
 */
export function billQuestions(o: { transactions: readonly Transaction[]; dayCosts?: readonly DayCost[]; rules: readonly Rule[]; today: string }): BillQuestion[] {
  const seen = new Map<string, Seen[]>();
  const add = (s: Seen) => { const k = billKey(s.name); if (k.length < 3) return; (seen.get(k) ?? seen.set(k, []).get(k)!).push(s); };
  for (const t of o.transactions) {
    if (t.type !== "expense" || t.status === "projected" || t.date > o.today || !t.payee) continue;
    const amt = -t.postings.reduce((s, p) => s + p.amountMinor, 0);
    if (amt > 0) add({ name: t.payee, date: t.date, amountMinor: amt, accountId: t.postings[0]?.accountId, ...(t.category ? { category: t.category } : {}) });
  }
  for (const c of o.dayCosts ?? []) if (c.status === "spent" && c.day <= o.today && c.amountMinor > 0) add({ name: c.text, date: c.day, amountMinor: c.amountMinor });
  const known = new Set(o.rules.filter((r) => r.kind === "expense" && r.schedule.type !== "once").map((r) => billKey(r.name ?? "")));
  const now = monthKey(o.today), last = prevMonth(now);
  const out: BillQuestion[] = [];
  for (const [key, list] of seen) {
    if (known.has(key)) continue;
    const byMonth = new Map<string, Seen[]>();
    for (const s of list) (byMonth.get(monthKey(s.date)) ?? byMonth.set(monthKey(s.date), []).get(monthKey(s.date))!).push(s);
    const end = byMonth.has(now) ? now : byMonth.has(last) ? last : null;
    if (!end) continue;
    const months = [end, prevMonth(end), prevMonth(prevMonth(end))];
    if (!months.every((m) => byMonth.get(m)?.length === 1)) continue;
    const run = months.map((m) => byMonth.get(m)![0]!);
    const amts = run.map((s) => s.amountMinor), days = run.map((s) => Number(s.date.slice(8, 10)));
    const mid = median(amts);
    if (amts.some((a) => Math.abs(a - mid) > mid * 0.2) || Math.max(...days) - Math.min(...days) > 6) continue;
    const latest = run[0]!;
    out.push({ key, name: latest.name.trim(), amountMinor: mid, day: median(days), months: 3, lastDate: latest.date,
      ...(latest.accountId ? { accountId: latest.accountId } : {}), ...(latest.category ? { category: latest.category } : {}) });
  }
  return out.sort((a, b) => (a.lastDate < b.lastDate ? 1 : -1));
}

export const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
/** "Phone, about $45, near the 20th, 3 months running. Make it a monthly bill?" */
export const billQuestionText = (q: BillQuestion) =>
  `${q.name}, about $${Math.round(q.amountMinor / 100).toLocaleString("en-US")}, near the ${ordinal(q.day)}, ${q.months} months running. Make it a monthly bill?`;

/**
 * The answer, as a rule. Monthly bill: a bill from the day after the last one seen. Not a bill: a paused rule of the
 * same name, so it is never asked again and counts nothing (it shows paused in Commitments, where it can be removed).
 */
export function answerBill(q: BillQuestion, answer: "bill" | "not", fallbackAccountId: string): Rule {
  const base = { kind: "expense" as const, amountMinor: q.amountMinor, currency: "USD", accountId: q.accountId ?? fallbackAccountId, name: q.name, schedule: { type: "monthly" as const, day: q.day } };
  return answer === "bill"
    ? { ...base, id: `bill-${q.key.replace(/ /g, "-")}`, certainty: "committed", category: q.category ?? q.name, effectiveFrom: addDays(q.lastDate, 1) }
    : { ...base, id: `notbill-${q.key.replace(/ /g, "-")}`, certainty: "estimate", category: "not a bill", status: "paused" };
}
