/**
 * Double-entry personal ledger. Account balances use asset sign convention: a card account
 * with debt has a negative balance. Expense/income postings touch one real account; their
 * counterpart is the category. Transfers and card payments must balance to zero.
 */
export type AccountKind = "checking" | "cash" | "card" | "savings";
import type { CardSetup } from "./cards.ts";
/** `card` (slice 130): a credit card's statement, due day and minimum, or a debit card's name on checking. */
export interface Account { id: string; kind: AccountKind; currency: string; name: string; reserveMinor?: number; card?: CardSetup }

export type TransactionType = "expense" | "income" | "transfer" | "card-payment" | "refund" | "opening-balance";
export interface Posting { accountId: string; amountMinor: number }
export interface Transaction {
  id: string; type: TransactionType; date: string; payee?: string; category?: string;
  postings: Posting[]; importId?: string; matchedCommitmentId?: string; status?: "actual" | "projected"; fingerprint?: string;
  /** Fingerprints of imported rows merged into this transaction (e.g. the other side of a card payment). */
  pairedFingerprints?: string[];
}

export interface Snapshot {
  balances: Record<string, number>;
  checkingMinor: number; cashMinor: number; debtMinor: number; savingsMinor: number;
  netLiquidityMinor: number; newExpenseMinor: number; newIncomeMinor: number; newSavingsMinor: number;
}

export function validate(t: Transaction, byId: Map<string, Account>): void {
  if (t.postings.length === 0) throw new Error(`transaction ${t.id} has no postings`);
  for (const p of t.postings) {
    if (!byId.has(p.accountId)) throw new Error(`transaction ${t.id} posts to unknown account ${p.accountId}`);
    if (!Number.isSafeInteger(p.amountMinor)) throw new Error(`transaction ${t.id} amount is not integer minor units`);
  }
  if (t.type === "transfer" || t.type === "card-payment") {
    const total = t.postings.reduce((s, p) => s + p.amountMinor, 0);
    if (total !== 0) throw new Error(`transaction ${t.id} (${t.type}) does not balance`);
    if (t.type === "card-payment" && !t.postings.some((p) => byId.get(p.accountId)?.kind === "card"))
      throw new Error(`card payment ${t.id} touches no card account`);
  }
  if (t.type === "expense" && t.postings.some((p) => p.amountMinor > 0)) throw new Error(`expense ${t.id} must reduce an account`);
  if (t.type === "income" && t.postings.some((p) => p.amountMinor < 0)) throw new Error(`income ${t.id} must increase an account`);
}

/** Slice 144: money back in with the category "refund" is a refund (less spending), not income, even when imported as income. */
export const isRefund = (t: Pick<Transaction, "type" | "category">): boolean => t.type === "refund" || (t.type === "income" && /^refunds?$/i.test((t.category ?? "").trim()));
/** Expense amount of one transaction (positive), refunds negative. Transfers/payments 0. */
export function expenseOf(t: Transaction): number {
  const total = t.postings.reduce((s, p) => s + p.amountMinor, 0);
  if (t.type === "expense") return -total;
  if (isRefund(t)) return -total; // refund increases an account -> negative expense
  return 0;
}
export function incomeOf(t: Transaction): number {
  return t.type === "income" && !isRefund(t) ? t.postings.reduce((s, p) => s + p.amountMinor, 0) : 0;
}

/**
 * Slice 144: a balance entered for an account on a date already holds everything posted to that account before
 * that date. So for each account the latest opening balance is the start, and earlier postings to it (older
 * openings included) are not added again. Postings on or after that date count as usual. Nothing is deleted.
 */
export function balanceStarts(txns: readonly Transaction[]): Map<string, { id: string; date: string }> {
  const out = new Map<string, { id: string; date: string }>();
  for (const t of txns) if (t.type === "opening-balance") for (const p of t.postings) {
    const cur = out.get(p.accountId);
    if (!cur || t.date > cur.date || (t.date === cur.date && t.id > cur.id)) out.set(p.accountId, { id: t.id, date: t.date });
  }
  return out;
}
/** Whether one posting moves its account's balance, given the starts from balanceStarts. */
export function postingCounts(t: Transaction, accountId: string, starts: ReadonlyMap<string, { id: string; date: string }>): boolean {
  const s = starts.get(accountId);
  if (!s) return true;
  if (t.type === "opening-balance") return t.id === s.id;
  return t.date >= s.date;
}

export function snapshot(accounts: readonly Account[], txns: readonly Transaction[], currency: string,
                         opts: { from?: string; to?: string } = {}): Snapshot {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const balances: Record<string, number> = Object.fromEntries(accounts.map((a) => [a.id, 0]));
  let newExpenseMinor = 0, newIncomeMinor = 0;
  const starts = balanceStarts(txns.filter((t) => !opts.to || t.date <= opts.to));
  for (const t of txns) {
    validate(t, byId);
    if (opts.to && t.date > opts.to) continue;
    for (const p of t.postings) {
      if (byId.get(p.accountId)!.currency !== currency) throw new Error(`account ${p.accountId} is not ${currency}; convert first`);
      if (postingCounts(t, p.accountId, starts)) balances[p.accountId] = balances[p.accountId]! + p.amountMinor;
    }
    if (!opts.from || t.date >= opts.from) { newExpenseMinor += expenseOf(t); newIncomeMinor += incomeOf(t); }
  }
  const kindTotal = (k: AccountKind) => accounts.filter((a) => a.kind === k).reduce((s, a) => s + balances[a.id]!, 0);
  const card = kindTotal("card");
  const checkingMinor = kindTotal("checking"), cashMinor = kindTotal("cash"), savingsMinor = kindTotal("savings");
  return {
    balances, checkingMinor, cashMinor, savingsMinor,
    debtMinor: card === 0 ? 0 : -card,
    netLiquidityMinor: checkingMinor + cashMinor + savingsMinor + card,
    newExpenseMinor, newIncomeMinor, newSavingsMinor: newIncomeMinor - newExpenseMinor,
  };
}
