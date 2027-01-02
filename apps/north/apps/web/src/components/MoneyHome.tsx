/**
 * Slice 149 (PBI 54, the owner's Money design): the top of the Money tab.
 * 1. Net worth ring: every account, cards owed as their own part. "Update balances" sets any of them.
 * 2. Found for you: income NORTH found in the bank files (who pays, how often, what kind), a raise, or a stop.
 *    One tap says yes or no; the answer is kept and never asked again.
 * 3. Breakdown: in, out, owed on cards and kept, each a month.
 * 4. Income: every income per hour, day, week, month, quarter or year, and the total. Tap one to change its
 *    pay, how often, kind, hours, start or stop (with why); "Stop it today"; "+ Add an income".
 * 5. Cards: each card's owed or available, moved by the expenses paid with it since its balance was set.
 * 6. Try a what-if: more income, less spending, a goal; net worth over 12 months. Nothing there is saved.
 * 7. Where it goes: this month's spending by kind.
 * Nothing here deletes a record; every change is one patch and the existing blocks below stay as they were.
 */
import { useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  acceptFind, cardAccount, setBalances, samePairs, mergeAccounts, kindGroups, type SamePair, cardLines, CADENCES, editIncome, findIncome, HOME_UNITS, incomeRows, netWorth, perUnit, scheduleFor, STOP_REASONS, STREAM_TYPES, worthAhead,
  type Cadence, type HomeUnit, type IncomeFind, type IncomeRow, type MoneyAsk, type MoneyView, type Rule, type StopReason, type StreamType,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { moneyBalances } from "../derive.ts";
import { usd, usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { Modal } from "./ui.tsx";
import { debitHome, newCardPatch } from "./CardAsk.tsx";

const UNIT_KEY = "north.money.unit";
const readUnit = (): HomeUnit => { try { const v = localStorage.getItem(UNIT_KEY) as HomeUnit | null; return v && (HOME_UNITS as readonly string[]).includes(v) ? v : "month"; } catch { return "month"; } };
const UNIT_LABEL: Record<HomeUnit, string> = { hour: "Hour", day: "Day", week: "Week", month: "Month", quarter: "Quarter", year: "Year" };
const COLORS = ["#45bfff", "#27b07d", "#e4a93a", "#a77bff", "#ff7a6e", "#4d8dff", "#9aa8b8"];
const parse = (s: string) => Math.round(Number(s.replace(/[$,\s]/g, "")) * 100);
const money = (m: number, unit: HomeUnit) => (unit === "hour" || unit === "day" ? usd(Math.round(m)) : usd0(Math.round(m)));
const cadenceText = (c: Cadence | null) => (c === null ? "on its own days" : c === "twice a month" ? "twice a month" : `every ${c}`);
// A balance typed here already holds every expense entered up to this minute.
const nowMinute = () => new Date().toISOString().slice(0, 16);

export function MoneyHome({ ws, today, month }: { ws: Workspace; today: string; month: MoneyView }) {
  const { dispatch } = useStore();
  const [unit, setUnitState] = useState<HomeUnit>(readUnit);
  const setUnit = (u: HomeUnit) => { setUnitState(u); try { localStorage.setItem(UNIT_KEY, u); } catch { /* per device */ } };
  const [sheet, setSheet] = useState<null | { kind: "same"; pair: SamePair } | { kind: "balances" } | { kind: "income"; ruleId: string | null } | { kind: "card"; id: string | null }>(null);
  const [msg, setMsg] = useState("");
  const [undo, setUndo] = useState<null | Partial<Workspace>>(null);
  const ask: MoneyAsk = ws.moneyAsk ?? {};
  const streams = ws.incomeStreams ?? [];

  const { balances, asOf } = useMemo(() => moneyBalances(ws, today), [ws, today]);
  const nw = useMemo(() => netWorth(ws.accounts, balances, ws.currency), [ws.accounts, balances, ws.currency]);
  const finds = useMemo(() => findIncome({ transactions: ws.transactions, rules: ws.rules, streams, answered: ask.answered, today }), [ws.transactions, ws.rules, streams, ask.answered, today]);
  const inc = useMemo(() => incomeRows(ws.rules, streams, ask, today), [ws.rules, streams, ask, today]);
  const cards = useMemo(() => cardLines(ws.accounts, balances, ws.cardPayments ?? [], today), [ws.accounts, balances, ws.cardPayments, today]);
  const inMonth = Math.round(inc.runningYearMinor / 12);
  const outMonth = month.ofMinor ?? month.spentMinor;
  const pairs = useMemo(() => samePairs(ws.accounts, ask.notSame), [ws.accounts, ask.notSame]);
  const lastDate = Object.values(asOf).filter(Boolean).sort().pop() ?? null;

  const answer = (f: IncomeFind, yes: boolean, type?: StreamType) => {
    const answered = [...new Set([...(ask.answered ?? []), f.key])];
    if (!yes) { dispatch({ type: "patch", patch: { moneyAsk: { ...ask, answered } } }); setMsg("Got it. NORTH won't ask about that again."); return; }
    const out = acceptFind({ ...f, ...(type ? { type } : {}) }, { rules: ws.rules, streams, currency: ws.currency, today });
    dispatch({ type: "patch", patch: { rules: out.rules, incomeStreams: out.streams, moneyAsk: { ...ask, answered } } });
    setMsg(f.kind === "new" ? `${f.rule?.name ?? "Income"} added. Tap it below to change anything.` : f.kind === "change" ? `Pay updated to ${usd(f.payMinor ?? 0)}.` : `Stopped on ${prettyDate(f.date ?? today)}. You can start it again below.`);
  };

  return (
    <div className="mh" data-testid="money-home">
      <div className="mh-grid">
        <Ring nw={nw} lastDate={lastDate} onUpdate={() => setSheet({ kind: "balances" })} />
        <div className="mh-col">
          {finds.length > 0 && <section className="mh-found" aria-labelledby="mh-found-h" data-testid="mh-found">
            <h3 id="mh-found-h" className="kicker">Found for you</h3>
            {finds.slice(0, 4).map((f) => <FoundCard key={f.key} f={f} onAnswer={answer} />)}
            {finds.length > 4 && <p className="small muted">{finds.length - 4} more after these.</p>}
          </section>}
          {pairs.length > 0 && <section className="mh-found" aria-labelledby="mh-same-h" data-testid="mh-same">
            <h3 id="mh-same-h" className="kicker">Same account?</h3>
            {pairs.map((p) => (
              <div key={p.key} className="mh-find" data-testid="mh-same-card">
                <p className="small">You have two {p.kind === "card" ? "credit cards" : `${p.kind} accounts`}: <b>{p.drop.name}</b> {usd(shownBal(p.drop, balances))} and <b>{p.keep.name}</b> {usd(shownBal(p.keep, balances))}. Both count in your total. Are they the same account?</p>
                <div className="controls">
                  <button type="button" className="btn primary" data-testid="mh-same-yes" onClick={() => setSheet({ kind: "same", pair: p })}>Yes, combine them</button>
                  <button type="button" className="btn ghost" data-testid="mh-same-no" onClick={() => { dispatch({ type: "patch", patch: { moneyAsk: { ...ask, notSame: [...(ask.notSame ?? []), p.key] } } }); setMsg(`Kept apart. Both stay in your ${p.kind} total.`); }}>No, they're different</button>
                </div>
              </div>))}
          </section>}
          <div className="mh-tiles" data-testid="mh-tiles">
            <Tile label="In a month" value={usd0(inMonth)} testid="mh-in" />
            <Tile label="Out a month" value={usd0(outMonth)} testid="mh-out" />
            <Tile label="Owed on cards" value={usd0(nw.owedMinor)} testid="mh-owed" />
            <Tile label="Kept a month" value={usd0(inMonth - outMonth)} bad={inMonth - outMonth < 0} testid="mh-kept" />
          </div>
        </div>
      </div>
      {msg && <p className="small" role="status" data-testid="mh-msg">{msg}{undo && <>{" "}<button type="button" className="btn ghost" data-testid="mh-undo" onClick={() => { dispatch({ type: "patch", patch: undo }); setUndo(null); setMsg("Undone: both accounts are back as they were."); }}>Undo</button></>}</p>}

      <section className="mh-sec" aria-labelledby="mh-inc-h" data-testid="mh-income">
        <div className="mh-head"><h3 id="mh-inc-h">Income</h3>
          <button type="button" className="btn ghost" data-testid="mh-add-income" onClick={() => setSheet({ kind: "income", ruleId: null })}>+ Add an income</button></div>
        <div className="seg mh-units" role="group" aria-label="Show income per">
          {HOME_UNITS.map((u) => <button key={u} type="button" aria-pressed={unit === u} data-testid={`mh-unit-${u}`} onClick={() => setUnit(u)}>{UNIT_LABEL[u]}</button>)}
        </div>
        {inc.rows.length === 0 ? <p className="small muted" data-testid="mh-no-income">No income yet. Add one, or import a bank file and NORTH will find it.</p>
          : <ul className="mh-rows">{inc.rows.map((r) => (
            <li key={r.ruleId}><button type="button" className={`mh-row ${r.state}`} data-testid="mh-income-row" onClick={() => setSheet({ kind: "income", ruleId: r.ruleId })}>
              <span className="mh-row-what"><b>{r.name}</b><span className="small muted">{r.type ?? "Kind not set"} · {usd(r.payMinor)} {cadenceText(r.cadence)}{stateText(r)}</span></span>
              <b className="num" data-testid="mh-income-rate">{r.state === "stopped" ? "—" : money(perUnit(r.yearMinor, unit, r.hoursPerWeek), unit)}<small className="muted"> /{unit}</small></b>
            </button></li>))}</ul>}
        {inc.rows.length > 0 && <p className="mh-total" data-testid="mh-income-total"><span>Total running now</span>
          <b className="num">{money(perUnit(inc.runningYearMinor, unit, 40), unit)}<small className="muted"> /{unit}</small></b></p>}
        {unit === "hour" && <p className="small muted">An hour is the year over the hours a week you set on each income (40 if not set); the total uses 40.</p>}
      </section>

      <section className="mh-sec" aria-labelledby="mh-cards-h" data-testid="mh-cards">
        <div className="mh-head"><h3 id="mh-cards-h">Cards</h3>
          <button type="button" className="btn ghost" data-testid="mh-add-card" onClick={() => setSheet({ kind: "card", id: null })}>+ Add a card</button></div>
        {cards.length === 0 ? <p className="small muted">No cards yet. Add one here, or when you add an expense.</p>
          : <div className="mh-cardtiles">{cards.map((c) => (
            <button key={c.id} type="button" className={`mh-cardtile ${c.type}`} data-testid="mh-card" onClick={() => setSheet({ kind: "card", id: c.id })}>
              <span className="small muted">{c.type === "credit" ? "Credit · owed" : `Debit · available${c.fromName ? ` in ${c.fromName}` : ""}`}</span>
              <b>{c.name}</b><b className="num">{usd(c.balanceMinor)}</b>
            </button>))}</div>}
      </section>

      <WhatIf worth={nw.worthMinor} inMonth={inMonth} outMonth={outMonth} />
      <WhereDonut month={month} />

      {sheet?.kind === "same" && <SameSheet ws={ws} today={today} pair={sheet.pair} balances={balances} onClose={() => setSheet(null)} onDone={(before, text) => { setSheet(null); setUndo(before); setMsg(text); }} />}
      {sheet?.kind === "balances" && <BalancesSheet ws={ws} today={today} balances={balances} onClose={() => setSheet(null)} onSaved={(n) => { setSheet(null); setMsg(`${n} ${n === 1 ? "balance" : "balances"} set. Expenses paid by card move them from now.`); }} />}
      {sheet?.kind === "income" && <IncomeSheet ws={ws} today={today} row={inc.rows.find((r) => r.ruleId === sheet.ruleId) ?? null} onClose={() => setSheet(null)} onSaved={(t) => { setSheet(null); setMsg(t); }} />}
      {sheet?.kind === "card" && <CardSheet ws={ws} today={today} line={cards.find((c) => c.id === sheet.id) ?? null} onClose={() => setSheet(null)} onSaved={(t) => { setSheet(null); setMsg(t); }} />}
    </div>
  );
}

const stateText = (r: IncomeRow) => r.state === "stops" ? ` · stops ${prettyDate(r.end!)}` : r.state === "stopped" ? ` · stopped${r.end ? ` ${prettyDate(r.end)}` : ""}${r.stopReason ? ` (${r.stopReason.toLowerCase()})` : ""}` : r.state === "not yet" ? ` · starts ${prettyDate(r.start!)}` : "";

function Tile({ label, value, bad, testid }: { label: string; value: string; bad?: boolean; testid: string }) {
  return <div className="mh-tile" data-testid={testid}><span className="small muted">{label}</span><b className={`num ${bad ? "bad" : ""}`}>{value}</b></div>;
}

function Ring({ nw, lastDate, onUpdate }: { nw: ReturnType<typeof netWorth>; lastDate: string | null; onUpdate: () => void }) {
  const total = nw.parts.reduce((s, p) => s + p.minor, 0);
  const R = 52, C = 2 * Math.PI * R;
  let at = 0;
  return (
    <section className="mh-ring" aria-labelledby="mh-ring-h" data-testid="mh-ring">
      <h3 id="mh-ring-h" className="kicker">Net worth</h3>
      <div className="mh-ring-wrap">
        <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={`Net worth ${usd0(nw.worthMinor)}`}>
          <circle cx="70" cy="70" r={R} fill="none" stroke="var(--line)" strokeWidth="14" />
          {total > 0 && nw.parts.map((p, i) => {
            const len = (p.minor / total) * C, gap = nw.parts.length > 1 ? Math.min(2, len / 2) : 0;
            const el = <circle key={p.id} cx="70" cy="70" r={R} fill="none" stroke={p.kind === "owed" ? "var(--danger)" : COLORS[i % COLORS.length]} strokeWidth="14"
              strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-at} transform="rotate(-90 70 70)" />;
            at += len; return el;
          })}
          <text x="70" y="66" textAnchor="middle" className="mh-ring-big" data-testid="mh-worth">{usd0(nw.worthMinor)}</text>
          <text x="70" y="86" textAnchor="middle" className="mh-ring-small">net worth</text>
        </svg>
        <ul className="mh-legend">{nw.parts.map((p, i) => (
          <li key={p.id}><i style={{ background: p.kind === "owed" ? "var(--danger)" : COLORS[i % COLORS.length] }} /><span>{p.name}</span><b className="num">{p.kind === "owed" ? "−" : ""}{usd0(p.minor)}</b></li>))}
          {nw.parts.length === 0 && <li className="muted small">No balances yet.</li>}</ul>
      </div>
      <p className="small muted">{lastDate ? `From your records up to ${prettyDate(lastDate)}, plus card expenses since.` : "Set your balances to start."}</p>
      <p className="small"><button type="button" className="btn ghost" data-testid="mh-update-balances" onClick={onUpdate}>Update balances</button></p>
    </section>
  );
}

function FoundCard({ f, onAnswer }: { f: IncomeFind; onAnswer: (f: IncomeFind, yes: boolean, type?: StreamType) => void }) {
  const [type, setType] = useState<StreamType>(f.type ?? "Other");
  return (
    <div className="mh-find" data-testid="mh-find">
      <b>{f.title}</b>
      <p className="small muted">{f.why}</p>
      {f.kind === "new" && <label className="field small">Kind of income<select value={type} data-testid="mh-find-type" onChange={(e) => setType(e.target.value as StreamType)}>
        {STREAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>}
      <div className="controls">
        <button type="button" className="btn primary" data-testid="mh-find-yes" onClick={() => onAnswer(f, true, f.kind === "new" ? type : undefined)}>{f.kind === "new" ? "Yes, add it" : f.kind === "change" ? "Yes, update" : "Yes, it stopped"}</button>
        <button type="button" className="btn ghost" data-testid="mh-find-no" onClick={() => onAnswer(f, false)}>No</button>
      </div>
    </div>
  );
}

const shownBal = (a: { id: string; kind: string }, balances: Record<string, number>) => (a.kind === "card" ? Math.max(0, -(balances[a.id] ?? 0)) : balances[a.id] ?? 0);

/** Slice 163: combine two accounts of one kind. You pick which balance is right; everything else moves; Undo after. */
function SameSheet({ ws, today, pair, balances, onClose, onDone }: { ws: Workspace; today: string; pair: SamePair; balances: Record<string, number>; onClose: () => void; onDone: (before: Partial<Workspace>, text: string) => void }) {
  const { dispatch } = useStore();
  const [mode, setMode] = useState<"keep" | "add">("keep");
  const keepMinor = shownBal(pair.keep, balances), dropMinor = shownBal(pair.drop, balances);
  const merged = useMemo(() => mergeAccounts(ws, pair.drop.id, pair.keep.id), [ws, pair]);
  const keepAfter = useMemo(() => shownBal(pair.keep, moneyBalances({ ...ws, ...merged.patch } as Workspace, today).balances), [ws, merged, pair, today]);
  const result = mode === "add" ? keepMinor + dropMinor : keepAfter;
  const owed = pair.kind === "card";
  return (
    <Modal open onClose={onClose} title={`Combine ${pair.drop.name} into ${pair.keep.name}`}>
      <p className="small muted">{merged.moved === 0 ? `Nothing besides its balance is recorded on ${pair.drop.name}.` : `Everything on ${pair.drop.name} moves to ${pair.keep.name}: ${merged.moved} ${merged.moved === 1 ? "record, bill or cost" : "records, bills and costs"}.`} Then {pair.drop.name} is removed. Which {owed ? "amount owed" : "balance"} is right?</p>
      <div className="seg" role="radiogroup" aria-label="Which balance is right">
        <button type="button" aria-pressed={mode === "keep"} data-testid="mh-same-keep" onClick={() => setMode("keep")}>{pair.keep.name}'s: {usd(keepMinor)}</button>
        <button type="button" aria-pressed={mode === "add"} data-testid="mh-same-add" onClick={() => setMode("add")}>Add both: {usd(keepMinor + dropMinor)}</button>
      </div>
      <p className="small" data-testid="mh-same-result">{pair.keep.name} will {owed ? "owe" : "show"} <b>{usd(result)}</b>{mode === "keep" && keepAfter !== keepMinor ? `, with spending recorded on ${pair.drop.name} since its balance was set` : ""}.</p>
      <div className="controls">
        <button type="button" className="btn primary" data-testid="mh-same-save" onClick={() => {
          const before = Object.fromEntries(Object.keys(merged.patch).map((k) => [k, (ws as unknown as Record<string, unknown>)[k]])) as Partial<Workspace>;
          if (!("moneyAsk" in before)) (before as Record<string, unknown>).moneyAsk = ws.moneyAsk;
          if (!("transactions" in before)) (before as Record<string, unknown>).transactions = ws.transactions;
          let patch = merged.patch as Partial<Workspace>;
          if (mode === "add") {
            const txns = (patch.transactions ?? ws.transactions), ma = (patch.moneyAsk ?? ws.moneyAsk ?? {});
            const out = setBalances((patch.accounts ?? ws.accounts), txns, { [pair.keep.id]: keepMinor + dropMinor }, today, nowMinute(), ma.balanceAt);
            patch = { ...patch, transactions: out.transactions as Workspace["transactions"], moneyAsk: { ...ma, balanceAt: out.balanceAt } };
          }
          dispatch({ type: "patch", patch });
          onDone(before, `Combined: ${pair.drop.name} is now part of ${pair.keep.name}, ${usd(result)}${owed ? " owed" : ""}.`);
        }}>Combine</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

function BalancesSheet({ ws, today, balances, onClose, onSaved }: { ws: Workspace; today: string; balances: Record<string, number>; onClose: () => void; onSaved: (n: number) => void }) {
  const { dispatch } = useStore();
  const accts = ws.accounts.filter((a) => a.currency === ws.currency);
  const shown = (id: string, kind: string) => ((kind === "card" ? Math.max(0, -(balances[id] ?? 0)) : balances[id] ?? 0) / 100).toFixed(2);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(accts.map((a) => [a.id, shown(a.id, a.kind)])));
  const changed = accts.filter((a) => vals[a.id] !== shown(a.id, a.kind));
  const bad = changed.some((a) => !Number.isFinite(parse(vals[a.id] ?? "")) || (vals[a.id] ?? "").trim() === "");
  return (
    <Modal open onClose={onClose} title="Update balances">
      <p className="small muted">Type what each account shows today. For a credit card, type what you owe. Only the ones you change are saved, as a balance for today.</p>
      {accts.length === 0 && <p className="small">No accounts yet. Add a card below, or import a bank file.</p>}
      {kindGroups(accts, balances).map((g) => <fieldset key={g.kind} className="mh-balgroup" data-testid={`mh-balgroup-${g.kind}`}>
        <legend className="mh-balgroup-h"><span>{g.word}{g.accounts.length > 1 ? ` · ${g.accounts.length} accounts` : ""}</span>
          <b className="num" data-testid={`mh-baltotal-${g.kind}`}>{usd(g.totalMinor)}{g.kind === "card" ? " owed" : ""}</b></legend>
        {g.accounts.map((a) => <label key={a.id} className="field">{a.name}{g.kind === "card" ? <span className="small muted"> owed</span> : null}
          <input inputMode="decimal" value={vals[a.id] ?? ""} data-testid={`mh-bal-${a.id}`} onChange={(e) => setVals({ ...vals, [a.id]: e.target.value })} /></label>)}
      </fieldset>)}
      <div className="controls">
        <button type="button" className="btn primary" disabled={changed.length === 0 || bad} data-testid="mh-bal-save" onClick={() => {
          const out = setBalances(ws.accounts, ws.transactions, Object.fromEntries(changed.map((a) => [a.id, parse(vals[a.id]!)])), today, nowMinute(), ws.moneyAsk?.balanceAt);
          dispatch({ type: "patch", patch: { transactions: out.transactions as Workspace["transactions"], moneyAsk: { ...(ws.moneyAsk ?? {}), balanceAt: out.balanceAt } } });
          onSaved(changed.length);
        }}>Save balances</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

function IncomeSheet({ ws, today, row, onClose, onSaved }: { ws: Workspace; today: string; row: IncomeRow | null; onClose: () => void; onSaved: (t: string) => void }) {
  const { dispatch } = useStore();
  const streams = ws.incomeStreams ?? [];
  const [name, setName] = useState(row?.name ?? "");
  const [pay, setPay] = useState(row ? (row.payMinor / 100).toFixed(2) : "");
  const [cadence, setCadence] = useState<Cadence>(row?.cadence ?? "month");
  const [type, setType] = useState<StreamType>(row?.type ?? "W-2");
  const [hours, setHours] = useState(String(row?.hoursPerWeek ?? 40));
  const [start, setStart] = useState(row?.start ?? (row ? "" : today));
  const [end, setEnd] = useState(row?.end ?? "");
  const [reason, setReason] = useState<StopReason>(row?.stopReason ?? "Job ended");
  const [err, setErr] = useState("");
  const payMinor = parse(pay);
  const h = Number(hours);
  const ok = name.trim().length > 0 && Number.isFinite(payMinor) && payMinor > 0 && Number.isFinite(h) && h > 0 && h <= 100;
  const year = Number.isFinite(payMinor) && payMinor > 0 ? payMinor * ({ week: 52, "2 weeks": 26, "twice a month": 24, month: 12, year: 1 } as const)[cadence] : 0;

  const save = (stopToday = false) => {
    try {
      const e = stopToday ? today : end || null;
      const ask: MoneyAsk = { ...(ws.moneyAsk ?? {}) };
      let rules: Rule[], incomeStreams = streams;
      let id: string;
      if (row) {
        id = row.ruleId;
        const out = editIncome({ rules: ws.rules, streams, ruleId: id, today, patch: { payMinor, cadence, type, start: start || null, end: e } });
        rules = out.rules.map((r) => (r.id === id ? { ...r, name: name.trim().slice(0, 60) } : r)); incomeStreams = out.streams;
      } else {
        id = `inc:own-${crypto.randomUUID().slice(0, 8)}`;
        const first = start || today;
        const acct = ws.accounts.find((a) => a.kind === "checking")?.id ?? ws.accounts[0]?.id ?? "chk";
        const r: Rule = { id, kind: "income", amountMinor: payMinor, currency: ws.currency, accountId: acct, schedule: scheduleFor(cadence, first), certainty: "committed", category: "income", name: name.trim().slice(0, 60), effectiveFrom: first, ...(e ? { effectiveTo: e } : {}) };
        if (e && e < first) throw new Error("The stop date is before the start");
        rules = [...ws.rules, r]; incomeStreams = [...streams, { id: `stream-${id}`, ruleId: id, type }];
      }
      ask.hours = { ...(ask.hours ?? {}), [id]: h };
      const reasons = { ...(ask.stopReasons ?? {}) };
      if (e) reasons[id] = reason; else delete reasons[id];
      ask.stopReasons = reasons;
      dispatch({ type: "patch", patch: { rules, incomeStreams, moneyAsk: ask } });
      onSaved(stopToday ? `${name.trim()} stops today (${reason.toLowerCase()}).` : row ? `${name.trim()} saved.` : `${name.trim()} added.`);
    } catch (x) { setErr(x instanceof Error ? x.message : "That can't be saved"); }
  };

  return (
    <Modal open onClose={onClose} title={row ? `Change ${row.name}` : "Add an income"}>
      <label className="field">Name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Day job" data-testid="mh-inc-name" /></label>
      <label className="field">Each pay, what reaches your account (USD)<input inputMode="decimal" value={pay} onChange={(e) => setPay(e.target.value)} data-testid="mh-inc-pay" /></label>
      <label className="field">How often<select value={cadence} onChange={(e) => setCadence(e.target.value as Cadence)} data-testid="mh-inc-cadence">
        {CADENCES.map((c) => <option key={c} value={c}>{c === "twice a month" ? "Twice a month" : `Every ${c}`}</option>)}</select></label>
      <label className="field">Kind<select value={type} onChange={(e) => setType(e.target.value as StreamType)} data-testid="mh-inc-type">
        {STREAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
      <label className="field">Hours a week (for the hourly rate)<input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} data-testid="mh-inc-hours" /></label>
      {year > 0 && <p className="small muted" data-testid="mh-inc-rates">{HOME_UNITS.map((u) => `${money(perUnit(year, u, h > 0 ? h : 40), u)}/${u}`).join(" · ")}</p>}
      <label className="field">Started on<input type="date" value={start} onChange={(e) => setStart(e.target.value)} data-testid="mh-inc-start" /></label>
      <label className="field">Stops on (leave empty if it keeps going)<input type="date" value={end} onChange={(e) => setEnd(e.target.value)} data-testid="mh-inc-end" /></label>
      {(end || row?.state === "running" || row?.state === "stops") && <label className="field">Why it stops<select value={reason} onChange={(e) => setReason(e.target.value as StopReason)} data-testid="mh-inc-reason">
        {STOP_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>}
      {err && <p className="small over-text" role="alert">{err}</p>}
      <div className="controls">
        <button type="button" className="btn primary" disabled={!ok} data-testid="mh-inc-save" onClick={() => save()}>{row ? "Save" : "Add income"}</button>
        {row && (row.state === "running" || row.state === "stops") && <button type="button" className="btn" disabled={!ok} data-testid="mh-inc-stop" onClick={() => save(true)}>Stop it today</button>}
        {row && row.state === "stopped" && <button type="button" className="btn" disabled={!ok} data-testid="mh-inc-restart" onClick={() => { setEnd(""); setStart(today); }}>Start it again</button>}
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

function CardSheet({ ws, today, line, onClose, onSaved }: { ws: Workspace; today: string; line: ReturnType<typeof cardLines>[number] | null; onClose: () => void; onSaved: (t: string) => void }) {
  const { dispatch } = useStore();
  const [name, setName] = useState("");
  const [type, setType] = useState<"credit" | "debit">("credit");
  const [bal, setBal] = useState(line ? (line.balanceMinor / 100).toFixed(2) : "");
  const [err, setErr] = useState("");
  const minor = parse(bal);
  const home = line ? null : debitHome(ws, today);
  const reuse = !line && type === "debit" && Boolean(home?.known);   // slice 162: the checking balance is already set; don't ask again
  const ok = (reuse || (bal.trim() !== "" && Number.isFinite(minor) && minor >= 0)) && (line !== null || name.trim().length > 0);
  return (
    <Modal open onClose={onClose} title={line ? line.name : "Add a card"}>
      {!line && <>
        <label className="field">Card name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Blue card" data-testid="mh-card-name" /></label>
        <div className="seg" role="radiogroup" aria-label="Kind of card">
          <button type="button" aria-pressed={type === "credit"} data-testid="mh-card-credit" onClick={() => setType("credit")}>Credit</button>
          <button type="button" aria-pressed={type === "debit"} data-testid="mh-card-debit" onClick={() => setType("debit")}>Debit</button>
        </div>
      </>}
      {reuse && home ? <p className="small muted" data-testid="mh-card-uses">Uses the {home.acct.name} balance you already set: {usd(home.balanceMinor)}. Change it with Update balances.</p>
        : <label className="field">{(line?.type ?? type) === "credit" ? "Owed on it now" : line?.type === "debit" ? `Money in ${ws.accounts.find((a) => a.id === cardAccount(line.id))?.name ?? "its account"} now` : "Money available on it now"}
        <input inputMode="decimal" value={bal} onChange={(e) => setBal(e.target.value)} data-testid="mh-card-bal" /></label>}
      {line?.type === "debit" && <p className="small muted" data-testid="mh-card-shared">This is the same balance as {ws.accounts.find((a) => a.id === cardAccount(line.id))?.name ?? "its account"} in Update balances and Accounts.</p>}
      <p className="small muted">From now on, every expense you add with this card moves this number.</p>
      {err && <p className="small over-text" role="alert">{err}</p>}
      <div className="controls">
        <button type="button" className="btn primary" disabled={!ok} data-testid="mh-card-save" onClick={() => {
          try {
            const ask: MoneyAsk = { ...(ws.moneyAsk ?? {}) };
            if (line) {
              const acct = ws.accounts.find((a) => a.id === cardAccount(line.id));
              if (!acct) throw new Error("That card is no longer here");
              const out = setBalances(ws.accounts, ws.transactions, { [acct.id]: minor }, today, nowMinute(), ask.balanceAt);
              dispatch({ type: "patch", patch: { transactions: out.transactions as Workspace["transactions"], moneyAsk: { ...ask, balanceAt: out.balanceAt } } });
              onSaved(`${line.name}: ${usd(minor)} ${line.type === "credit" ? "owed" : "available"}.`);
            } else {
              const made = newCardPatch(ws, today, { name, type, balMinor: minor }, ask);
              dispatch({ type: "patch", patch: { ...made.patch, moneyAsk: ask } });
              onSaved(`${name.trim()} added as a ${type} card.`);
            }
          } catch (x) { setErr(x instanceof Error ? x.message : "That can't be saved"); }
        }}>Save</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

function WhatIf({ worth, inMonth, outMonth }: { worth: number; inMonth: number; outMonth: number }) {
  const [add, setAdd] = useState(""); const [cut, setCut] = useState(""); const [goal, setGoal] = useState(""); const [months, setMonths] = useState("6");
  const n = (s: string) => { const v = parse(s); return Number.isFinite(v) && v > 0 ? v : 0; };
  const g = n(goal), m = Math.max(1, Math.min(12, Math.round(Number(months)) || 6));
  const base = worthAhead(worth, inMonth, outMonth, { addMinor: 0, cutMinor: 0 });
  const line = worthAhead(worth, inMonth, outMonth, { addMinor: n(add), cutMinor: n(cut), ...(g ? { goal: { minor: g, inMonths: m } } : {}) });
  const lo = Math.min(...base, ...line), hi = Math.max(...base, ...line), span = Math.max(1, hi - lo);
  const pt = (v: number, i: number) => `${(i / 12) * 300},${90 - ((v - lo) / span) * 80}`;
  const changed = n(add) > 0 || n(cut) > 0 || g > 0;
  return (
    <section className="mh-sec" aria-labelledby="mh-wi-h" data-testid="mh-whatif">
      <h3 id="mh-wi-h">Try a what-if</h3>
      <div className="mh-wi-fields">
        <label className="field small">More income a month<input inputMode="decimal" value={add} onChange={(e) => setAdd(e.target.value)} placeholder="0" data-testid="mh-wi-add" /></label>
        <label className="field small">Spend less a month<input inputMode="decimal" value={cut} onChange={(e) => setCut(e.target.value)} placeholder="0" data-testid="mh-wi-cut" /></label>
        <label className="field small">A goal that costs<input inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="0" data-testid="mh-wi-goal" /></label>
        <label className="field small">In month (1–12)<input inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} data-testid="mh-wi-month" /></label>
      </div>
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="mh-wi-chart" role="img" aria-label={`Net worth in 12 months: ${usd0(line[12]!)}${changed ? `, ${usd0(base[12]!)} without the what-if` : ""}`}>
        <polyline points={base.map(pt).join(" ")} fill="none" stroke="var(--muted)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray={changed ? "4 4" : undefined} />
        {changed && <polyline points={line.map(pt).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
      </svg>
      <p className="small" data-testid="mh-wi-result">In 12 months: <b className="num">{usd0(line[12]!)}</b>{changed ? <> · without the what-if <span className="num">{usd0(base[12]!)}</span> · <b className="num">{line[12]! - base[12]! >= 0 ? "+" : ""}{usd0(line[12]! - base[12]!)}</b></> : ` at today's ${usd0(inMonth - outMonth)} kept a month`}</p>
      <p className="small muted">Only a try: nothing here is saved or changes your plan.</p>
    </section>
  );
}

function WhereDonut({ month }: { month: MoneyView }) {
  const kinds = month.kinds.filter((k) => k.amountMinor > 0);
  const top = kinds.slice(0, 6), rest = kinds.slice(6).reduce((s, k) => s + k.amountMinor, 0);
  const parts = [...top.map((k) => ({ label: k.label, minor: k.amountMinor })), ...(rest > 0 ? [{ label: "Other", minor: rest }] : [])];
  const total = parts.reduce((s, p) => s + p.minor, 0);
  const R = 40, C = 2 * Math.PI * R;
  let at = 0;
  return (
    <section className="mh-sec" aria-labelledby="mh-where-h" data-testid="mh-where">
      <h3 id="mh-where-h">Where it goes this month</h3>
      {total === 0 ? <p className="small muted">Nothing spent or expected this month yet.</p> : <div className="mh-ring-wrap">
        <svg viewBox="0 0 110 110" width="110" height="110" role="img" aria-label={`${usd0(total)} this month`}>
          {parts.map((p, i) => { const len = (p.minor / total) * C, gap = parts.length > 1 ? Math.min(2, len / 2) : 0;
            const el = <circle key={p.label} cx="55" cy="55" r={R} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="12" strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-at} transform="rotate(-90 55 55)" />;
            at += len; return el; })}
          <text x="55" y="59" textAnchor="middle" className="mh-ring-small">{usd0(total)}</text>
        </svg>
        <ul className="mh-legend">{parts.map((p, i) => <li key={p.label}><i style={{ background: COLORS[i % COLORS.length] }} /><span>{p.label}</span><b className="num">{usd0(p.minor)}</b></li>)}</ul>
      </div>}
    </section>
  );
}
