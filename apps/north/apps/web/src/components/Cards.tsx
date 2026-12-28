/**
 * Slice 130 (PBI 38.1 to 38.3, deck slides 20 and 21, owner-approved 2026-12-28): Cards as of today.
 * Each card says what it is, what you owe and when it's due. Plan a card payment once: amount (full, statement,
 * minimum or own), from, to, date. A credit card due with nothing planned is listed in Check and offers
 * "Plan $X on date?". Nothing is ever paid by itself.
 */
import { useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { basisAmount, cardChecks, cardLines, nextDue, parseAmount, payWhen, snapshot, type Account, type CardLine, type CardPayment, type PayBasis } from "@north/domain";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { Modal } from "./ui.tsx";

const minor = (v: string) => parseAmount(v.replace(/[$,\s]/g, "") || "0", "USD").minor;
const toInput = (m?: number) => (m === undefined ? "" : (m / 100).toFixed(2));
const BASIS: Array<[PayBasis, string]> = [["full", "Full"], ["statement", "Statement"], ["minimum", "Minimum"], ["own", "Own"]];

export function CardsCard({ ws, today }: { ws: Workspace; today: string }) {
  const { dispatch } = useStore();
  const payments = ws.cardPayments ?? [];
  const snap = snapshot(ws.accounts, ws.transactions.filter((t) => t.date <= today), ws.currency);
  const lines = cardLines(ws.accounts, snap.balances, payments, today);
  const checks = cardChecks(lines, payments, today);
  const [setup, setSetup] = useState<string | null>(null);
  const [debit, setDebit] = useState(false);
  const [plan, setPlan] = useState<{ cardId?: string; edit?: CardPayment } | null>(null);
  const [msg, setMsg] = useState<{ text: string; undo?: CardPayment[] } | null>(null);
  if (!ws.accounts.some((a) => a.kind === "card" || a.kind === "checking")) return null;
  const save = (next: CardPayment[], text: string) => { setMsg({ text, undo: payments }); dispatch({ type: "patch", patch: { cardPayments: next } }); };
  const nameOf = (id: string) => ws.accounts.find((a) => a.id === id)?.name ?? "card";
  const add = (p: CardPayment) => save([...payments, p], `Planned: ${usd(p.amountMinor)} to ${nameOf(p.cardId)} on ${prettyDate(p.date)}.`);
  return (
    <article className="card cards-card" data-testid="money-cards" aria-labelledby="cards-h">
      <h3 id="cards-h" style={{ margin: 0 }}>Cards as of today</h3>
      {lines.length === 0 && <p className="small muted">No cards yet. Add a credit card in Accounts, or a debit card on checking.</p>}
      <ul className="cards-list">
        {lines.map((l) => <CardRow key={l.id} l={l} onSetup={() => (l.type === "credit" ? setSetup(l.id) : setDebit(true))} onPlanned={() => setPlan({ edit: l.planned! })} />)}
      </ul>
      {checks.map((c) => (
        <div key={c.cardId} className="card-check" data-testid="card-check" role="group" aria-label={`Check ${c.name}`}>
          <span className="small"><b>Check</b> · {c.name} due {prettyDate(c.due)}, nothing planned</span>
          <button type="button" className="btn" onClick={() => add({ id: crypto.randomUUID(), cardId: c.cardId, fromId: defaultFrom(ws.accounts), amountMinor: c.offer.amountMinor, date: c.offer.date, basis: c.offer.basis, status: "planned", createdAt: new Date().toISOString() })}>
            Plan {usd(c.offer.amountMinor)} on {prettyDate(c.offer.date)}?</button>
        </div>))}
      {msg && <p className="small" role="status" data-testid="cards-msg">{msg.text}{msg.undo && <> <button type="button" className="btn ghost" onClick={() => { dispatch({ type: "patch", patch: { cardPayments: msg.undo! } }); setMsg({ text: "Undone." }); }}>Undo</button></>}</p>}
      <div className="controls">
        {lines.some((l) => l.type === "credit") && <button type="button" className="btn primary" onClick={() => setPlan({})}>Plan a card payment</button>}
        {ws.accounts.some((a) => a.kind === "checking") && <button type="button" className="btn ghost" onClick={() => setDebit(true)}>Debit card</button>}
      </div>
      {setup && <CardSetupSheet acct={ws.accounts.find((a) => a.id === setup)!} onClose={() => setSetup(null)} onSave={(a) => { dispatch({ type: "patch", patch: { accounts: ws.accounts.map((x) => (x.id === a.id ? a : x)) } }); setSetup(null); setMsg({ text: `${a.name} saved.` }); }} />}
      {debit && <DebitSheet accounts={ws.accounts} onClose={() => setDebit(false)} onSave={(accounts) => { dispatch({ type: "patch", patch: { accounts } }); setDebit(false); setMsg({ text: "Debit card saved." }); }} />}
      {plan && <PlanSheet ws={ws} lines={lines} today={today} start={plan} onClose={() => setPlan(null)}
        onSave={(p) => { setPlan(null); if (plan.edit) save(payments.map((x) => (x.id === p.id ? p : x)), `Planned: ${usd(p.amountMinor)} to ${nameOf(p.cardId)} on ${prettyDate(p.date)}.`); else add(p); }}
        onRemove={plan.edit ? () => { setPlan(null); save(payments.filter((x) => x.id !== plan.edit!.id), "Payment plan removed.") } : undefined} />}
    </article>
  );
}

const defaultFrom = (accounts: readonly Account[]) => accounts.find((a) => a.kind === "checking")?.id ?? accounts.find((a) => a.kind !== "card")?.id ?? "";

function CardRow({ l, onSetup, onPlanned }: { l: CardLine; onSetup: () => void; onPlanned: () => void }) {
  return (
    <li className="card-line" data-testid="card-line" data-name={l.name}>
      <div className="card-line-top">
        <span><span className="small muted">{l.type === "credit" ? "Credit" : "Debit"} · </span><strong>{l.name}</strong></span>
        <span className="num" data-testid="card-balance">{usd(l.balanceMinor)}{l.type === "credit" ? " owed" : ""}</span>
      </div>
      <span className="small muted" data-testid="card-detail">{l.type === "debit" ? `spends straight from ${l.fromName}`
        : l.setUp ? [l.statementMinor !== undefined ? `statement ${usd(l.statementMinor)}` : null, l.due ? `due ${prettyDate(l.due)}` : null, l.minimumMinor ? `minimum ${usd(l.minimumMinor)}` : null].filter(Boolean).join(" · ")
        : "statement, due day and minimum not set"}</span>
      {l.planned && <button type="button" className="card-planned small" data-testid="card-planned" onClick={onPlanned}>Payment planned: {usd(l.planned.amountMinor)} on {prettyDate(l.planned.date)}</button>}
      <button type="button" className="btn ghost card-setup" aria-label={`Set up ${l.name}`} onClick={onSetup}>{l.setUp ? "Edit" : "Set up"}</button>
    </li>
  );
}

function CardSetupSheet({ acct, onClose, onSave }: { acct: Account; onClose: () => void; onSave: (a: Account) => void }) {
  const c = acct.card ?? {};
  const [st, setSt] = useState(toInput(c.statementMinor)), [due, setDue] = useState(c.dueDay ? String(c.dueDay) : ""), [min, setMin] = useState(toInput(c.minimumMinor));
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title={`${acct.name} · credit card`}>
      <form className="grid" style={{ gap: 10 }} aria-label="Card details" onSubmit={(e) => {
        e.preventDefault();
        const d = Number(due);
        if (!Number.isInteger(d) || d < 1 || d > 31) { setErr("Due day is a day of the month, 1 to 31."); return; }
        try {
          const card = { ...(st.trim() ? { statementMinor: Math.abs(minor(st)) } : {}), dueDay: d, ...(min.trim() ? { minimumMinor: Math.abs(minor(min)) } : {}) };
          onSave({ ...acct, card });
        } catch (x) { setErr((x as Error).message); }
      }}>
        <label className="field">Statement balance<input inputMode="decimal" autoComplete="off" placeholder="0.00" value={st} onChange={(e) => setSt(e.target.value)} /></label>
        <label className="field">Due day of the month<input inputMode="numeric" autoComplete="off" placeholder="9" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <label className="field">Minimum payment<input inputMode="decimal" autoComplete="off" placeholder="0.00" value={min} onChange={(e) => setMin(e.target.value)} /></label>
        <p className="small muted">What you owe comes from the card's balance in Accounts.</p>
        {err && <p role="alert" className="error">{err}</p>}
        <button className="btn primary" type="submit">Save card</button>
      </form>
    </Modal>
  );
}

function DebitSheet({ accounts, onClose, onSave }: { accounts: readonly Account[]; onClose: () => void; onSave: (a: Account[]) => void }) {
  const checking = accounts.filter((a) => a.kind === "checking");
  const [id, setId] = useState(checking.find((a) => a.card?.debitName)?.id ?? checking[0]?.id ?? "");
  const cur = accounts.find((a) => a.id === id);
  const [name, setName] = useState(cur?.card?.debitName ?? "");
  return (
    <Modal open onClose={onClose} title="Debit card">
      <form className="grid" style={{ gap: 10 }} aria-label="Debit card" onSubmit={(e) => {
        e.preventDefault();
        const n = name.trim().replace(/[<>]/g, "").slice(0, 60);
        onSave(accounts.map((a) => {
          if (a.id !== id) return a;
          const { debitName: _drop, ...rest } = a.card ?? {};
          const card = n ? { ...rest, debitName: n } : rest;
          const { card: _old, ...base } = a;
          return Object.keys(card).length ? { ...base, card } : base;
        }));
      }}>
        <label className="field">Spends from<select value={id} onChange={(e) => { setId(e.target.value); setName(accounts.find((a) => a.id === e.target.value)?.card?.debitName ?? ""); }}>
          {checking.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="field">Card name<input value={name} maxLength={60} placeholder="Checking card" onChange={(e) => setName(e.target.value)} /></label>
        <p className="small muted">A debit card spends straight from checking, so its spending leaves checking that day. Leave the name empty to remove it.</p>
        <button className="btn primary" type="submit">Save debit card</button>
      </form>
    </Modal>
  );
}

function PlanSheet({ ws, lines, today, start, onClose, onSave, onRemove }: {
  ws: Workspace; lines: CardLine[]; today: string; start: { cardId?: string; edit?: CardPayment };
  onClose: () => void; onSave: (p: CardPayment) => void; onRemove?: () => void;
}) {
  const credit = lines.filter((l) => l.type === "credit");
  const e = start.edit;
  const [cardId, setCardId] = useState(e?.cardId ?? start.cardId ?? credit[0]?.id ?? "");
  const line = credit.find((l) => l.id === cardId);
  const firstBasis = (l?: CardLine): PayBasis => (l && basisAmount(l, "statement") ? "statement" : l && basisAmount(l, "full") ? "full" : "own");
  const [basis, setBasis] = useState<PayBasis>(e?.basis ?? firstBasis(line));
  const [own, setOwn] = useState(e && e.basis === "own" ? toInput(e.amountMinor) : "");
  const [fromId, setFromId] = useState(e?.fromId ?? defaultFrom(ws.accounts));
  const dueLess2 = (l?: CardLine) => { if (!l?.due) return today; const d = new Date(`${l.due}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 2); const s = d.toISOString().slice(0, 10); return s < today ? today : s; };
  const [date, setDate] = useState(e?.date ?? dueLess2(line));
  const [err, setErr] = useState<string | null>(null);
  const amount = line ? (basis === "own" ? (own.trim() ? Math.abs(minor(own)) : 0) : basisAmount(line, basis) ?? 0) : 0;
  return (
    <Modal open onClose={onClose} title="Plan a card payment">
      <form className="grid" style={{ gap: 10 }} aria-label="Plan a card payment" onSubmit={(ev) => {
        ev.preventDefault();
        if (!line) { setErr("Pick a card."); return; }
        if (!amount) { setErr("Pick an amount above $0."); return; }
        if (!fromId) { setErr("Pick the account it comes from."); return; }
        if (!date || date < today) { setErr("Pick today or a later date."); return; }
        onSave({ id: e?.id ?? crypto.randomUUID(), cardId, fromId, amountMinor: amount, date, basis, status: "planned", createdAt: e?.createdAt ?? new Date().toISOString() });
      }}>
        <label className="field">To card<select value={cardId} onChange={(x) => { const l = credit.find((c) => c.id === x.target.value); setCardId(x.target.value); setBasis(firstBasis(l)); setDate(dueLess2(l)); }}>
          {credit.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <fieldset className="field pay-basis"><legend>Amount</legend>
          {BASIS.map(([b, label]) => { const v = line ? basisAmount(line, b) : null; const off = b !== "own" && !v; return (
            <label key={b} className={`check${off ? " muted" : ""}`}><input type="radio" name="basis" value={b} checked={basis === b} disabled={off} onChange={() => setBasis(b)} /> {label}{v ? ` ${usd(v)}` : b === "own" ? "" : " · not set"}</label>); })}
          {basis === "own" && <input aria-label="Own amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={own} onChange={(x) => setOwn(x.target.value)} />}
        </fieldset>
        <label className="field">From<select value={fromId} onChange={(x) => setFromId(x.target.value)}>
          {ws.accounts.filter((a) => a.kind !== "card").map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="field">Date<input type="date" value={date} min={today} onChange={(x) => setDate(x.target.value)} /></label>
        {line?.due && <p className="small muted">{line.name} is due {prettyDate(line.due)}.</p>}
        <p className="small muted">It counts like a bill on its date. Nothing is paid until you tap Paid.</p>
        {err && <p role="alert" className="error">{err}</p>}
        <div className="controls">
          <button className="btn primary" type="submit">{amount ? `Plan ${usd(amount)}` : "Plan payment"}</button>
          {onRemove && <button className="btn" type="button" onClick={onRemove}>Remove plan</button>}
        </div>
      </form>
    </Modal>
  );
}

/**
 * Slice 131 (PBI 38.4, deck slide 21, design A): the payment on its day, an amber card on top of its window (or on
 * Today). Paid records it; Move date picks another day. Amber is used only for money that must leave on a date.
 */
export function PayCard({ p, ws, today, onPaid, onMove }: { p: CardPayment; ws: Workspace; today: string; onPaid: () => void; onMove: (date: string) => void }) {
  const [moving, setMoving] = useState(false);
  const [to, setTo] = useState(p.date < today ? today : p.date);
  const card = ws.accounts.find((a) => a.id === p.cardId);
  const from = ws.accounts.find((a) => a.id === p.fromId)?.name ?? "account";
  const due = card?.card?.dueDay ? nextDue(card.card.dueDay, p.date) : null;
  const w = payWhen(p.date, today);
  const when = w === "today" ? "today" : w === "tomorrow" ? "tomorrow" : w === "overdue" ? `was ${prettyDate(p.date)}` : prettyDate(p.date);
  return (
    <div className="pay-card" data-testid="pay-card" role="group" aria-label={`Card payment ${usd(p.amountMinor)} to ${card?.name ?? "card"}, ${when}`}>
      <span className="pay-kicker"><b aria-hidden="true">$</b> Card payment · {when}</span>
      <strong className="pay-amount">{usd(p.amountMinor)} → {card?.name ?? "card"}</strong>
      <span className="small pay-from">from {from}{due ? ` · due ${prettyDate(due)}` : ""}</span>
      <div className="controls pay-actions">
        <button type="button" className="btn pay-paid" onClick={onPaid}>Paid</button>
        <button type="button" className="btn ghost" onClick={() => setMoving(true)}>Move date</button>
      </div>
      {moving && <Modal open onClose={() => setMoving(false)} title="Move date">
        <form className="grid" style={{ gap: 10 }} aria-label="Move date" onSubmit={(e) => { e.preventDefault(); if (to && to >= today) { setMoving(false); onMove(to); } }}>
          <label className="field">New date<input type="date" value={to} min={today} onChange={(e) => setTo(e.target.value)} /></label>
          {due && <p className="small muted">{card?.name} is due {prettyDate(due)}.</p>}
          <button className="btn primary" type="submit">Move to {to ? prettyDate(to) : "…"}</button>
        </form>
      </Modal>}
    </div>
  );
}
