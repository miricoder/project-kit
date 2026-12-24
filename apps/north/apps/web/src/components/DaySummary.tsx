/**
 * Slice 95: the day at a glance, at the top of Plan → Windows. Time (planned, done, how
 * efficient, time bank) and money (plan costs spent and still planned on the day) side by
 * side, with the owner's daily spending limit and an alert when the day goes over it.
 */
import { useEffect, useState } from "react";
import { budgetStatus, dayRests, fmtMin, type TimeWindow, limitFor, setDayLimit, type SpendLimit, type Ledger, type PlanItem } from "@north/domain";
import { usd } from "../fmt.ts";
import { Modal } from "./ui.tsx";
import { notify } from "../reminders.ts";
import { prettyDate } from "../time.ts";

const ALERTED = "north-budget-alerted";

export function DaySummary({ items, windows = [], budget, date, today, book, onBudget }: {
  items: readonly PlanItem[]; windows?: readonly TimeWindow[]; budget: SpendLimit | undefined; date: string; today: string; book: Ledger; onBudget: (b: SpendLimit, note: string) => void;
}) {
  const [edit, setEdit] = useState(false);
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
          <span className="small muted">Spent {day}</span>
          <span><b className="day-sum-big" data-testid="sum-spent">{usd(s.spent)}</b>{s.planned > 0 && <span className="small muted" data-testid="sum-planned"> + {usd(s.planned)} planned</span>}</span>
          <div className={`day-sum-bar ${tone}`} role="presentation"><i style={{ width: `${s.limit ? Math.min(100, Math.round((s.pct ?? 0) * 100)) : 0}%` }} /></div>
          <span className="small" data-testid="sum-left">
            {s.limit === null ? <span className="muted">No daily limit</span>
              : s.left! >= 0 ? <><b className={tone === "ok" ? "pos" : "warn-text"}>{usd(s.left!)}</b> <span className="muted">left of {usd(s.limit)}</span></>
                : <b className="over-text">{usd(-s.left!)} over {usd(s.limit)}</b>}
          </span>
        </div>
      </div>
      {s.state === "over" && <p className="day-sum-alert over" role="alert" data-testid="budget-alert">Over the daily limit by <b>{usd(-s.left!)}</b>. {s.planned > 0 ? `${usd(s.planned)} more is still planned ${day}.` : "Hold off on more spending to get back on track."}</p>}
      {s.state === "warn" && <p className="day-sum-alert warn" role="status" data-testid="budget-alert">Heads up: with {usd(s.planned)} still planned, {day} would end <b>{usd(s.total - s.limit!)}</b> over the limit.</p>}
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

function LimitSheet({ date, today, current, onClose, onSave }: { date: string; today: string; current: number | null; onClose: () => void; onSave: (minor: number, scope: "from" | "day") => void }) {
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
