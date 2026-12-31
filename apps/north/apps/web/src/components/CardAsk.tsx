/**
 * Slice 149 (PBI 54): "Paid with?" on every expense. It starts on the card used last time ("Same card"), one tap
 * shows the others, Cash, or a new card. A new card asks its name, credit or debit, and what is owed (credit) or
 * available (debit) before this expense; NORTH then keeps that card's balance moving with each expense paid on it.
 * Choosing a card is optional: an expense saved without one counts exactly as before.
 */
import { useMemo, useState } from "react";
import { balanceRecord, cardLines, CASH, cardAccount, type Account, type CardRef, type MoneyAsk } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { moneyBalances } from "../derive.ts";
import { usd } from "../fmt.ts";
import { todayISO } from "../time.ts";

const minuteAgo = () => new Date(Date.now() - 60_000).toISOString().slice(0, 16);
const parse = (s: string) => Math.round(Number(s.replace(/[$,\s]/g, "")) * 100);

/** A new card: a credit card account, or a debit card on a checking account (the first free one, else a new one). */
export function newCardPatch(ws: Workspace, today: string, o: { name: string; type: "credit" | "debit"; balMinor: number }, ask: MoneyAsk): { patch: Partial<Workspace>; ref: CardRef } {
  const name = o.name.trim().slice(0, 40);
  if (!name) throw new Error("Give the card a name");
  if (!Number.isFinite(o.balMinor) || o.balMinor < 0) throw new Error("Enter the balance, 0 or more");
  const at = minuteAgo();
  if (o.type === "credit") {
    const acct: Account = { id: `card-${crypto.randomUUID().slice(0, 8)}`, kind: "card", currency: ws.currency, name };
    ask.balanceAt = { ...(ask.balanceAt ?? {}), [acct.id]: at };
    return { patch: { accounts: [...ws.accounts, acct], transactions: [...ws.transactions, balanceRecord(acct, o.balMinor, today)] }, ref: acct.id };
  }
  const free = ws.accounts.find((a) => a.kind === "checking" && a.currency === ws.currency && !a.card?.debitName);
  const acct: Account = free ? { ...free, card: { ...(free.card ?? {}), debitName: name } }
    : { id: `chk-${crypto.randomUUID().slice(0, 8)}`, kind: "checking", currency: ws.currency, name: `${name.slice(0, 30)} account`, card: { debitName: name } };
  ask.balanceAt = { ...(ask.balanceAt ?? {}), [acct.id]: at };
  return { patch: { accounts: free ? ws.accounts.map((a) => (a.id === free.id ? acct : a)) : [...ws.accounts, acct],
    transactions: [...ws.transactions.filter((t) => t.id !== `bal-${acct.id}-${today}`), balanceRecord(acct, o.balMinor, today)] }, ref: `${acct.id}:debit` };
}

export interface CardChoice { ref: CardRef | undefined; ok: boolean; node: React.JSX.Element; save: () => CardRef | undefined }

/** The question and what saving it does. `amountMinor` shows the balance after this expense. */
export function useCardAsk(amountMinor: number, testid = "card-ask"): CardChoice {
  const { ws: maybe, dispatch } = useStore();
  const ws = maybe as Workspace;
  const today = todayISO();
  const { balances } = useMemo(() => moneyBalances(ws, today), [ws, today]);
  const lines = useMemo(() => cardLines(ws.accounts, balances, ws.cardPayments ?? [], today), [ws.accounts, balances, ws.cardPayments, today]);
  const last = ws.moneyAsk?.lastCardId;
  const lastOk = last === CASH || lines.some((l) => l.id === last);
  const [ref, setRef] = useState<CardRef | "new" | undefined>(lastOk ? last : undefined);
  const [picking, setPicking] = useState(!lastOk);
  const [name, setName] = useState("");
  const [type, setType] = useState<"credit" | "debit">("credit");
  const [bal, setBal] = useState("");
  const [fix, setFix] = useState<string | null>(null);
  const balMinor = parse(bal);
  const newOk = name.trim().length > 0 && bal.trim() !== "" && Number.isFinite(balMinor) && balMinor >= 0;
  const fixMinor = fix === null ? NaN : parse(fix);
  const fixOk = fix === null || (fix.trim() !== "" && Number.isFinite(fixMinor) && fixMinor >= 0);
  const line = lines.find((l) => l.id === ref);
  const amt = Number.isFinite(amountMinor) && amountMinor > 0 ? amountMinor : 0;

  const save = (): CardRef | undefined => {
    const ask: MoneyAsk = { ...(ws.moneyAsk ?? {}) };
    const patch: Partial<Workspace> = {};
    let out: CardRef | undefined = ref === "new" ? undefined : ref;
    if (ref === "new") {
      const made = newCardPatch(ws, today, { name, type, balMinor }, ask);
      Object.assign(patch, made.patch);
      out = made.ref;
    } else if (fix !== null && line && Number.isFinite(fixMinor)) {
      const acct = ws.accounts.find((a) => a.id === cardAccount(line.id));
      if (acct) {
        patch.transactions = [...ws.transactions.filter((t) => t.id !== `bal-${acct.id}-${today}`), balanceRecord(acct, fixMinor, today)];
        ask.balanceAt = { ...(ask.balanceAt ?? {}), [acct.id]: minuteAgo() };
      }
    }
    if (out) ask.lastCardId = out;
    if (out || patch.accounts || patch.transactions) dispatch({ type: "patch", patch: { ...patch, moneyAsk: ask } });
    return out;
  };

  const lineName = (id: CardRef | undefined) => (id === CASH ? "Cash" : lines.find((l) => l.id === id)?.name ?? "");
  const node = (
    <fieldset className="card-ask" data-testid={testid}>
      <legend className="small">Paid with?</legend>
      {!picking && ref && ref !== "new" ? (
        <p className="small" data-testid={`${testid}-same`}>
          <b>{lineName(ref)}</b>, same as last time.{" "}
          <button type="button" className="btn ghost" data-testid={`${testid}-another`} onClick={() => setPicking(true)}>Another card</button>
        </p>
      ) : (
        <div className="seg card-ask-seg" role="group" aria-label="Paid with">
          {lines.map((l) => <button key={l.id} type="button" aria-pressed={ref === l.id} data-testid={`${testid}-pick-${l.id}`} onClick={() => { setRef(l.id); setFix(null); }}>{l.name} <small>{l.type}</small></button>)}
          <button type="button" aria-pressed={ref === CASH} data-testid={`${testid}-cash`} onClick={() => setRef(CASH)}>Cash</button>
          <button type="button" aria-pressed={ref === "new"} data-testid={`${testid}-new`} onClick={() => setRef("new")}>+ New card</button>
        </div>
      )}
      {line && <p className="small muted" data-testid={`${testid}-balance`}>
        {line.type === "credit" ? `Owed now ${usd(line.balanceMinor)}${amt ? `, ${usd(line.balanceMinor + amt)} after this` : ""}.` : `Available now ${usd(line.balanceMinor)}${amt ? `, ${usd(line.balanceMinor - amt)} after this` : ""}.`}{" "}
        {fix === null ? <button type="button" className="btn ghost" data-testid={`${testid}-fix`} onClick={() => setFix(String(line.balanceMinor / 100))}>Not right?</button> : null}
      </p>}
      {line && fix !== null && <label className="field">{line.type === "credit" ? "Owed on it before this expense" : "Available on it before this expense"}
        <input inputMode="decimal" value={fix} onChange={(e) => setFix(e.target.value)} data-testid={`${testid}-fix-amount`} /></label>}
      {ref === "new" && <div className="card-ask-new" data-testid={`${testid}-newform`}>
        <label className="field">Card name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Blue card" maxLength={40} data-testid={`${testid}-name`} /></label>
        <div className="seg" role="radiogroup" aria-label="Kind of card">
          <button type="button" aria-pressed={type === "credit"} data-testid={`${testid}-credit`} onClick={() => setType("credit")}>Credit</button>
          <button type="button" aria-pressed={type === "debit"} data-testid={`${testid}-debit`} onClick={() => setType("debit")}>Debit</button>
        </div>
        <label className="field">{type === "credit" ? "Owed on it now, before this expense" : "Money available on it now, before this expense"}
          <input inputMode="decimal" value={bal} onChange={(e) => setBal(e.target.value)} placeholder="0" data-testid={`${testid}-bal`} /></label>
      </div>}
    </fieldset>
  );
  return { ref: ref === "new" ? undefined : ref, ok: (ref !== "new" || newOk) && fixOk, node, save };
}
