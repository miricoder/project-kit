/**
 * Slice 95: the day at a glance, at the top of Plan → Windows. Time (planned, done, how
 * efficient, time bank) and money (plan costs spent and still planned on the day) side by
 * side, with the owner's daily spending limit and an alert when the day goes over it.
 */
import { useEffect, useState } from "react";
import { budgetStatus, daySpendLines, spentByKind, PLAN_COST_LABEL, type SpendLine, dayCostsOn, dayRests, fmtMin, newDayCost, BILL_REPEATS, type BillRepeat, type DayCost, type TimeWindow, limitFor, setDayLimit, type SpendLimit, type Ledger, type PlanItem } from "@north/domain";
import { usd } from "../fmt.ts";
import { Modal } from "./ui.tsx";
import { notify } from "../reminders.ts";
import { prettyDate, prettyTime } from "../time.ts";
import { useCardAsk } from "./CardAsk.tsx";

const ALERTED = "north-budget-alerted";

export function DaySummary({ items, windows = [], budget, date, today, book, onBudget, dayCosts, onDayCosts, onRepeat }: {
  items: readonly PlanItem[]; windows?: readonly TimeWindow[]; budget: SpendLimit | undefined; date: string; today: string; book: Ledger; onBudget: (b: SpendLimit, note: string) => void;
  /** Slice 114: expenses on a day outside any window or plan (already counted in `items`). */
  dayCosts?: readonly DayCost[]; onDayCosts?: (next: DayCost[], note: string) => void;
  /** Slice 135: an expense that repeats also becomes a bill from the next due day (Once is no bill). */
  onRepeat?: (o: { name: string; amountMinor: number; day: string; repeat: BillRepeat }) => void;
}) {
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  const [seeing, setSeeing] = useState(false);
  const own = dayCostsOn(dayCosts, date);
  const s = budgetStatus(budget, items, date);
  const isToday = date === today;
  const eff = book.scheduled ? Math.round((book.done / book.scheduled) * 100) : null;
  // One phone alert a day when today's spending goes over the limit.
  useEffect(() => {
    if (!isToday || s.state !== "over" || s.limit === null) return;
    let seen: string | null = null;
    try { seen = localStorage.getItem(ALERTED); } catch { /* private window */ }
    if (seen === today) return;
    try { localStorage.setItem(ALERTED, today); } catch { /* still shown on screen */ }
    void notify("Over your daily budget", `Spent ${usd(s.spent)} of your ${usd(s.limit)} limit today.`, `budget-${today}`, "#/plan");
  }, [isToday, s.state, s.spent, s.limit, today]);
  const day = isToday ? "today" : `on ${prettyDate(date, false)}`;
  const tone = s.state === "over" ? "over" : s.state === "warn" || s.state === "close" ? "warn" : "ok";
  return (
    <section className="card day-sum" data-testid="day-summary" aria-label={`Summary ${day}`}>
      <div className="day-sum-head">
        <strong>{isToday ? "Today at a glance" : `${prettyDate(date, false)} at a glance`}</strong>
        <button type="button" className="chip day-sum-limit" data-testid="budget-limit-open" onClick={() => setEdit(true)}
          aria-label={s.limit === null ? "Set a daily spending limit" : `Daily limit ${usd(s.limit)}. Change it`}>
          {s.limit === null ? "Set daily limit" : <>Limit <b data-testid="sum-limit">{usd(s.limit)}</b> ✎</>}
        </button>
      </div>
      <div className="day-sum-grid">
        <div className="day-sum-col" data-testid="sum-time">
          <span className="small muted">Time</span>
          <span><b className="day-sum-big" data-testid="sum-time-done">{fmtMin(book.done)}</b> <span className="small muted">of {fmtMin(book.scheduled)} done</span></span>
          <div className="day-sum-bar" role="presentation"><i style={{ width: `${Math.min(100, eff ?? 0)}%` }} /></div>
          <span className="small muted" data-testid="sum-time-line">
            {eff === null ? "No plans timed yet" : <><b data-testid="sum-efficiency">{eff}%</b> efficient</>}
            {isToday && book.bank > 0 && <> · {fmtMin(book.bank)} banked</>}
            {isToday && book.left > 0 && <> · {fmtMin(book.left)} left</>}
          </span>
          {/* Slice 106: rests taken, and any rest past the time bank (lost time). */}
          {(() => { const r = dayRests(windows, date); if (!r.count) return null;
            return <span className={`small ${book.overdrawn > 0 ? "over-text" : "muted"}`} data-testid="sum-rest">Rest {fmtMin(r.taken)} of {fmtMin(r.planned)} taken
              {r.over > 0 && <> · {fmtMin(r.over)} over</>}{r.back > 0 && <> · {fmtMin(r.back)} back to the bank</>}
              {book.overdrawn > 0 && <> · {fmtMin(book.overdrawn)} past the bank, counted as lost</>}</span>; })()}
        </div>
        <div className={`day-sum-col money-${tone}`} data-testid="sum-money">
          {/* Slice 137: tap what was spent to see each cost, where it came from and when. */}
          <button type="button" className="day-sum-open" data-testid="sum-spent-open" onClick={() => setSeeing(true)}
            aria-label={`Spent ${day} ${usd(s.spent)}${s.planned > 0 ? ` plus ${usd(s.planned)} planned` : ""}. See what it was spent on`}>
            <span className="small muted">Spent {day} <span aria-hidden="true">›</span></span>
            <span><b className="day-sum-big" data-testid="sum-spent">{usd(s.spent)}</b>{s.planned > 0 && <span className="small muted" data-testid="sum-planned"> + {usd(s.planned)} planned</span>}</span>
          </button>
          <div className={`day-sum-bar ${tone}`} role="presentation"><i style={{ width: `${s.limit ? Math.min(100, Math.round((s.pct ?? 0) * 100)) : 0}%` }} /></div>
          <span className="small" data-testid="sum-left">
            {s.limit === null ? <span className="muted">No daily limit</span>
              : s.left! >= 0 ? <><b className={tone === "ok" ? "pos" : "warn-text"}>{usd(s.left!)}</b> <span className="muted">left of {usd(s.limit)}</span></>
                : <b className="over-text">{usd(-s.left!)} over {usd(s.limit)}</b>}
          </span>
          {onDayCosts && <button type="button" className="chip day-sum-add" data-testid="sum-add-expense" onClick={() => setAdding(true)}>+ Expense</button>}
        </div>
      </div>
      {own.length > 0 && <div className="day-sum-own" data-testid="sum-own">
        <span className="small muted">Not in a window</span>
        <ul>{own.map((c) => <li key={c.id} data-testid="sum-own-line">
          <span>{c.text}</span><span className="small muted">{c.status === "spent" ? "spent" : "planned"}</span><b>{usd(c.amountMinor)}</b>
          {onDayCosts && <button type="button" className="chip" aria-label={`Remove ${c.text} ${usd(c.amountMinor)}`} data-testid="sum-own-remove"
            onClick={() => onDayCosts((dayCosts ?? []).filter((x) => x.id !== c.id), `${c.text} ${usd(c.amountMinor)} removed.`)}>✕</button>}
        </li>)}</ul>
      </div>}
      {s.state === "over" && <p className="day-sum-alert over" role="alert" data-testid="budget-alert">Over the daily limit by <b>{usd(-s.left!)}</b>. {s.planned > 0 ? `${usd(s.planned)} more is still planned ${day}.` : "Hold off on more spending to get back on track."}</p>}
      {s.state === "warn" && <p className="day-sum-alert warn" role="status" data-testid="budget-alert">Heads up: with {usd(s.planned)} still planned, {day} would end <b>{usd(s.total - s.limit!)}</b> over the limit.</p>}
      {seeing && <SpentSheet lines={daySpendLines(items, date, windows)} s={s} day={day} title={isToday ? "Spent today" : `Spent on ${prettyDate(date, false)}`} onClose={() => setSeeing(false)} />}
      {adding && onDayCosts && <ExpenseSheet day={date} today={today} onClose={() => setAdding(false)}
        repeats={!!onRepeat}
        onSave={(c, repeat) => {
          const again = repeat !== "once" && onRepeat ? ` It repeats ${BILL_REPEATS.find(([r]) => r === repeat)![1].toLowerCase()}, as a bill from the next due day.` : "";
          onDayCosts([...(dayCosts ?? []), c], `${c.text} ${usd(c.amountMinor)} ${c.status === "spent" ? "spent" : "planned"} ${day}. It counts in the daily limit.${again}`);
          if (again) onRepeat!({ name: c.text, amountMinor: c.amountMinor, day: date, repeat });
          setAdding(false); }} />}
      {edit && <LimitSheet date={date} today={today} current={limitFor(budget, date)} onClose={() => setEdit(false)}
        onSave={(minor, scope) => {
          onBudget(setDayLimit(budget, date, minor, scope), minor > 0
            ? `Daily limit ${usd(minor)} ${scope === "day" ? `for ${prettyDate(date, false)} only` : `from ${date === today ? "today" : prettyDate(date, false)} on`}.`
            : `No daily limit ${scope === "day" ? `on ${prettyDate(date, false)}` : `from ${date === today ? "today" : prettyDate(date, false)} on`}.`);
          setEdit(false);
        }} />}
    </section>
  );
}

/** A cost's time on this device's clock. Times saved without a zone are UTC (they come from toISOString). */
export const lineTime = (at?: string) => {
  if (!at || !at.includes("T")) return "";
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(at) ? at : `${at}Z`);
  return Number.isNaN(d.getTime()) ? "" : prettyTime(d.toISOString());
};
const lineWhere = (l: SpendLine) => (l.storeRun ? "🛒 " : "") + lineWhere0(l);
const lineWhere0 = (l: SpendLine) => l.from === "day" ? "Not in a window" : l.from === "window" ? `In ${l.window}` : l.window ? `${l.plan} · in ${l.window}` : (l.plan ?? "");

/** Slice 137 (owner bug 2026-12-29): the day's spending, cost by cost, earliest first, then what is still planned. */
function SpentSheet({ lines, s, day, title, onClose }: { lines: SpendLine[]; s: ReturnType<typeof budgetStatus>; day: string; title: string; onClose: () => void }) {
  const spent = lines.filter((l) => l.status === "spent"), planned = lines.filter((l) => l.status === "planned");
  const row = (l: SpendLine) => <li key={l.id} className="spent-line" data-testid="spent-line">
    <span className="spent-time small muted">{lineTime(l.at) || "—"}</span>
    <span className="spent-what"><b>{l.text}</b><span className="small muted">{lineWhere(l)}</span></span>
    <b className="spent-amt">{usd(l.amountMinor)}</b>
  </li>;
  return (
    <Modal open onClose={onClose} title={title}>
      <div data-testid="spent-sheet">
        {!lines.length && <p className="small muted">Nothing spent {day} yet.</p>}
        {spent.length > 0 && <ul className="spent-list" data-testid="spent-list">{spent.map(row)}</ul>}
        {planned.length > 0 && <><h3 className="small muted spent-h">Still planned {day}</h3><ul className="spent-list" data-testid="spent-planned">{planned.map(row)}</ul></>}
        {spentByKind(lines).length > 1 && <><h3 className="small muted spent-h">By kind</h3>
          <dl className="spent-sum spent-kinds" data-testid="spent-kinds">{spentByKind(lines).map((k) => <div key={k.kind}><dt>{PLAN_COST_LABEL[k.kind]}</dt><dd>{usd(k.minor)}</dd></div>)}</dl></>}
        <dl className="spent-sum" data-testid="spent-sum">
          <div><dt>Spent</dt><dd>{usd(s.spent)}</dd></div>
          {s.limit !== null && <div><dt>Limit</dt><dd>{usd(s.limit)}</dd></div>}
          {s.limit !== null && <div className={s.left! < 0 ? "over-text" : "pos"}><dt>{s.left! < 0 ? "Over by" : "Left"}</dt><dd>{usd(Math.abs(s.left!))}</dd></div>}
        </dl>
      </div>
    </Modal>
  );
}

export function LimitSheet({ date, today, current, onClose, onSave }: { date: string; today: string; current: number | null; onClose: () => void; onSave: (minor: number, scope: "from" | "day") => void }) {
  const [amt, setAmt] = useState(current ? (current / 100).toFixed(2).replace(/\.00$/, "") : "");
  const [scope, setScope] = useState<"from" | "day">("from");
  const minor = Math.round(Number(amt.replace(/[$,\s]/g, "")) * 100);
  const ok = Number.isFinite(minor) && minor > 0;
  const when = date === today ? "today" : prettyDate(date, false);
  return (
    <Modal open onClose={onClose} title="Daily spending limit">
      <p className="small muted">Plan costs marked spent count against it. You get an alert when a day goes over.</p>
      <label className="field">Limit per day (USD)<input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="60" data-autofocus data-testid="budget-limit-amount" /></label>
      <div className="day-sum-scope" role="radiogroup" aria-label="Which days">
        <label className="check"><input type="radio" name="limit-scope" checked={scope === "from"} onChange={() => setScope("from")} data-testid="budget-scope-from" /> Every day from {when} on</label>
        <label className="check"><input type="radio" name="limit-scope" checked={scope === "day"} onChange={() => setScope("day")} data-testid="budget-scope-day" /> Only {when}</label>
      </div>
      <div className="controls">
        <button type="button" className="btn primary" disabled={!ok} data-testid="budget-limit-save" onClick={() => onSave(minor, scope)}>Save limit</button>
        {current !== null && <button type="button" className="btn ghost" data-testid="budget-limit-remove" onClick={() => onSave(0, scope)}>Remove limit</button>}
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

/** Slice 114: an expense on the day that belongs to no window or plan (a bill, a top-up). */
export function ExpenseSheet({ day, today, repeats, onClose, onSave }: { day: string; today: string; repeats: boolean; onClose: () => void; onSave: (c: DayCost, repeat: BillRepeat) => void }) {
  const [text, setText] = useState("");
  const [repeat, setRepeat] = useState<BillRepeat>("once");
  const [amt, setAmt] = useState("");
  const [status, setStatus] = useState<"spent" | "planned">("spent");
  const [err, setErr] = useState<string | null>(null);
  const minor = Math.round(Number(amt.replace(/[$,\s]/g, "")) * 100);
  const card = useCardAsk(minor, "expense-card");
  const ok = text.trim().length > 0 && Number.isFinite(minor) && minor > 0 && card.ok;
  const when = day === today ? "today" : prettyDate(day, false);
  return (
    <Modal open onClose={onClose} title={`Add an expense ${day === today ? "today" : `on ${when}`}`}>
      <p className="small muted">For money that isn't part of a window or plan. It counts in {when}'s total and daily limit.</p>
      <label className="field">What was it?<input value={text} onChange={(e) => setText(e.target.value)} placeholder="Mobile data" maxLength={80} data-autofocus data-testid="expense-text" /></label>
      <label className="field">Amount (USD)<input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="69" data-testid="expense-amount" /></label>
      <div className="day-sum-scope" role="radiogroup" aria-label="Paid yet?">
        <label className="check"><input type="radio" name="expense-status" checked={status === "spent"} onChange={() => setStatus("spent")} data-testid="expense-spent" /> Spent</label>
        <label className="check"><input type="radio" name="expense-status" checked={status === "planned"} onChange={() => setStatus("planned")} data-testid="expense-planned" /> Still to pay</label>
      </div>
      {card.node}
      {repeats && <fieldset className="repeats" data-testid="expense-repeats">
        <legend className="small">Repeats?</legend>
        <div className="seg repeats-seg">{BILL_REPEATS.map(([r, label]) => (
          <button key={r} type="button" aria-pressed={repeat === r} className={repeat === r ? "on" : ""} onClick={() => setRepeat(r)}>{label}</button>))}</div>
        <span className="small muted">{repeat === "once" ? "Once: a one-off, never spread into daily costs." : "It also becomes a bill on its real due days ahead."}</span>
      </fieldset>}
      {err && <span className="small over-text" role="alert">{err}</span>}
      <div className="controls">
        <button type="button" className="btn primary" disabled={!ok} data-testid="expense-save" onClick={() => {
          try {
            const c = newDayCost({ id: crypto.randomUUID(), day, text, amountMinor: minor, status, at: new Date().toISOString().slice(0, 16) });
            const cardId = card.save();
            onSave(cardId ? { ...c, cardId } : c, repeat);
          }
          catch (e) { setErr(e instanceof Error ? e.message : "That can't be saved"); }
        }}>Add expense</button>
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
