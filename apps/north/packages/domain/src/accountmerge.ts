/**
 * Slice 163: two accounts of the same kind (owner: "why are there 2 checking accounts? The app should be smart
 * enough to collect all checking account information to a single total"). Money totals each kind, and asks whether
 * two accounts of a kind are the same one. Combining moves everything that points at one account to the other:
 * records, bills, card payments, plan and day costs, the card last used, and a debit card's name. Nothing is deleted
 * but the emptied account and its own balance records; Undo puts the workspace back.
 */
import type { Account, AccountKind } from "./ledger.ts";

/** The accounts a new workspace starts with. Next to an account you named, these are the usual duplicate. */
const STARTER: Record<string, string> = { chk: "Checking", cash: "Cash", card: "Credit card" };
export const isStarter = (a: Pick<Account, "id" | "name">) => STARTER[a.id] === a.name;

export const KIND_WORD: Record<AccountKind, string> = { checking: "Checking", savings: "Savings", cash: "Cash", card: "Credit cards" } as Record<AccountKind, string>;

export interface KindGroup { kind: AccountKind; word: string; accounts: Account[]; totalMinor: number }
/** Accounts grouped by kind, in the order first seen, with each kind's total (a card's total is what is owed). */
export function kindGroups(accounts: readonly Account[], balances: Readonly<Record<string, number>>): KindGroup[] {
  const out: KindGroup[] = [];
  for (const a of accounts) {
    let g = out.find((x) => x.kind === a.kind);
    if (!g) { g = { kind: a.kind, word: KIND_WORD[a.kind] ?? a.kind, accounts: [], totalMinor: 0 }; out.push(g); }
    g.accounts.push(a);
    g.totalMinor += a.kind === "card" ? Math.max(0, -(balances[a.id] ?? 0)) : balances[a.id] ?? 0;
  }
  return out;
}

export interface SamePair { kind: AccountKind; keep: Account; drop: Account; key: string }
/**
 * Pairs worth asking about: two accounts of one kind and currency. The one kept is the one you named over a starter
 * account; otherwise the first. Pairs answered "different" are not asked again.
 */
export function samePairs(accounts: readonly Account[], notSame: readonly string[] = []): SamePair[] {
  const out: SamePair[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < accounts.length; i++) for (let j = i + 1; j < accounts.length; j++) {
    const a = accounts[i]!, b = accounts[j]!;
    if (a.kind !== b.kind || a.currency !== b.currency) continue;
    if (seen.has(a.id) || seen.has(b.id)) continue;
    const [keep, drop] = isStarter(a) && !isStarter(b) ? [b, a] : isStarter(b) && !isStarter(a) ? [a, b]
      : [a, b];
    const key = `${drop.id}>${keep.id}`;
    if (notSame.includes(key) || notSame.includes(`${keep.id}>${drop.id}`)) continue;
    seen.add(a.id); seen.add(b.id);
    out.push({ kind: a.kind, keep, drop, key });
  }
  return out;
}

const REF_KEYS = new Set(["accountId", "cardId", "fromId", "lastCardId"]);
/** Every account reference to `from` (also `from:debit`) in a value, pointed at `to`. Counts how many moved. */
export function remapAccount<T>(value: T, from: string, to: string): { value: T; moved: number } {
  let moved = 0;
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object") return v;
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (REF_KEYS.has(k) && (x === from || x === `${from}:debit`)) { o[k] = x === from ? to : `${to}:debit`; moved++; }
      else o[k] = walk(x);
    }
    return o;
  };
  return { value: walk(value) as T, moved };
}

interface MergeWs { accounts: Account[]; transactions: { id: string; type: string; postings: { accountId: string }[] }[]; moneyAsk?: { balanceAt?: Record<string, string> } }
/**
 * Combine `dropId` into `keepId`. The emptied account's own balance records go (the kept account's balance is the
 * one that counts); everything else it holds moves. Returns only the changed top-level fields.
 */
export function mergeAccounts<W extends MergeWs>(ws: W, dropId: string, keepId: string): { patch: Partial<W>; moved: number } {
  const drop = ws.accounts.find((a) => a.id === dropId), keep = ws.accounts.find((a) => a.id === keepId);
  if (!drop || !keep || drop.kind !== keep.kind) throw new Error("Those accounts can't be combined");
  const patch: Record<string, unknown> = {};
  let moved = 0;
  for (const [k, v] of Object.entries(ws)) {
    if (k === "accounts") continue;
    let next = v;
    if (k === "transactions") next = (v as MergeWs["transactions"]).filter((t) => !(t.type === "opening-balance" && t.postings.length === 1 && t.postings[0]!.accountId === dropId));
    if (k === "moneyAsk" && v && typeof v === "object") {
      const ba = { ...((v as MergeWs["moneyAsk"])?.balanceAt ?? {}) }; delete ba[dropId];
      next = { ...(v as object), balanceAt: ba };
    }
    const r = remapAccount(next, dropId, keepId);
    moved += r.moved;
    if (JSON.stringify(r.value) !== JSON.stringify(v)) patch[k] = r.value;
  }
  const debitName = keep.card?.debitName ?? drop.card?.debitName;
  patch.accounts = ws.accounts.filter((a) => a.id !== dropId).map((a) => (a.id === keepId && debitName ? { ...a, card: { ...(a.card ?? {}), debitName } } : a));
  return { patch: patch as Partial<W>, moved };
}
