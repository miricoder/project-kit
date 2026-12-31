import {
  addDays, applyBorderCounts, diffDays, forecast, windowPresence, journeyPresence, maxStay, monthKey, remainingDays, schengen, snapshot, stayPaidByTransactions, tripCosts, tripPresence, tripRules, windowRules,
  usedOn, presenceSet, reconcile, goalRules, awayDays, pricedItems, spanLastDay, ENGINE_VERSION, type Reconciliation, type ForecastResult, type Presence, type Rule, type Scenario, type MoneyInput,
  withWindowCosts, plannedPaymentTxns, moneyCalm, balanceAsOf, cardMoves, withCardMoves,
} from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { monthName, prettyDate } from "./time.ts";
import { usd0 } from "./fmt.ts";

export interface ScenarioDef { id: string; name: string; scenario: Scenario }

export function scenarios(ws: Workspace): ScenarioDef[] {
  const optional = [...new Set([...ws.trips.filter((t) => t.optional).map((t) => t.id),
    ...ws.rules.filter((r) => r.certainty === "optional" && r.optionalGroup).map((r) => r.optionalGroup!)])];
  return [
    { id: "base", name: "Current plan", scenario: { name: "Current plan", dailyLivingMinor: ws.livingPerDayMinor } },
    { id: "lean", name: "Lean living (−25%/day)", scenario: { name: "Lean living", dailyLivingMinor: Math.round(ws.livingPerDayMinor * 0.75) } },
    { id: "no-optional", name: "Skip optional items", scenario: { name: "Skip optional items", dailyLivingMinor: ws.livingPerDayMinor, disabledGroups: optional } },
  ];
}

/**
 * The one reconciliation result every view uses (forecast, Today, trips, import). Cached per
 * workspace version so screens never disagree about what is counted.
 */
const recCache = new WeakMap<object, Reconciliation>();
export function reconciliation(ws: Workspace): Reconciliation {
  const key = ws.rules as object;
  const hit = recCache.get(key);
  if (hit && (hit as Reconciliation & { trips?: unknown }).trips === ws.trips) return hit;
  const r = Object.assign(reconcile(ws.rules, ws.trips), { trips: ws.trips });
  recCache.set(key, r);
  return r;
}

export function allRules(ws: Workspace): Rule[] {
  const chk = ws.accounts.find((a) => a.kind === "checking")?.id ?? "chk";
  const paid = new Set(reconciliation(ws).paidBy.keys());   // stays/flights carried by a linked payment are counted once, as that payment
  for (const id of stayPaidByTransactions(ws.trips, ws.transactions).keys()) paid.add(id);   // slice 144: or by real payments that add up to it
  // Goals in the plan add their costs; a line the linked trip already prices (flights, stays) is not added again.
  const priced = pricedItems(ws.trips);
  const goals = (ws.goals ?? []).flatMap((g) => goalRules(g, chk, {
    flight: !!g.tripId && priced.some((i) => i.tripId === g.tripId && i.kind === "fare"),
    hotel: !!g.tripId && priced.some((i) => i.tripId === g.tripId && i.kind === "lodging"),
  }));
  // Slice 70: approved window budgets add what is left to pay.
  const wins = (ws.windows ?? []).flatMap((w) => windowRules(w, chk, ws.currency));
  return [...ws.rules, ...ws.trips.filter((t) => t.status !== "cancelled").flatMap((t) => tripRules(t, chk, paid)), ...goals, ...wins];
}

/** Every stay. With `today`, window days in the area are added too. Slice 148: border counts then set the count. */
export function allPresence(ws: Workspace, opts: { includeOptional?: boolean; today?: string } = {}): Presence[] {
  const own = [...ws.presence, ...ws.trips.flatMap((t) => tripPresence(t, opts)), ...journeyPresence(ws.trips, opts), ...(opts.today ? windowPresence(ws.windows ?? [], opts.today) : [])];
  return ws.borderCounts?.length ? applyBorderCounts(own, ws.borderCounts).presence : own;
}

export function runForecast(ws: Workspace, today: string, horizonDays: number, s: Scenario, from = today): ForecastResult {
  return forecast({
    // Slice 130: a planned card payment counts like a bill on its date (checking down, owed down) until it is paid.
    accounts: ws.accounts, transactions: ws.cardPayments?.length ? [...ws.transactions, ...plannedPaymentTxns(ws.cardPayments, ws.accounts, from)] : ws.transactions, rules: allRules(ws), currency: ws.currency,
    from, to: addDays(today, horizonDays), today, scenario: { ...s, livingAwayDays: awayDays(ws.goals ?? []) }, rates: [],
  });
}

export interface TimelineItem { date: string; kind: "flight" | "lodging" | "money"; title: string; detail: string; amountMinor?: number; status: string; confirmation?: string }

export function timeline(ws: Workspace, from: string, to: string): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const t of ws.trips) {
    if (t.status === "cancelled") continue;
    const status = t.optional ? "optional" : t.status === "booked" ? "committed" : "estimate";
    for (const l of t.legs) if (l.date >= from && l.date <= to)
      items.push({ date: l.date, kind: "flight", title: l.label ?? "Travel", detail: t.name, amountMinor: tripCosts({ ...t, stays: [], legs: [l] })[0]?.amountMinor, status });
    for (const s of t.stays) if (s.checkIn >= from && s.checkIn <= to)
      items.push({ date: s.checkIn, kind: "lodging", title: `Stay · ${s.city}`, detail: `${diffDays(s.checkOut, s.checkIn)} nights to ${prettyDate(s.checkOut)}`, amountMinor: diffDays(s.checkOut, s.checkIn) * s.nightlyMinor, status, ...(s.confirmation ? { confirmation: s.confirmation } : {}) });
  }
  for (const r of ws.rules) if (r.schedule.type === "once" && r.schedule.date >= from && r.schedule.date <= to)
    items.push({ date: r.schedule.date, kind: "money", title: r.name ?? "One-time", detail: r.category ?? "", amountMinor: r.amountMinor, status: r.certainty });
  return items.sort((a, b) => (a.date < b.date ? -1 : 1));
}

export interface Story {
  today: string; horizonDays: number; endDate: string;
  checking: number; cash: number; debt: number; netLiquidity: number;
  projectedNet: number; projectedEndLiquidity: number; dailySpend: number;
  reserveBreach: ForecastResult["reserveBreach"]; fundingGap: ForecastResult["fundingGap"];
  headline: string; sentence: string; tone: "ok" | "warn" | "danger";
  nextMove: { title: string; detail: string };
  nextTrip: TimelineItem | null;
  schengenRemaining: number; schengenLowest: { remaining: number; date: string } | null; schengenFlags: number;
  scenarioResults: Array<{ id: string; name: string; net: number; end: number; breach: string | null }>;
  runway: Array<{ date: string; checking: number }>;
  reserve: number; base: ForecastResult;
  formulas: Record<string, { formula: string; sources: string[] }>;
}

export function story(ws: Workspace, today: string, horizonDays = 182): Story {
  const snap = snapshot(ws.accounts, ws.transactions.filter((t) => t.date <= today), ws.currency);
  const defs = scenarios(ws);
  const results = defs.map((d) => ({ d, f: runForecast(ws, today, horizonDays, d.scenario, addDays(today, 1)) }));
  const base = results[0]!.f;
  const endDate = addDays(today, horizonDays);
  const reserve = ws.accounts.filter((a) => a.kind === "checking").reduce((s, a) => s + (a.reserveMinor ?? 0), 0);
  const next30 = runForecast(ws, today, 30, defs[0]!.scenario, addDays(today, 1));

  const presence = allPresence(ws);
  const sch = schengen(presence, { from: today, to: endDate });
  const set = presenceSet(presence);
  let lowest: Story["schengenLowest"] = null;
  for (let i = 0; i <= horizonDays; i++) {
    const d = addDays(today, i);
    const rem = Math.max(0, 90 - usedOn(set, d));
    if (!lowest || rem < lowest.remaining) lowest = { remaining: rem, date: d };
  }

  let tone: Story["tone"] = "ok", headline: string, sentence: string;
  const endMonth = monthName(monthKey(endDate));
  if (base.fundingGap) {
    tone = "danger";
    headline = `Funding gap of ${usd0(base.fundingGap.amountMinor)} in ${monthName(monthKey(base.fundingGap.date))}.`;
    sentence = `Checking would run short on ${prettyDate(base.fundingGap.date, true)} on the current plan. This is a planning gap, not a real bank balance.`;
  } else if (base.reserveBreach) {
    tone = "warn";
    headline = `You’re on track — ${monthName(monthKey(base.reserveBreach.date))} needs attention.`;
    sentence = snap.checkingMinor < reserve
      ? `Checking is ${usd0(snap.checkingMinor)} today, already below your ${usd0(reserve)} reserve.`
      : `Checking stays positive, but dips below your ${usd0(reserve)} reserve on ${prettyDate(base.reserveBreach.date, true)}.`;
  } else {
    headline = base.totals.netMinor >= 0 ? `On track — ${usd0(base.totals.netMinor, true)} by ${endMonth}.` : `Spending exceeds income by ${usd0(-base.totals.netMinor)} through ${endMonth}.`;
    sentence = `Checking holds above the reserve through ${prettyDate(endDate, true)} on the current plan.`;
    if (base.totals.netMinor < 0) tone = "warn";
  }

  // Deterministic next move: the smallest change in this list that clears the earliest problem.
  let nextMove = { title: "Keep the plan", detail: "No reserve breach or funding gap in the horizon. Review optional trips before booking." };
  const problem = base.fundingGap?.date ?? base.reserveBreach?.date;
  if (problem) {
    const skip = results.find((r) => r.d.id === "no-optional")!.f;
    const lean = results.find((r) => r.d.id === "lean")!.f;
    const fixedBy = (f: ForecastResult) => !f.fundingGap && !f.reserveBreach;
    const optionalTrip = ws.trips.find((t) => t.optional);
    if (optionalTrip && fixedBy(skip)) nextMove = { title: `Defer “${optionalTrip.name}”`, detail: `Skipping it keeps checking above the reserve through ${prettyDate(endDate)} (saves ${usd0(base.totals.expenseMinor - skip.totals.expenseMinor)}).` };
    else if (fixedBy(lean)) nextMove = { title: "Trim daily living by 25%", detail: `About ${usd0(ws.livingPerDayMinor - Math.round(ws.livingPerDayMinor * 0.75))}/day less keeps the reserve intact.` };
    else {
      const minChecking = Math.min(...base.days.map((d) => d.checkingEndMinor));
      const shortfall = reserve - minChecking;
      const days = Math.max(1, diffDays(problem, today));
      nextMove = { title: `Free up ${usd0(shortfall)} before ${prettyDate(problem)}`, detail: `That is about ${usd0(Math.ceil(shortfall / days))}/day until then, or move a one-time cost later.` };
    }
  }

  const tl = timeline(ws, today, addDays(today, 365)).filter((i) => i.kind !== "money");
  const formulas: Story["formulas"] = {
    checking: { formula: "Sum of checking postings up to today", sources: ws.accounts.filter((a) => a.kind === "checking").map((a) => a.name) },
    debt: { formula: "Card balance owed (purchases − payments − refunds)", sources: ws.accounts.filter((a) => a.kind === "card").map((a) => a.name) },
    netLiquidity: { formula: "Checking + cash + savings − card debt. Not net worth: other assets and liabilities are not included.", sources: ws.accounts.map((a) => a.name) },
    projected: { formula: `Income − expenses from ${prettyDate(addDays(today, 1))} to ${prettyDate(endDate)}: recurring rules, one-time costs, trip costs and daily living (${usd0(ws.livingPerDayMinor)}/day, estimate). Engine ${ENGINE_VERSION}.`, sources: [`${ws.rules.length} rules`, `${ws.trips.length} trips`] },
    daily: { formula: "Average expense per calendar day over the next 30 days, including days with no spending.", sources: ["forecast, next 30 days"] },
    schengen: { formula: "90 − distinct Schengen presence days in the 180-day window ending today (entry and exit days count). Planning aid, not legal advice.", sources: [`${presence.length} presence intervals`] },
  };

  return {
    today, horizonDays, endDate,
    checking: snap.checkingMinor, cash: snap.cashMinor, debt: snap.debtMinor, netLiquidity: snap.netLiquidityMinor,
    projectedNet: base.totals.netMinor, projectedEndLiquidity: base.days.at(-1)?.netLiquidityEndMinor ?? snap.netLiquidityMinor,
    dailySpend: next30.totals.costPerDayMinor,
    reserveBreach: base.reserveBreach, fundingGap: base.fundingGap, headline, sentence, tone, nextMove,
    nextTrip: tl[0] ?? null,
    schengenRemaining: remainingDays(presence, today), schengenLowest: lowest, schengenFlags: sch.flags.length,
    scenarioResults: results.map(({ d, f }) => ({ id: d.id, name: d.name, net: f.totals.netMinor, end: f.days.at(-1)?.checkingEndMinor ?? 0, breach: f.fundingGap?.date ?? f.reserveBreach?.date ?? null })),
    runway: base.days.filter((_, i) => i % 3 === 0 || i === base.days.length - 1).map((d) => ({ date: d.date, checking: d.checkingEndMinor })),
    reserve, base, formulas,
  };
}

export const maxStayToday = (ws: Workspace, today: string): number => maxStay(allPresence(ws), today);

/** Slice 80: everything the Compass money story counts, from the same rules the forecast uses. */
export function moneyInput(ws: Workspace, today: string): MoneyInput {
  const tripNames: Record<string, string> = {};
  for (const t of ws.trips) tripNames[t.id] = t.name;
  for (const g of ws.goals ?? []) if (g.tripId && !tripNames[g.tripId]) tripNames[g.tripId] = g.name;
  return { rules: allRules(ws),
    transactions: ws.transactions, currency: ws.currency, today, livingPerDayMinor: ws.livingPerDayMinor, awayDays: awayDays(ws.goals ?? []), tripNames,
    plans: withWindowCosts(ws.planItems ?? [], ws.windows, ws.dayCosts), // fix 2026-12-24: rest-window costs count too
    spans: (ws.windows ?? []).filter((w) => w.level === "span").map((w) => ({ from: w.start.slice(0, 10), to: spanLastDay(w), title: w.title, budgeted: !!(w.budget?.on && w.budget.approvedAt && !w.closed) })) };
}

/**
 * Slice 134: what a what-if path leads to, from the same forecast and Safe to spend as Money: checking at the end
 * of `date` and Safe to spend today. `ws` already has the path written in (applyPath); nothing is saved.
 */
export function whatIfMeasure(ws: Workspace, today: string, date: string): { cashMinor: number; safePerDayMinor: number | null } {
  const to = date < today ? today : date;
  const f = runForecast(ws, today, Math.max(1, diffDays(to, today)), scenarios(ws)[0]!.scenario, today);
  const row = f.days.find((d) => d.date === to) ?? f.days[f.days.length - 1]!;
  const c = moneyCalm({ input: moneyInput(ws, today), accounts: ws.accounts, payments: ws.cardPayments ?? [], limit: ws.dayBudget });
  return { cashMinor: row.checkingEndMinor, safePerDayMinor: c.safe.state === "ok" ? c.safe.perDayMinor : null };
}

/**
 * Slice 149: each account's balance today, from the real records (never projected or future ones), plus the
 * expenses paid with a card since that balance was set or imported. `asOf` is each account's latest record date.
 */
export function moneyBalances(ws: Workspace, today: string): { balances: Record<string, number>; asOf: Record<string, string | null>; moves: Record<string, number> } {
  const known = new Set(ws.accounts.map((a) => a.id));
  const actual = ws.transactions.filter((t) => t.status !== "projected" && t.date <= today && t.postings.every((p) => known.has(p.accountId)));
  const base = snapshot(ws.accounts, actual, ws.currency).balances;
  const asOf = balanceAsOf(ws.accounts, actual, today);
  const items = withWindowCosts(ws.planItems ?? [], ws.windows, ws.dayCosts);
  const moves = cardMoves({ items, asOf, ...(ws.moneyAsk?.balanceAt ? { balanceAt: ws.moneyAsk.balanceAt } : {}), accounts: ws.accounts });
  return { balances: withCardMoves(base, moves), asOf, moves };
}
