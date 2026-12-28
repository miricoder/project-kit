/**
 * Slice 134 (PBI 8.2, deck slide 17, dashboard B "What-if: open a box"; owner pick 2026-12-28: A as the landing,
 * B one tap away). Decisions you face wait as closed boxes: an open goal, paying a card in full, moving money to
 * savings. Trying one never changes your money; Apply writes the path, with Undo. Maybe-money is never counted.
 */
import { addDays, diffDays } from "./plaindate.ts";
import type { Account, Transaction } from "./ledger.ts";
import type { CardLine, CardPayment } from "./cards.ts";
import { updateGoal, type Goal } from "./goals.ts";

export const SAVE_MINOR = 20000;

export type WhatIfChoice =
  | { kind: "goal"; id: string; goalId: string; title: string; date: string; now: boolean }
  | { kind: "card"; id: string; cardId: string; fromId: string; title: string; date: string; amountMinor: number; now: false }
  | { kind: "save"; id: string; fromId: string; toId: string; title: string; date: string; amountMinor: number; now: false };

/** What a path changes: the parts of the workspace a choice writes. */
export interface WhatIfState { accounts: readonly Account[]; transactions: readonly Transaction[]; goals: readonly Goal[]; cardPayments: readonly CardPayment[] }

const usd0 = (m: number) => `$${Math.round(m / 100).toLocaleString("en-US")}`;

/**
 * The boxes waiting today, soonest first: each undecided or waiting goal with a cost and dates in the next 12 months, each
 * credit card due within 31 days with nothing planned, and moving $200 to savings when there is a savings account.
 */
export function whatIfChoices(s: WhatIfState, lines: readonly CardLine[], today: string): WhatIfChoice[] {
  const out: WhatIfChoice[] = [];
  for (const g of s.goals) {
    if ((g.decision !== "undecided" && g.decision !== "waiting") || !Object.values(g.costs).some((v) => v) || !g.from || g.from < today || diffDays(g.from, today) > 366) continue;
    out.push({ kind: "goal", id: `goal:${g.id}`, goalId: g.id, title: `Take the ${g.name}?`, date: g.to ?? g.from, now: g.inPlan });
  }
  const chk = s.accounts.find((a) => a.kind === "checking");
  for (const l of lines) {
    if (l.type !== "credit" || !l.due || l.planned || l.balanceMinor <= 0 || diffDays(l.due, today) > 31) continue;
    if (!chk) continue;
    const date = addDays(l.due, -2) < today ? today : addDays(l.due, -2);
    out.push({ kind: "card", id: `card:${l.id}`, cardId: l.id, fromId: chk.id, title: `Pay the ${l.name} in full?`, date, amountMinor: l.balanceMinor, now: false });
  }
  const sav = s.accounts.find((a) => a.kind === "savings");
  if (chk && sav) out.push({ kind: "save", id: "save", fromId: chk.id, toId: sav.id, title: `Move ${usd0(SAVE_MINOR)} to savings?`, date: today, amountMinor: SAVE_MINOR, now: false });
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** The path: each choice set to yes (true) or no (false). A choice left out stays as it is now. */
export type WhatIfPath = Readonly<Record<string, boolean>>;

/** The workspace parts with a path written in. Pure: the same call with `at` set to now is what Apply saves. */
export function applyPath(s: WhatIfState, choices: readonly WhatIfChoice[], path: WhatIfPath, today: string, at: string): WhatIfState {
  let goals = [...s.goals], cardPayments = [...s.cardPayments], transactions = [...s.transactions];
  for (const c of choices) {
    const yes = path[c.id];
    if (yes === undefined || yes === c.now) continue;
    if (c.kind === "goal") goals = goals.map((g) => (g.id === c.goalId ? updateGoal(g, { inPlan: yes }, at) : g));
    if (c.kind === "card") cardPayments.push({ id: `whatif-${c.cardId}-${c.date}`, cardId: c.cardId, fromId: c.fromId, amountMinor: c.amountMinor, date: c.date, basis: "full", status: "planned", createdAt: at });
    if (c.kind === "save") transactions.push({ id: `whatif-save-${today}-${transactions.length}`, type: "transfer", date: today, payee: "Move to savings", category: "Transfer", status: "actual",
      postings: [{ accountId: c.fromId, amountMinor: -c.amountMinor }, { accountId: c.toId, amountMinor: c.amountMinor }] });
  }
  return { accounts: s.accounts, transactions, goals, cardPayments };
}

/** The end of the month a date falls in. */
export function monthEnd(date: string): string {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
