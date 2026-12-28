/**
 * Slice 134 (PBI 8.2, deck slide 17, dashboard B "What-if: open a box"; owner pick 2026-12-28: B one tap away
 * from A). Each choice waits as a closed box. Open one to see where yes or no leads: cash at the end of that
 * month and Safe to spend today. Tried choices add up. Playing never changes your money; Apply writes the path,
 * with Undo. Maybe-money stays apart.
 */
import { useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { applyPath, cardLines, monthEnd, snapshot, whatIfChoices, type WhatIfChoice, type WhatIfPath, type WhatIfState } from "@north/domain";
import { useStore } from "../store.tsx";
import { whatIfMeasure } from "../derive.ts";
import { usd0 } from "../fmt.ts";
import { nowISO, prettyDate } from "../time.ts";

type Undo = Pick<Workspace, "goals" | "cardPayments" | "transactions">;
const money = (m: number | null) => (m === null ? "Unknown" : usd0(Math.max(0, m)));

export function WhatIf({ ws, today }: { ws: Workspace; today: string }) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<string | null>(null);
  const [path, setPath] = useState<WhatIfPath>({});
  const [msg, setMsg] = useState<{ text: string; undo?: Undo } | null>(null);
  const state: WhatIfState = useMemo(() => ({ accounts: ws.accounts, transactions: ws.transactions, goals: ws.goals ?? [], cardPayments: ws.cardPayments ?? [] }), [ws]);
  const choices = useMemo(() => {
    const snap = snapshot(ws.accounts, ws.transactions.filter((t) => t.date <= today && t.status !== "projected"), ws.currency);
    return whatIfChoices(state, cardLines(ws.accounts, snap.balances, state.cardPayments, today), today);
  }, [ws, state, today]);
  const end = monthEnd(today);
  const withPath = (p: WhatIfPath): Workspace => ({ ...ws, ...applyPath(state, choices, p, today, nowISO()) }) as Workspace;
  const measure = (p: WhatIfPath, date: string) => whatIfMeasure(Object.keys(p).length ? withPath(p) : ws, today, date);
  const tried = choices.filter((c) => path[c.id] !== undefined && path[c.id] !== c.now);
  const head = useMemo(() => (open ? { now: measure({}, end), path: tried.length ? measure(path, end) : null } : null), [open, ws, path, choices]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = () => {
    const next = applyPath(state, choices, path, today, nowISO());
    const undo: Undo = { goals: ws.goals, cardPayments: ws.cardPayments, transactions: ws.transactions };
    dispatch({ type: "patch", patch: { goals: [...next.goals], cardPayments: [...next.cardPayments], transactions: [...next.transactions] } });
    setMsg({ text: `Applied ${tried.length} choice${tried.length === 1 ? "" : "s"} to Money and Plan.`, undo });
    setPath({}); setBox(null);
  };

  return (
    <div className="whatif-wrap">
      <button type="button" className="calm-line calm-whatif" data-testid="whatif-open" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="calm-k">Try a what-if</span>
        {!open && <span className="calm-v">{choices.length ? `${choices.length} choice${choices.length === 1 ? " is" : "s are"} waiting` : "Nothing is waiting"}</span>}
        <span className="calm-go" aria-hidden="true">{open ? "⌃" : "›"}</span>
      </button>
      {open && head && (
        <section className="whatif" data-testid="whatif" aria-label="What-if">
          <p className="wi-head" data-testid="wi-head"><span className="calm-label">Cash on {prettyDate(end)}</span> <b className="num">{usd0(head.now.cashMinor)}</b> <span className="small muted">if nothing changes</span>
            {head.path && <span className="wi-path" data-testid="wi-path"> · with your choices <b className="num">{usd0(head.path.cashMinor)}</b></span>}</p>
          {choices.length
            ? <p className="small">{choices.length} choice{choices.length === 1 ? " is" : "s are"} waiting. Open one:</p>
            : <p className="small muted">No choices are waiting. An undecided goal, a card due or a savings account brings one here.</p>}
          <ul className="wi-boxes">
            {choices.map((c) => <Box key={c.id} c={c} path={path} isOpen={box === c.id} onToggle={() => setBox(box === c.id ? null : c.id)}
              measure={measure} onPick={(yes) => { const p = { ...path }; if (yes === c.now) delete p[c.id]; else p[c.id] = yes; setPath(p); setBox(null); }} />)}
          </ul>
          <div className="wi-foot">
            <span className="small muted">Nothing real until Apply.</span>
            {tried.length > 0 && <button type="button" className="btn primary" data-testid="wi-apply" onClick={apply}>Apply {tried.length} choice{tried.length === 1 ? "" : "s"}</button>}
          </div>
        </section>)}
      {msg && <p className="small" role="status" data-testid="wi-msg">{msg.text}{msg.undo && <> <button type="button" className="btn ghost" onClick={() => {
        dispatch({ type: "patch", patch: msg.undo! }); setMsg({ text: "Undone: Money and Plan are back as they were." }); }}>Undo</button></>}</p>}
    </div>
  );
}

function Box({ c, path, isOpen, onToggle, measure, onPick }: { c: WhatIfChoice; path: WhatIfPath; isOpen: boolean; onToggle: () => void;
  measure: (p: WhatIfPath, date: string) => { cashMinor: number; safePerDayMinor: number | null }; onPick: (yes: boolean) => void }) {
  const tryingFlip = path[c.id] !== undefined && path[c.id] !== c.now;
  const date = monthEnd(c.date);
  const rows = useMemo(() => {
    if (!isOpen) return null;
    const rest = { ...path }; delete rest[c.id];
    return { before: measure(rest, date), after: measure({ ...rest, [c.id]: !c.now }, date) };
  }, [isOpen, path]); // eslint-disable-line react-hooks/exhaustive-deps
  const flipLabel = c.now ? "Try no" : "Try yes";
  return (
    <li className={`wi-box${isOpen ? " open" : ""}`} data-testid="wi-box" data-id={c.id}>
      <button type="button" className="wi-title" aria-expanded={isOpen} onClick={onToggle}>
        <span aria-hidden="true">{isOpen ? "🎁" : "?"}</span> <b>{c.title}</b>
        {tryingFlip && <span className="chip" data-testid="wi-trying">Trying: {c.now ? "no" : "yes"}</span>}
      </button>
      {rows && <div className="wi-body">
        <dl className="wi-rows">
          <div><dt>Cash on {prettyDate(date)}</dt><dd className="num" data-testid="wi-cash">{usd0(rows.before.cashMinor)} → {usd0(rows.after.cashMinor)}</dd></div>
          <div><dt>Safe to spend/day</dt><dd className="num" data-testid="wi-safe">{money(rows.before.safePerDayMinor)} → {money(rows.after.safePerDayMinor)}</dd></div>
        </dl>
        <p className="small muted">{c.now ? "Counted now." : "Not counted now."} The arrow shows {c.now ? "no" : "yes"}.</p>
        <div className="wi-acts">
          <button type="button" className="btn" onClick={() => onPick(c.now)}>Keep it</button>
          <button type="button" className="btn primary" onClick={() => onPick(!c.now)}>{flipLabel}</button>
        </div>
      </div>}
    </li>
  );
}
