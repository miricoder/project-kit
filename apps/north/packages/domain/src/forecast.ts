import { convert, type FxRate } from "./fx.ts";
import { balanceStarts, expenseOf, incomeOf, postingCounts, validate, type Account, type Transaction } from "./ledger.ts";
import { addDays, eachDay, monthBounds, monthKey, quarterBounds, quarterKey } from "./plaindate.ts";
import { occurrences, type Rule } from "./recurrence.ts";

export interface Scenario { name: string; disabledGroups?: string[]; overrides?: Record<string, number>; dailyLivingMinor?: number;
  /** Days away on a goal that carries its own living cost: daily living at home is not added on them. */
  livingAwayDays?: readonly string[] }
export interface ForecastInput {
  accounts: Account[]; transactions: Transaction[]; rules: Rule[]; currency: string;
  from: string; to: string; today: string; scenario: Scenario; rates: FxRate[]; offline?: boolean;
}
export interface DayRow {
  date: string; incomeMinor: number; expenseMinor: number; actualExpenseMinor: number; projectedExpenseMinor: number;
  actualIncomeMinor: number; projectedIncomeMinor: number; recurringMinor: number; oneTimeMinor: number; livingMinor: number;
  checkingEndMinor: number; debtEndMinor: number; netLiquidityEndMinor: number;
}
export interface PeriodRow {
  label: string; from: string; to: string; partial: boolean; days: number;
  incomeMinor: number; expenseMinor: number; actualExpenseMinor: number; projectedExpenseMinor: number;
  recurringMinor: number; oneTimeMinor: number; livingMinor: number; netMinor: number; costPerDayMinor: number; checkingEndMinor: number; debtEndMinor: number; netLiquidityEndMinor: number;
}
export interface ForecastResult {
  days: DayRow[]; months: PeriodRow[]; quarters: PeriodRow[];
  openingCheckingMinor: number; openingNetLiquidityMinor: number;
  totals: { incomeMinor: number; expenseMinor: number; netMinor: number; incomePerDayMinor: number; costPerDayMinor: number; surplusPerDayMinor: number; surplusPerHourMinor: number };
  reserveBreach: { accountId: string; date: string; reserveMinor: number } | null;
  fundingGap: { date: string; amountMinor: number; label: "funding gap" } | null;
  fx: Array<{ ruleId: string; rate: string; rateDate: string; source: string; stale: boolean; label: string }>;
  overdue: Array<{ ruleId: string; date: string; remainderMinor: number }>;
}

interface Flow { date: string; accountId: string; amountMinor: number; projected: boolean }

export function forecast(input: ForecastInput): ForecastResult {
  const { accounts, currency, from, to, today, scenario } = input;
  if (from > to) throw new Error("forecast range is empty");
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const balances = new Map(accounts.map((a) => [a.id, 0]));
  const flows: Flow[] = [];
  const actualByDay = new Map<string, { exp: number; inc: number }>();

  const starts = balanceStarts(input.transactions.filter((t) => t.date <= to));
  for (const t of input.transactions) {
    validate(t, byId);
    if (t.date < from) { for (const p of t.postings) if (postingCounts(t, p.accountId, starts)) balances.set(p.accountId, balances.get(p.accountId)! + p.amountMinor); continue; }
    if (t.date > to) continue;
    for (const p of t.postings) if (postingCounts(t, p.accountId, starts)) flows.push({ date: t.date, accountId: p.accountId, amountMinor: p.amountMinor, projected: false });
    const cur = actualByDay.get(t.date) ?? { exp: 0, inc: 0 };
    cur.exp += expenseOf(t); cur.inc += incomeOf(t);
    actualByDay.set(t.date, cur);
  }

  const fx: ForecastResult["fx"] = [];
  const overdue: ForecastResult["overdue"] = [];
  type Proj = { exp: number; inc: number; recurring: number; oneTime: number; living: number };
  const projByDay = new Map<string, Proj>();
  const addProj = (date: string, accountId: string, kind: "income" | "expense", amt: number, tag: "recurring" | "oneTime" | "living") => {
    if (amt === 0) return;
    flows.push({ date, accountId, amountMinor: kind === "income" ? amt : -amt, projected: true });
    const cur = projByDay.get(date) ?? { exp: 0, inc: 0, recurring: 0, oneTime: 0, living: 0 };
    if (kind === "income") cur.inc += amt; else { cur.exp += amt; cur[tag] += amt; }
    projByDay.set(date, cur);
  };
  const tomorrow = addDays(today, 1);
  const disabled = new Set(scenario.disabledGroups ?? []);

  for (const rule of input.rules) {
    if (rule.optionalGroup && disabled.has(rule.optionalGroup)) continue;
    const raw = scenario.overrides?.[rule.id] ?? rule.amountMinor;
    let amount = raw;
    if (rule.currency !== currency) {
      const c = convert({ minor: raw, currency: rule.currency }, currency, input.rates, { today, offline: input.offline });
      amount = c.money.minor;
      fx.push({ ruleId: rule.id, rate: c.rate, rateDate: c.rateDate, source: c.source, stale: c.stale, label: c.label });
    }
    const tag = rule.schedule.type === "once" ? "oneTime" : "recurring";
    for (const date of occurrences(rule, from, to)) {
      // Actual transactions matched to this commitment in the same month fulfil it.
      const [mFrom, mTo] = monthBounds(monthKey(date));
      const fulfilled = input.transactions
        .filter((t) => t.matchedCommitmentId === rule.id && t.date >= mFrom && t.date <= mTo)
        .reduce((s, t) => s + (rule.kind === "expense" ? expenseOf(t) : incomeOf(t)), 0);
      const remainder = Math.max(0, amount - fulfilled);
      if (remainder === 0) continue;
      if (date > today) addProj(date, rule.accountId, rule.kind, remainder, tag);
      else if (tomorrow <= to) { overdue.push({ ruleId: rule.id, date, remainderMinor: remainder }); addProj(tomorrow, rule.accountId, rule.kind, remainder, tag); }
    }
  }
  const living = scenario.dailyLivingMinor ?? 0;
  const livingAccount = accounts.find((a) => a.kind === "checking")?.id;
  const away = new Set(scenario.livingAwayDays ?? []);
  if (living && livingAccount) for (const d of eachDay(from, to)) if (d > today && !away.has(d)) addProj(d, livingAccount, "expense", living, "living");

  const checkingIds = accounts.filter((a) => a.kind === "checking").map((a) => a.id);
  const sumKind = (pred: (a: Account) => boolean) => accounts.filter(pred).reduce((s, a) => s + balances.get(a.id)!, 0);
  const openingCheckingMinor = sumKind((a) => a.kind === "checking");
  const openingNetLiquidityMinor = sumKind(() => true);

  const flowsByDay = new Map<string, Flow[]>();
  for (const f of flows) (flowsByDay.get(f.date) ?? flowsByDay.set(f.date, []).get(f.date)!).push(f);

  let reserveBreach: ForecastResult["reserveBreach"] = null;
  let gapDate: string | null = null, worst = 0;
  const days: DayRow[] = eachDay(from, to).map((date) => {
    for (const f of flowsByDay.get(date) ?? []) balances.set(f.accountId, balances.get(f.accountId)! + f.amountMinor);
    const a = actualByDay.get(date) ?? { exp: 0, inc: 0 };
    const p = projByDay.get(date) ?? { exp: 0, inc: 0, recurring: 0, oneTime: 0, living: 0 };
    const checking = checkingIds.reduce((s, id) => s + balances.get(id)!, 0);
    const card = sumKind((x) => x.kind === "card");
    for (const acc of accounts) if (!reserveBreach && acc.reserveMinor !== undefined && balances.get(acc.id)! < acc.reserveMinor)
      reserveBreach = { accountId: acc.id, date, reserveMinor: acc.reserveMinor };
    if (checking < 0) { gapDate ??= date; worst = Math.min(worst, checking); }
    return {
      date, incomeMinor: a.inc + p.inc, expenseMinor: a.exp + p.exp, actualExpenseMinor: a.exp, projectedExpenseMinor: p.exp,
      actualIncomeMinor: a.inc, projectedIncomeMinor: p.inc, recurringMinor: p.recurring, oneTimeMinor: p.oneTime, livingMinor: p.living,
      checkingEndMinor: checking,
      debtEndMinor: card === 0 ? 0 : -card, netLiquidityEndMinor: sumKind(() => true),
    };
  });

  const group = (keyOf: (d: string) => string, bounds: (k: string) => [string, string]): PeriodRow[] => {
    const out = new Map<string, DayRow[]>();
    for (const d of days) (out.get(keyOf(d.date)) ?? out.set(keyOf(d.date), []).get(keyOf(d.date))!).push(d);
    return [...out].map(([label, rows]) => {
      const [bFrom, bTo] = bounds(label);
      const s = (k: keyof DayRow) => rows.reduce((acc, r) => acc + (r[k] as number), 0);
      const last = rows.at(-1)!;
      return {
        label, from: rows[0]!.date, to: last.date, partial: rows[0]!.date !== bFrom || last.date !== bTo, days: rows.length,
        incomeMinor: s("incomeMinor"), expenseMinor: s("expenseMinor"), actualExpenseMinor: s("actualExpenseMinor"),
        projectedExpenseMinor: s("projectedExpenseMinor"), recurringMinor: s("recurringMinor"), oneTimeMinor: s("oneTimeMinor"),
        livingMinor: s("livingMinor"), netMinor: s("incomeMinor") - s("expenseMinor"),
        costPerDayMinor: Math.round(s("expenseMinor") / rows.length),
        checkingEndMinor: last.checkingEndMinor, debtEndMinor: last.debtEndMinor, netLiquidityEndMinor: last.netLiquidityEndMinor,
      };
    });
  };
  const incomeMinor = days.reduce((s, d) => s + d.incomeMinor, 0);
  const expenseMinor = days.reduce((s, d) => s + d.expenseMinor, 0);
  const n = days.length;
  const surplusPerDayMinor = Math.round((incomeMinor - expenseMinor) / n);
  return {
    days, months: group(monthKey, monthBounds), quarters: group(quarterKey, quarterBounds),
    openingCheckingMinor, openingNetLiquidityMinor,
    totals: {
      incomeMinor, expenseMinor, netMinor: incomeMinor - expenseMinor,
      incomePerDayMinor: Math.round(incomeMinor / n), costPerDayMinor: Math.round(expenseMinor / n),
      surplusPerDayMinor, surplusPerHourMinor: Math.round(surplusPerDayMinor / 24),
    },
    reserveBreach, fundingGap: gapDate ? { date: gapDate, amountMinor: -worst, label: "funding gap" } : null,
    fx, overdue,
  };
}
