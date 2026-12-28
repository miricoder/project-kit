/**
 * Slice 130 (PBI 38.1 to 38.3, deck slides 20 and 21, owner-approved 2026-12-28): cards.
 *
 * Each card says what it is, what you owe and when it is due. A credit card keeps its statement, due day and
 * minimum; a debit card is a name on its checking account, so its spending already leaves checking that day.
 * A card payment is planned once (amount: full, statement, minimum or own; from an account; on a date) and counts
 * like a bill on its date. A credit card due with nothing planned is listed in Check and offers "Plan $X on date?".
 * A card is never paid by itself: only the owner's Paid records a payment.
 */
import { addDays, diffDays } from "./plaindate.ts";
import type { Account, Transaction } from "./ledger.ts";

/** Card details on an account. Credit (kind "card"): statement, due day, minimum. Debit: a card name on checking. */
export interface CardSetup { statementMinor?: number; dueDay?: number; minimumMinor?: number; debitName?: string }
export type PayBasis = "full" | "statement" | "minimum" | "own";
export interface CardPayment {
  id: string; cardId: string; fromId: string; amountMinor: number; date: string; basis: PayBasis;
  status: "planned" | "paid"; createdAt: string; paidAt?: string; txId?: string;
}

/** The next due date on or after today for a due day of the month (a short month uses its last day). */
export function nextDue(dueDay: number, today: string): string {
  const at = (y: number, m: number) => {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(dueDay, last)).padStart(2, "0")}`;
  };
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const here = at(y, m);
  return here >= today ? here : m === 12 ? at(y + 1, 1) : at(y, m + 1);
}

export interface CardLine {
  id: string; name: string; type: "credit" | "debit";
  /** Credit: what you owe now. Debit: the checking balance it spends from. */
  balanceMinor: number;
  statementMinor?: number; minimumMinor?: number; due?: string;
  /** The next planned payment to this card, if any. */
  planned?: CardPayment;
  /** Debit: the checking account it spends from. */
  fromName?: string;
  setUp: boolean;
}

/** Every card: credit cards (accounts of kind card) and debit cards (a card name on a checking account). */
export function cardLines(accounts: readonly Account[], balances: Readonly<Record<string, number>>, payments: readonly CardPayment[], today: string): CardLine[] {
  const out: CardLine[] = [];
  for (const a of accounts) {
    if (a.kind === "card") {
      const c = a.card ?? {};
      const planned = payments.filter((p) => p.cardId === a.id && p.status === "planned").sort((x, y) => x.date.localeCompare(y.date))[0];
      out.push({ id: a.id, name: a.name, type: "credit", balanceMinor: Math.max(0, -(balances[a.id] ?? 0)),
        ...(c.statementMinor !== undefined ? { statementMinor: c.statementMinor } : {}), ...(c.minimumMinor ? { minimumMinor: c.minimumMinor } : {}),
        ...(c.dueDay ? { due: nextDue(c.dueDay, today) } : {}), ...(planned ? { planned } : {}), setUp: Boolean(c.dueDay) });
    } else if (a.kind === "checking" && a.card?.debitName) {
      out.push({ id: `${a.id}:debit`, name: a.card.debitName, type: "debit", balanceMinor: balances[a.id] ?? 0, fromName: a.name, setUp: true });
    }
  }
  return out;
}

/** What each basis pays: full is all you owe, statement the last statement, minimum the minimum. */
export function basisAmount(line: CardLine, basis: PayBasis): number | null {
  if (basis === "full") return line.balanceMinor || null;
  if (basis === "statement") return line.statementMinor ?? null;
  if (basis === "minimum") return line.minimumMinor ?? null;
  return null;
}

export interface CardCheck { cardId: string; name: string; due: string; offer: { amountMinor: number; date: string; basis: PayBasis } }

/**
 * A credit card due within `days` days with something to pay and no payment planned on or before its due date.
 * The offer is the statement (else all you owe), 2 days before the due date, never before today.
 */
export function cardChecks(lines: readonly CardLine[], payments: readonly CardPayment[], today: string, days = 31): CardCheck[] {
  const out: CardCheck[] = [];
  for (const l of lines) {
    if (l.type !== "credit" || !l.due || diffDays(l.due, today) > days) continue;
    const owe = l.statementMinor ?? l.balanceMinor;
    if (!owe) continue;
    const covered = payments.some((p) => p.cardId === l.id && p.date <= l.due! && (p.status === "planned" || p.date >= addDays(l.due!, -31)));
    if (covered) continue;
    const date = addDays(l.due, -2) < today ? today : addDays(l.due, -2);
    out.push({ cardId: l.id, name: l.name, due: l.due, offer: { amountMinor: owe, date, basis: l.statementMinor !== undefined ? "statement" : "full" } });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

/**
 * Planned payments as projected card payments, so the forecast counts each like a bill on its date: checking
 * goes down and what you owe goes down. One still planned after its date counts from `from` (not yet paid).
 */
export function plannedPaymentTxns(payments: readonly CardPayment[], accounts: readonly Account[], from: string): Transaction[] {
  const ids = new Set(accounts.map((a) => a.id));
  return payments.filter((p) => p.status === "planned" && ids.has(p.cardId) && ids.has(p.fromId) && p.amountMinor > 0).map((p) => ({
    id: `cardpay-${p.id}`, type: "card-payment" as const, date: p.date < from ? from : p.date, payee: "Card payment", status: "projected" as const,
    postings: [{ accountId: p.fromId, amountMinor: -p.amountMinor }, { accountId: p.cardId, amountMinor: p.amountMinor }],
  }));
}
