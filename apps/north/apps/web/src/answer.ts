/**
 * Ask NORTH without a model (owner feedback 2026-12-07: "the AI gives a templated answer").
 *
 * When no language model is reachable, NORTH still answers the question that was asked, from the
 * workspace, with the same calculations as Today and Forecast. It recognises a question by its
 * topic (balances, Schengen, a trip, spending on something, bills, income, reserve, forecast) and
 * says plainly when it cannot answer, instead of repeating one fixed paragraph.
 */
import { addDays, diffDays, moneyGoals, snapshot, tripSpend, occurrences, goalTotal, goalWhen, decisionOf, countsInForecast, needsDecision, GOAL_COSTS, type Goal, type Rule, type Trip } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { reconciliation, story } from "./derive.ts";
import { usd, usd0 } from "./fmt.ts";
import { monthName, prettyDate } from "./time.ts";

export interface LocalAnswer { topic: string; text: string }

const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-z0-9]+/g) ?? [];
const STOP = new Set(["the", "a", "an", "my", "to", "for", "of", "in", "on", "and", "or", "is", "are", "be", "how", "much", "what", "when", "will", "do", "i", "me", "trip", "it", "this", "that", "with", "at", "by", "can", "does", "did", "spend", "spent", "cost", "costs", "pay", "paid", "money", "total", "per", "month", "day", "year", "week", "weeks", "next", "last", "today", "tomorrow", "visit", "plan", "planning", "optional", "due", "bills", "left", "days"]);

/** Period named in the question; default: the last 30 days for actuals. */
function period(q: string, today: string): { from: string; to: string; label: string } {
  const m = today.slice(0, 7);
  if (/\blast month\b/.test(q)) {
    const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1);
    const k = d.toISOString().slice(0, 7);
    return { from: `${k}-01`, to: addDays(`${m}-01`, -1), label: monthName(k) };
  }
  if (/\bthis month\b/.test(q)) return { from: `${m}-01`, to: today, label: `${monthName(m)} so far` };
  if (/\bthis year\b|\bytd\b/.test(q)) return { from: `${today.slice(0, 4)}-01-01`, to: today, label: `${today.slice(0, 4)} so far` };
  return { from: addDays(today, -30), to: today, label: "the last 30 days" };
}

const tripDates = (t: Trip) => [...t.legs.map((l) => l.date), ...t.stays.flatMap((s) => [s.checkIn, s.checkOut])].sort();

function matchTrips(ws: Workspace, q: string): Trip[] {
  const qw = new Set(words(q).filter((w) => !STOP.has(w) && w.length > 2));
  const scored = ws.trips.map((t) => {
    const tw = [...words(t.name), ...t.stays.flatMap((s) => words(s.city)), ...t.legs.flatMap((l) => words(l.label ?? ""))];
    return { t, n: tw.filter((w) => qw.has(w)).length };
  }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  return scored.length ? scored.filter((x) => x.n === scored[0]!.n).map((x) => x.t) : [];
}

function tripText(ws: Workspace, t: Trip, today: string): string {
  const rec = reconciliation(ws);
  const spend = tripSpend(t, ws.rules, rec);
  const d = tripDates(t);
  const when = d.length ? `${prettyDate(d[0]!, true)} – ${prettyDate(d[d.length - 1]!, true)}` : "no dates yet";
  const lines = [`${t.name} (${t.status}${t.optional ? ", optional" : ""}): ${when}.`,
    `Counted in the forecast: ${usd(spend.totalMinor)} — priced stays and flights ${usd(spend.itemsMinor)}, linked payments ${usd(spend.paymentsMinor)}${spend.refundsMinor ? `, refunds −${usd(spend.refundsMinor)}` : ""}.`];
  if (t.stays.length) lines.push(`Stays: ${t.stays.map((s) => `${s.city} ${prettyDate(s.checkIn)}–${prettyDate(s.checkOut)}${s.nightlyMinor ? ` at ${usd(s.nightlyMinor)}/night` : ""}`).join("; ")}.`);
  if (t.legs.length) lines.push(`Flights: ${t.legs.map((l) => `${prettyDate(l.date)} ${l.label ?? "flight"}${l.fareMinor ? ` ${usd(l.fareMinor)}` : ""}`).join("; ")}.`);
  if (d[0] && d[0] > today) {
    const s = story(ws, today);
    const at = s.runway.find((r) => r.date >= d[0]!);
    if (at) lines.push(`Checking is forecast at ${usd0(at.checking)} when it starts${s.reserve ? ` (reserve ${usd0(s.reserve)})` : ""}.`);
  }
  lines.push("Daily living while away is the same daily living estimate as at home; race fees or other costs count only if entered as payments.");
  return lines.join("\n");
}

function rulesMatching(ws: Workspace, q: string): Rule[] {
  const qw = new Set(words(q).filter((w) => !STOP.has(w) && w.length > 2));
  return ws.rules.filter((r) => [...words(r.name ?? ""), ...words(r.category ?? "")].some((w) => qw.has(w) || qw.has(w.replace(/s$/, ""))));
}

export function answerLocally(ws: Workspace, today: string, question: string): LocalAnswer {
  const q = question.toLowerCase();
  const s = story(ws, today);

  if (/schengen|90.?180|days left|visa/.test(q)) {
    return { topic: "schengen", text: `You have ${s.schengenRemaining} of 90 Schengen days left today.` +
      (s.schengenLowest ? ` The lowest in the next ${s.horizonDays} days is ${s.schengenLowest.remaining} on ${prettyDate(s.schengenLowest.date, true)}.` : "") +
      " Counted from your flights, stays and Schengen rows (180-day window, entry and exit days count). Planning aid, not legal advice." };
  }

  const goals = moneyGoals(ws.goals ?? []);
  const qg = new Set(words(question).filter((w) => !STOP.has(w) && w.length > 2));
  const goalHits = goals.map((g) => ({ g, n: [...words(g.name), ...words(g.place ?? "")].filter((w) => qg.has(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const goalText = (g: Goal) => `${g.name}: ${decisionOf(g.decision).label}${g.waitingFor && g.decision === "waiting" ? ` (waiting for ${g.waitingFor})` : ""} · ${goalWhen(g, today)}. ` +
    `Cost ${usd(goalTotal(g))}${GOAL_COSTS.some((c) => g.costs[c.id]) ? ` — ${GOAL_COSTS.filter((c) => g.costs[c.id]).map((c) => `${c.label.toLowerCase()} ${usd0(g.costs[c.id]!)}`).join(", ")}` : ""}. ` +
    (countsInForecast(g) ? "Counted in the forecast." : "Not counted in the forecast.") + (g.history?.[0] ? ` Latest: ${g.history[0].text}.` : "");
  const tripBest = Math.max(0, ...ws.trips.map((t) => [...words(t.name), ...t.stays.flatMap((x) => words(x.city))].filter((w) => qg.has(w)).length));
  if (goalHits.length && goalHits[0]!.n >= tripBest) return { topic: "goal", text: goalHits.filter((x) => x.n === goalHits[0]!.n).slice(0, 3).map((x) => goalText(x.g)).join("\n\n") };
  if (/\bgoals?\b|decide|decided|undecided|races?\b/.test(q) && goals.length) {
    const open = needsDecision(goals);
    return { topic: "goals", text: `${goals.length} goals; ${goals.filter(countsInForecast).length} counted in the forecast (${usd0(goals.filter(countsInForecast).reduce((s, g) => s + goalTotal(g), 0))}).` +
      (open.length ? `\nStill to decide: ${open.map((g) => `${g.name} (${usd0(goalTotal(g))})`).join(", ")}.` : "\nEverything is decided.") };
  }
  const trips = matchTrips(ws, question);
  if (trips.length && trips.length <= 3) return { topic: "trip", text: trips.map((t) => tripText(ws, t, today)).join("\n\n") };
  if (/\btrips?\b|travel|flights?|hotels?/.test(q) && ws.trips.length) {
    const rec = reconciliation(ws);
    const rows = ws.trips.filter((t) => t.status !== "cancelled").map((t) => { const d = tripDates(t); return `• ${t.name}${t.optional ? " (optional)" : ""}: ${d[0] ? prettyDate(d[0], true) : "no dates"} · ${usd0(tripSpend(t, ws.rules, rec).totalMinor)}`; });
    return { topic: "trips", text: `Your trips and what the forecast counts for each:\n${rows.join("\n")}\nAsk about one by name for its details.` };
  }

  if (/balance|checking|cash\b|how much (do i have|money)|liquid|debt|owe|credit card|card balance/.test(q)) {
    const snap = snapshot(ws.accounts, ws.transactions.filter((t) => t.date <= today), ws.currency);
    const rows = ws.accounts.map((a) => `• ${a.name}: ${a.kind === "card" ? `${usd(Math.abs(snap.balances[a.id] ?? 0))} owed` : usd(snap.balances[a.id] ?? 0)}`);
    return { topic: "balances", text: `Balances today:\n${rows.join("\n")}\nNet liquidity (checking + cash + savings − card debt): ${usd(s.netLiquidity)}.` };
  }

  if (/\b(spend|spent|spending|cost|paid|pay|paying)\b/.test(q)) {
    const p = period(q, today);
    const rules = rulesMatching(ws, question);
    const qw = new Set(words(question).filter((w) => !STOP.has(w) && w.length > 2));
    const tx = ws.transactions.filter((t) => t.date >= p.from && t.date <= p.to && [...words(t.payee ?? ""), ...words(t.category ?? "")].some((w) => qw.has(w)));
    if (rules.length || tx.length) {
      const out: string[] = [];
      if (tx.length) {
        const sum = tx.reduce((a, t) => a + Math.abs(t.postings[0]?.amountMinor ?? 0), 0);
        out.push(`Actual, ${p.label}: ${usd(sum)} across ${tx.length} transaction${tx.length === 1 ? "" : "s"}.`);
      }
      for (const r of rules.slice(0, 8)) {
        const next = occurrences(r, addDays(today, 1), addDays(today, 365))[0];
        const sched = r.schedule.type === "once" ? `once${next ? ` on ${prettyDate(next, true)}` : ""}` : `${r.schedule.type}${next ? `, next ${prettyDate(next, true)}` : ""}`;
        out.push(`• ${r.name ?? r.category}: ${usd(r.amountMinor)} ${sched}${r.status === "paused" ? " (paused)" : ""}`);
      }
      return { topic: "spending", text: out.join("\n") };
    }
    if (/daily|per day|a day|living/.test(q))
      return { topic: "spending", text: `Total spending over the next 30 days averages ${usd(s.dailySpend)}/day (bills, one-time costs, trips and daily living). Daily living alone is set to ${usd(ws.livingPerDayMinor)}/day; it comes from your import (Compass → Money → Import).` };
  }

  if (/\b(bills?|due|upcoming|coming up|commitments?|subscriptions?|recurring|next week|next month)\b/.test(q)) {
    const to = /next week/.test(q) ? addDays(today, 7) : addDays(today, 30);
    const items = ws.rules.flatMap((r) => r.kind === "expense" ? occurrences(r, addDays(today, 1), to).map((d) => ({ d, r })) : []).sort((a, b) => a.d.localeCompare(b.d));
    if (!items.length) return { topic: "bills", text: `No bills or commitments are due before ${prettyDate(to, true)}.` };
    const total = items.reduce((a, x) => a + x.r.amountMinor, 0);
    return { topic: "bills", text: `Due before ${prettyDate(to, true)} (${usd(total)} in total):\n${items.slice(0, 15).map((x) => `• ${prettyDate(x.d)} ${x.r.name ?? x.r.category}: ${usd(x.r.amountMinor)}`).join("\n")}${items.length > 15 ? `\n…and ${items.length - 15} more.` : ""}` };
  }

  if (/\b(income|earn|earning|salary|paycheck|revenue)\b/.test(q)) {
    const inc = ws.rules.filter((r) => r.kind === "income" && r.status !== "paused");
    if (!inc.length) return { topic: "income", text: "No income is entered yet, so the forecast has no income. Add it in Compass → Money → Commitments as an income rule." };
    const per30 = inc.reduce((a, r) => a + occurrences(r, addDays(today, 1), addDays(today, 30)).length * r.amountMinor, 0);
    return { topic: "income", text: `Income in the forecast: ${usd(s.base.totals.incomeMinor)} to ${prettyDate(s.endDate, true)} (${usd(s.base.totals.incomePerDayMinor)}/day); ${usd(per30)} in the next 30 days.\n${inc.map((r) => `• ${r.name ?? r.category ?? "Income"}: ${usd(r.amountMinor)} ${r.schedule.type}`).join("\n")}` };
  }

  if (/reserve|short|gap|run out|enough|safe|afford|risk|negative|below/.test(q)) {
    const lines = [s.headline, s.sentence];
    if (s.checking < s.reserve) lines.push(`Checking is ${usd0(s.checking)} today, already ${usd0(s.reserve - s.checking)} below the ${usd0(s.reserve)} reserve.`);
    const low = s.runway.reduce((m, r) => (r.checking < m.checking ? r : m), s.runway[0] ?? { date: today, checking: s.checking });
    lines.push(`Lowest checking in the next ${s.horizonDays} days: ${usd0(low.checking)} on ${prettyDate(low.date, true)}.`, `Suggested: ${s.nextMove.title}. ${s.nextMove.detail}`);
    return { topic: "risk", text: lines.join("\n") };
  }

  if (/forecast|save|saving|savings|projection|project|explain|end of|by (june|jul|dec)|overview|summary|how am i doing/.test(q)) {
    const days = s.base.days;
    const sum = (k: "recurringMinor" | "oneTimeMinor" | "livingMinor") => days.reduce((a, d) => a + (d as unknown as Record<string, number>)[k]!, 0);
    return { topic: "forecast", text: [
      `${s.projectedNet >= 0 ? "Forecast new savings" : "Forecast loss"}: ${usd0(s.projectedNet, true)} from ${prettyDate(addDays(today, 1))} to ${prettyDate(s.endDate, true)} (${diffDays(s.endDate, today)} days).`,
      `Income ${usd0(s.base.totals.incomeMinor)} − spending ${usd0(s.base.totals.expenseMinor)}: bills and recurring ${usd0(sum("recurringMinor"))}, one-time and trip costs ${usd0(sum("oneTimeMinor"))}, daily living ${usd0(sum("livingMinor"))} (${usd(ws.livingPerDayMinor)}/day).`,
      `Built from ${ws.rules.length} commitments, ${ws.trips.length} trips and ${ws.transactions.length} transactions. Anything not entered is not counted.`,
    ].join("\n") };
  }

  return { topic: "unknown", text: "I could not match that question to your data, and no AI model is connected on this device, so I won't guess.\n" +
    "I can answer from your data: balances and debt · Schengen days · a trip by name (\"How much is the Delta trip?\") · spending on something (\"How much did I spend on groceries last month?\") · bills due · income · reserve and risk · the forecast." };
}
