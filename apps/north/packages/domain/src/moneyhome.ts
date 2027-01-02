/**
 * Slice 149 (PBI 54, owner's Money design, 2026-12-31): the Money home.
 *
 * - Net worth: every account's balance as one ring, with what is owed on cards as its own part.
 * - Found for you: NORTH reads the income already in the bank files and finds who pays, how often
 *   (weekly, every 2 weeks, twice a month, monthly) and what kind of income it likely is. It also sees a
 *   known income that changed amount, or that stopped arriving. The owner answers once; the answer is kept.
 * - Rates: every income per hour, day, week, month, quarter and year, and the total.
 * - Cards: an expense can name the card it was paid with. A card's balance is its last entered or imported
 *   balance plus the expenses paid with it since then (credit: owed goes up; debit: available goes down).
 *
 * Nothing here deletes or rewrites a record. Answers add or change one income rule or its label.
 */
import { incomeOf, type Account, type Transaction } from "./ledger.ts";
import { addDays, diffDays } from "./plaindate.ts";
import type { Rule, Schedule } from "./recurrence.ts";
import { STREAM_TYPES, takeHome, yearlyOf, type IncomeStream, type StreamType } from "./moneystory.ts";
import type { PlanItem } from "./plan.ts";

/** What NORTH keeps about the owner's answers on Money. Absent until the first answer. */
export interface MoneyAsk {
  /** The card the last expense was paid with: an account id, `<checking id>:debit`, or "cash". */
  lastCardId?: string;
  /** When a balance was last set here (ISO minute), per account: expenses after it move that balance. */
  balanceAt?: Record<string, string>;
  /** Keys of found-for-you questions already answered (yes or no): never asked again. */
  answered?: string[];
  /** Why an income stopped, per rule id. */
  stopReasons?: Record<string, StopReason>;
  /** Hours a week for an income's hourly rate, per rule id (40 when not set). */
  hours?: Record<string, number>;
  /** Slice 163: pairs of accounts answered "they're different" (`drop>keep`): never asked again. */
  notSame?: string[];
}
export const STOP_REASONS = ["Job ended", "Changed job", "Contract finished", "Other"] as const;
export type StopReason = (typeof STOP_REASONS)[number];

// ------------------------------------------------------------------ net worth

export interface WorthPart { id: string; name: string; kind: Account["kind"] | "owed"; minor: number }
export interface NetWorth { worthMinor: number; ownMinor: number; owedMinor: number; parts: WorthPart[] }

/** Every account in the main currency: what you own, then what you owe on cards as one part. */
export function netWorth(accounts: readonly Account[], balances: Readonly<Record<string, number>>, currency: string): NetWorth {
  const mine = accounts.filter((a) => a.currency === currency);
  const parts: WorthPart[] = mine.filter((a) => a.kind !== "card").map((a) => ({ id: a.id, name: a.name, kind: a.kind, minor: balances[a.id] ?? 0 }));
  const owedMinor = mine.filter((a) => a.kind === "card").reduce((s, a) => s + Math.max(0, -(balances[a.id] ?? 0)), 0);
  const ownMinor = parts.reduce((s, p) => s + p.minor, 0);
  const shown = parts.filter((p) => p.minor > 0);
  if (owedMinor > 0) shown.push({ id: "owed", name: "Cards owed", kind: "owed", minor: owedMinor });
  return { worthMinor: ownMinor - owedMinor, ownMinor, owedMinor, parts: shown };
}

// ------------------------------------------------------------------ cards on expenses

export type CardRef = string; // account id (credit), `<checking id>:debit`, or "cash"
export const CASH: CardRef = "cash";
/** The account an expense's card moves: a credit card itself, or the checking account behind a debit card. */
export const cardAccount = (ref: CardRef | undefined): string | null => (!ref || ref === CASH ? null : ref.endsWith(":debit") ? ref.slice(0, -6) : ref);

/**
 * How much each account moves for expenses paid with a card since its balance was last set or imported.
 * A cost counts when it is spent and dated after that point (`balanceAt` minute, else the latest record date).
 */
export function cardMoves(o: { items: readonly PlanItem[]; asOf: Readonly<Record<string, string | null>>; balanceAt?: Readonly<Record<string, string>>; accounts: readonly Account[] }): Record<string, number> {
  const out: Record<string, number> = {};
  const kind = new Map(o.accounts.map((a) => [a.id, a.kind]));
  for (const it of o.items) for (const c of it.costs ?? []) {
    const acct = cardAccount(c.cardId);
    if (!acct || c.status !== "spent" || !kind.has(acct)) continue;
    const day = (c as { day?: string }).day ?? c.at.slice(0, 10);
    const at = o.balanceAt?.[acct];
    // Both are UTC minutes from the device clock: an expense entered after the balance moves it.
    const after = at ? c.at.slice(0, 16) > at.slice(0, 16) : !o.asOf[acct] || day > o.asOf[acct]!;
    if (!after) continue;
    out[acct] = (out[acct] ?? 0) - c.amountMinor;
  }
  return out;
}
export const withCardMoves = (balances: Readonly<Record<string, number>>, moves: Readonly<Record<string, number>>): Record<string, number> => {
  const out = { ...balances };
  for (const [k, v] of Object.entries(moves)) out[k] = (out[k] ?? 0) + v;
  return out;
};
/** A balance set here: an opening-balance record dated today. Owed on a credit card is stored as a negative balance. */
export function balanceRecord(a: Pick<Account, "id" | "kind">, minor: number, today: string): Transaction {
  const amt = Math.abs(Math.round(minor));
  return { id: `bal-${a.id}-${today}`, type: "opening-balance", date: today, payee: "Balance set in Money", status: "actual",
    postings: [{ accountId: a.id, amountMinor: a.kind === "card" ? -amt : Math.round(minor) }] };
}

/**
 * Slice 162: one balance per account. Every place that sets a balance (Money → Update balances, Accounts, a card)
 * writes the same record: today's balance for that account, replacing any other set today, and notes when.
 */
export function setBalances<T extends Pick<Transaction, "id">>(accounts: readonly Pick<Account, "id" | "kind">[], transactions: readonly T[],
  values: Record<string, number>, today: string, at: string, balanceAt: Record<string, string> = {}): { transactions: (T | Transaction)[]; balanceAt: Record<string, string> } {
  const accts = accounts.filter((a) => Number.isFinite(values[a.id]));
  const ids = new Set(accts.map((a) => `bal-${a.id}-${today}`));
  return { transactions: [...transactions.filter((t) => !ids.has(t.id)), ...accts.map((a) => balanceRecord(a, values[a.id]!, today))],
    balanceAt: { ...balanceAt, ...Object.fromEntries(accts.map((a) => [a.id, at])) } };
}

// ------------------------------------------------------------------ rates

export const HOME_UNITS = ["hour", "day", "week", "month", "quarter", "year"] as const;
export type HomeUnit = (typeof HOME_UNITS)[number];
const PER: Record<Exclude<HomeUnit, "hour">, number> = { day: 365, week: 52, month: 12, quarter: 4, year: 1 };
/** One year's amount per unit. An hour is the year over (hours a week × 52). */
export function perUnit(yearMinor: number, unit: HomeUnit, hoursPerWeek = 40): number {
  return unit === "hour" ? yearMinor / (Math.max(1, hoursPerWeek) * 52) : yearMinor / PER[unit];
}

export type Cadence = "week" | "2 weeks" | "twice a month" | "month" | "year";
export const CADENCES: readonly Cadence[] = ["week", "2 weeks", "twice a month", "month", "year"];
export function cadenceOf(s: Schedule): Cadence | null {
  if (s.type === "every-n-days") return s.interval === 7 ? "week" : s.interval === 14 ? "2 weeks" : null;
  if (s.type === "monthly") return s.day2 ? "twice a month" : "month";
  if (s.type === "yearly") return "year";
  return null;
}
/** A schedule for a cadence, starting from a date that is a pay day. */
export function scheduleFor(c: Cadence, payDay: string, prev?: Schedule): Schedule {
  const d = Number(payDay.slice(8, 10));
  switch (c) {
    case "week": return { type: "every-n-days", anchor: payDay, interval: 7 };
    case "2 weeks": return { type: "every-n-days", anchor: payDay, interval: 14 };
    case "twice a month": {
      if (prev?.type === "monthly" && prev.day2) return prev;
      const a = d <= 15 ? d : d - 15, b = Math.min(31, a + 15);
      return { type: "monthly", day: a, day2: b };
    }
    case "month": return { type: "monthly", day: d };
    case "year": return { type: "yearly", month: Number(payDay.slice(5, 7)), day: d };
  }
}

export interface IncomeRow {
  ruleId: string; name: string; type: StreamType | null; currency: string;
  /** What reaches the account each pay. */
  payMinor: number; cadence: Cadence | null; yearMinor: number; hoursPerWeek: number;
  start?: string; end?: string; stopReason?: StopReason;
  state: "running" | "stops" | "stopped" | "not yet"; beforeTax?: { amountMinor: number; setAsidePct: number };
  found: boolean;
}

/** Every repeating income, running or not, newest first among the same state. Totals count only those running today. */
export function incomeRows(rules: readonly Rule[], streams: readonly IncomeStream[], ask: MoneyAsk | undefined, today: string): { rows: IncomeRow[]; runningYearMinor: number } {
  const rows = rules.filter((r) => r.kind === "income" && r.schedule.type !== "once" && r.relation !== "refund").map((r): IncomeRow => {
    const meta = streams.find((s) => s.ruleId === r.id);
    const e = meta?.entered;
    const state: IncomeRow["state"] = r.status === "paused" || (r.effectiveTo && r.effectiveTo < today) ? "stopped"
      : r.effectiveFrom && r.effectiveFrom > today ? "not yet" : r.effectiveTo ? "stops" : "running";
    return { ruleId: r.id, name: r.name ?? "Income", type: meta?.type ?? null, currency: r.currency, payMinor: r.amountMinor, cadence: cadenceOf(r.schedule),
      yearMinor: yearlyOf(r), hoursPerWeek: ask?.hours?.[r.id] ?? (e?.per === "hour" ? e.hoursPerWeek ?? 40 : 40),
      ...(r.effectiveFrom ? { start: r.effectiveFrom } : {}), ...(r.effectiveTo ? { end: r.effectiveTo } : {}),
      ...(ask?.stopReasons?.[r.id] ? { stopReason: ask.stopReasons[r.id] } : {}), state,
      ...(e?.tax === "before" ? { beforeTax: { amountMinor: e.amountMinor, setAsidePct: e.setAsidePct ?? 25 } } : {}),
      found: r.id.startsWith("inc:found-") };
  });
  const order = { running: 0, stops: 1, "not yet": 2, stopped: 3 } as const;
  rows.sort((a, b) => order[a.state] - order[b.state] || b.yearMinor - a.yearMinor);
  return { rows, runningYearMinor: rows.filter((x) => x.state === "running" || x.state === "stops").reduce((s, x) => s + x.yearMinor, 0) };
}

/** Change one income: pay, how often, type, start, stop. Returns the new rules and labels; nothing else moves. */
export function editIncome(o: { rules: readonly Rule[]; streams: readonly IncomeStream[]; ruleId: string; today: string;
  patch: { payMinor?: number; cadence?: Cadence; type?: StreamType; start?: string | null; end?: string | null } }): { rules: Rule[]; streams: IncomeStream[] } {
  const r = o.rules.find((x) => x.id === o.ruleId);
  if (!r) throw new Error("That income is no longer here");
  const p = o.patch;
  if (p.payMinor !== undefined && (!Number.isSafeInteger(p.payMinor) || p.payMinor <= 0)) throw new Error("Enter an amount above zero");
  const start = p.start === undefined ? r.effectiveFrom : p.start ?? undefined;
  const end = p.end === undefined ? r.effectiveTo : p.end ?? undefined;
  if (start && end && end < start) throw new Error("The stop date is before the start");
  const anchor = r.schedule.type === "every-n-days" ? r.schedule.anchor : start ?? o.today;
  const next: Rule = { ...r, ...(p.payMinor !== undefined ? { amountMinor: p.payMinor } : {}),
    ...(p.cadence && p.cadence !== cadenceOf(r.schedule) ? { schedule: scheduleFor(p.cadence, anchor, r.schedule) } : {}) };
  if (start) next.effectiveFrom = start; else delete next.effectiveFrom;
  if (end) next.effectiveTo = end; else delete next.effectiveTo;
  let streams = [...o.streams];
  const meta = streams.find((s) => s.ruleId === r.id);
  // An amount typed here is what reaches the account, so a before-tax entry no longer describes it.
  if (meta?.entered && p.payMinor !== undefined && p.payMinor !== r.amountMinor) streams = streams.map((s) => (s.ruleId === r.id ? (({ entered: _e, ...rest }) => rest)(s) : s));
  if (p.type) streams = meta ? streams.map((s) => (s.ruleId === r.id ? { ...s, type: p.type! } : s)) : [...streams, { id: `stream-${r.id}`, ruleId: r.id, type: p.type }];
  return { rules: o.rules.map((x) => (x.id === r.id ? next : x)), streams };
}

// ------------------------------------------------------------------ found for you

export interface IncomeFind {
  key: string; kind: "new" | "change" | "stop"; title: string; why: string;
  ruleId?: string; payMinor?: number; date?: string;
  rule?: Rule; type?: StreamType;
}
const NOISE = new Set(["dir", "dep", "direct", "deposit", "ach", "ppd", "web", "id", "ref", "trn", "credit", "from", "payment", "des", "indn", "co", "pmt", "transfer", "xfer", "online", "the"]);
/** A payer's name with dates, numbers and bank words taken out, so the same payer always gives the same key. */
export function payerKey(payee: string | undefined): string {
  return (payee ?? "").toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !NOISE.has(w)).slice(0, 3).join(" ");
}
const tidy = (s: string) => s.replace(/[#*]+|\b\d[\d-/]*\b/g, " ").replace(/\s+/g, " ").trim().slice(0, 40).split(" ")
  .filter((w, i, all) => !NOISE.has(w.toLowerCase()) || all.length === 1)
  .map((w) => (/^(LLC|INC|LTD|CO|LP)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(" ");
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2]! : Math.round((s[s.length / 2 - 1]! + s[s.length / 2]!) / 2); };
const near = (a: number, b: number, pct: number) => Math.abs(a - b) <= Math.abs(b) * pct;
const usd = (m: number) => `$${Math.round(m / 100).toLocaleString("en-US")}`;
const DAYS: Record<Cadence, number> = { week: 7, "2 weeks": 14, "twice a month": 15, month: 30, year: 365 };

/** How often pays come, from the days between them: about 7, 14, 15 (twice a month) or 30. */
export function cadenceFromDates(dates: readonly string[]): Cadence | null {
  if (dates.length < 3) return null;
  const gaps = dates.slice(1).map((d, i) => diffDays(d, dates[i]!));
  if (gaps.every((g) => g >= 6 && g <= 8)) return "week";
  if (gaps.every((g) => g >= 13 && g <= 15) && Math.max(...gaps) - Math.min(...gaps) <= 1) return "2 weeks";
  if (gaps.every((g) => g >= 12 && g <= 19)) return "twice a month";
  if (gaps.every((g) => g >= 27 && g <= 34)) return "month";
  return null;
}
/** The likely kind of income from the bank's words and how it comes. Only a guess; the owner can change it. */
export function guessType(payee: string, cadence: Cadence, dates: readonly string[]): StreamType {
  const p = payee.toLowerCase();
  if (/payroll|salary|dir dep|direct dep|wages|adp|gusto|paychex/.test(p)) return "W-2";
  if (cadence === "month" && /zelle|venmo|cash app|cashapp/.test(p) && dates.every((d) => Number(d.slice(8, 10)) <= 5)) return "Rental";
  if (/stripe|paypal|square|upwork|fiverr|\bllc\b|\binc\b|corp|consult/.test(p)) return "1099";
  return "Other";
}

interface Group { key: string; payee: string; rows: Array<{ date: string; minor: number; accountId: string }> }
function payGroups(txns: readonly Transaction[], today: string): Group[] {
  const by = new Map<string, Group>();
  for (const t of txns) {
    if (t.status === "projected" || t.date > today) continue;
    const m = incomeOf(t);
    if (m <= 0) continue;
    const key = payerKey(t.payee);
    if (!key) continue;
    const g = by.get(key) ?? by.set(key, { key, payee: t.payee ?? key, rows: [] }).get(key)!;
    g.rows.push({ date: t.date, minor: m, accountId: t.postings.find((p) => p.amountMinor > 0)?.accountId ?? t.postings[0]!.accountId });
    g.payee = t.payee ?? g.payee;
  }
  for (const g of by.values()) g.rows.sort((a, b) => a.date.localeCompare(b.date));
  return [...by.values()];
}
/** Whether an income rule is this payer: a shared word in the name, or the same amount and rhythm. */
function matches(r: Rule, g: Group, cadence: Cadence | null, pay: number): boolean {
  const words = new Set(payerKey(r.name).split(" ").filter((w) => w.length >= 3));
  if (g.key.split(" ").some((w) => words.has(w))) return true;
  return cadence !== null && cadenceOf(r.schedule) === cadence && near(pay, r.amountMinor, 0.1);
}

/** Questions NORTH has about income in the bank files, not yet answered. */
export function findIncome(o: { transactions: readonly Transaction[]; rules: readonly Rule[]; streams: readonly IncomeStream[]; answered?: readonly string[]; today: string }): IncomeFind[] {
  const done = new Set(o.answered ?? []);
  const incomeRules = o.rules.filter((r) => r.kind === "income" && r.schedule.type !== "once" && r.relation !== "refund");
  const out: IncomeFind[] = [];
  for (const g of payGroups(o.transactions, o.today)) {
    const last = g.rows.slice(-6);
    const pay = median(last.map((x) => x.minor));
    const steady = last.filter((x) => near(x.minor, pay, 0.1));
    const cadence = cadenceFromDates(steady.map((x) => x.date));
    const rule = incomeRules.find((r) => matches(r, g, cadence, pay));
    if (rule) {
      const meta = o.streams.find((s) => s.ruleId === rule.id);
      const known = [rule.amountMinor, ...(meta?.entered ? [meta.entered.amountMinor, takeHome(meta.entered)] : [])];
      const [a, b] = g.rows.slice(-2);
      const running = rule.status !== "paused" && (!rule.effectiveTo || rule.effectiveTo >= o.today);
      if (a && b && running && near(a.minor, b.minor, 0.05) && known.every((k) => !near(b.minor, k, 0.05))) {
        const key = `change:${rule.id}:${b.minor}`;
        if (!done.has(key)) out.push({ key, kind: "change", ruleId: rule.id, payMinor: b.minor, date: a.date,
          title: `${rule.name ?? "An income"} now pays ${usd(b.minor)}`, why: `The last 2 payments (${a.date} and ${b.date}) were ${usd(b.minor)}, not ${usd(rule.amountMinor)}. Update it from ${a.date}?` });
      }
      const c = cadenceOf(rule.schedule);
      const lastDate = g.rows[g.rows.length - 1]!.date;
      if (c && running && diffDays(o.today, lastDate) > DAYS[c] * 2 + 3 && (!rule.effectiveFrom || rule.effectiveFrom <= lastDate)) {
        const key = `stop:${rule.id}:${lastDate}`;
        if (!done.has(key)) out.push({ key, kind: "stop", ruleId: rule.id, date: lastDate,
          title: `${rule.name ?? "An income"} hasn't come since ${lastDate}`, why: `It usually comes every ${c}; the last 2 expected pays are missing. Did it stop on ${lastDate}?` });
      }
      continue;
    }
    if (!cadence || steady.length < 3) continue;
    const key = `new:${g.key}`;
    if (done.has(key)) continue;
    const dates = steady.map((x) => x.date), lastPay = dates[dates.length - 1]!;
    const type = guessType(g.payee, cadence, dates);
    let schedule = scheduleFor(cadence, lastPay);
    if (cadence === "twice a month") {
      const ds = dates.slice(-4).map((d) => Number(d.slice(8, 10)));
      schedule = { type: "monthly", day: Math.min(...ds), day2: Math.max(...ds) };
    }
    const name = tidy(g.payee) || "Income";
    const found: Rule = { id: `inc:found-${g.key.replace(/\s+/g, "-")}`, kind: "income", amountMinor: pay, currency: "USD", accountId: steady[steady.length - 1]!.accountId,
      schedule, certainty: "estimate", category: "income", name, effectiveFrom: dates[0]! };
    out.push({ key, kind: "new", rule: found, type, payMinor: pay,
      title: `${usd(pay)} every ${cadence === "twice a month" ? "half month" : cadence}, ${steady.length} times`,
      why: `"${g.payee}" paid ${dates.slice(-3).join(", ")}. Looks like ${type === "Other" ? "income" : `${type} income`}, paid ${cadence === "twice a month" ? "twice a month" : `every ${cadence}`}. Add it?` });
  }
  return out;
}

/** Saying yes to a question: the rules and labels after it. Saying no only records the key. */
export function acceptFind(f: IncomeFind, o: { rules: readonly Rule[]; streams: readonly IncomeStream[]; currency: string; today: string }): { rules: Rule[]; streams: IncomeStream[] } {
  if (f.kind === "new" && f.rule) {
    if (o.rules.some((r) => r.id === f.rule!.id)) return { rules: [...o.rules], streams: [...o.streams] };
    const rule = { ...f.rule, currency: o.currency };
    return { rules: [...o.rules, rule], streams: [...o.streams, { id: `stream-${rule.id}`, ruleId: rule.id, type: f.type && (STREAM_TYPES as readonly string[]).includes(f.type) ? f.type : "Other" }] };
  }
  if (f.kind === "change" && f.ruleId && f.payMinor) return editIncome({ rules: o.rules, streams: o.streams, ruleId: f.ruleId, today: o.today, patch: { payMinor: f.payMinor } });
  if (f.kind === "stop" && f.ruleId && f.date) return editIncome({ rules: o.rules, streams: o.streams, ruleId: f.ruleId, today: o.today, patch: { end: f.date } });
  return { rules: [...o.rules], streams: [...o.streams] };
}

// ------------------------------------------------------------------ net worth ahead

export interface WorthTry { addMinor: number; cutMinor: number; goal?: { minor: number; inMonths: number } }
/** Net worth at the end of each of the next 12 months: today, plus what is kept each month, less a goal's cost. */
export function worthAhead(worthMinor: number, inMonthMinor: number, outMonthMinor: number, t: WorthTry): number[] {
  const kept = inMonthMinor - outMonthMinor + t.addMinor + t.cutMinor;
  return Array.from({ length: 13 }, (_, m) => worthMinor + kept * m - (t.goal && t.goal.minor > 0 && m >= Math.max(1, t.goal.inMonths) ? t.goal.minor : 0));
}

/** The day `n` months from today (for a goal's month). */
export const monthsAhead = (today: string, n: number) => addDays(today, Math.round(n * 30.44));
