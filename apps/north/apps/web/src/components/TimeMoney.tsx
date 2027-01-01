/**
 * Slice 150 (FEAT-PLAN-002, PBI-4/5/6): time as a currency on the Plan view.
 * - TimeBar: the floating mini summary, always on Today: free hours left, what they are worth, productivity.
 * - TimeDashboard: Time wealth, hourly value, time spent today, productivity; spent against budget by kind for a
 *   day, week, month or year (tap a kind for its plans); this week's heatmap; free effective hours for 30 days;
 *   best return and time sinks; your hourly value and budgets. Nothing is stored but those two settings.
 */
import { useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  addDays, budgetOfKind, defaultRoutine, fmtDur, hourValue, incomeRows, kindInfo, ledger, mondayOfDate, perUnit, TIME_KINDS, timeSinks, timeSpan, timeToday, topRoi, wealthAhead,
  type TimeKind, type TimeMoney,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { usd, usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { Modal } from "./ui.tsx";

type Span = "day" | "week" | "month" | "year";
const SPANS: Array<[Span, string]> = [["day", "Day"], ["week", "Week"], ["month", "Month"], ["year", "Year"]];
/** Effective hours read as "focus hours": hours worked × how much that kind of time counts (Deep 1.4×, Admin 1.0×, …). */
const ehText = (eh: number) => `${eh.toFixed(1)} focus h`;
/** Real hours, rounded for reading. */
const hrs = (h: number) => (h >= 10 ? `${Math.round(h)}h` : fmtDur(Math.round(h * 60)));

/** Your productive hour's worth: set by you, else what your running income pays an hour at 40 h a week. */
export function useHourValue(ws: Workspace, today: string) {
  return useMemo(() => {
    const inc = incomeRows(ws.rules, ws.incomeStreams ?? [], ws.moneyAsk, today).runningYearMinor;
    return hourValue(ws.timeMoney, inc > 0 ? Math.round(perUnit(inc, "hour")) : null);
  }, [ws.rules, ws.incomeStreams, ws.moneyAsk, ws.timeMoney, today]);
}

/**
 * Owner 2027-01-01: today in plain time, no dollars. Planned = plan minutes due today; used = real time worked on them;
 * unplanned = free waking time left less the planned work still to do.
 */
export function dayPlan(ws: Workspace, today: string, now: string, leftMin: number, spentMin: number) {
  const b = ledger(ws.windows ?? [], ws.planItems ?? [], today, now);
  const planned = b.scheduled, workLeft = Math.max(0, b.left);
  return { planned, used: spentMin, pct: planned ? Math.round((spentMin / planned) * 100) : null, unplanned: Math.max(0, leftMin - workLeft) };
}

function spanRange(s: Span, today: string): [string, string, string] {
  if (s === "day") return [today, today, "Today"];
  if (s === "week") { const m = mondayOfDate(today); return [m, addDays(m, 6), `Week of ${prettyDate(m)}`]; }
  if (s === "month") { const f = `${today.slice(0, 7)}-01`; return [f, addDays(addDays(f, 32).slice(0, 7) + "-01", -1), new Date(`${f}T12:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" })]; }
  return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`, today.slice(0, 4)];
}

export function TimeBar({ ws, today, now, onOpen }: { ws: Workspace; today: string; now: string; onOpen: () => void }) {
  const rate = useHourValue(ws, today);
  const t = timeToday(ws.planItems ?? [], ws.windows ?? [], ws.routines?.[0] ?? defaultRoutine(), today, now, ws.timeMoney, rate.minor);
  const d = dayPlan(ws, today, now, t.leftMin, t.spentMin);
  const usedText = d.planned ? `${fmtDur(d.used)} of ${fmtDur(d.planned)} planned used${d.pct !== null ? `, ${d.pct}%` : ""}` : "nothing planned yet";
  return (
    <button type="button" className="tc-bar" data-testid="tc-bar" onClick={onOpen} aria-label={`Today: ${usedText}; ${fmtDur(d.unplanned)} of the day not planned yet; productivity ${t.score ?? "not started"}. Open the time dashboard`}>
      <span className="tc-bit" data-testid="tc-used"><span aria-hidden="true">⌛</span> <b>{d.planned ? `${fmtDur(d.used)} / ${fmtDur(d.planned)}` : "—"}</b> <small>{d.planned ? `planned time used${d.pct !== null ? ` · ${d.pct}%${d.pct > 100 ? " (over plan)" : ""}` : ""}` : "nothing planned yet"}</small></span>
      <span className="tc-bit" data-testid="tc-left"><span aria-hidden="true">⏱</span> <b>{fmtDur(d.unplanned)}</b> <small>not planned yet</small></span>
      <span className="tc-bit" data-testid="tc-score"><span aria-hidden="true">⚡</span> <b>{t.score ?? "—"}</b> <small>{t.score === null ? "productivity · no work yet" : "productivity"}</small></span>
    </button>
  );
}

export function TimeDashboard({ ws, today, now, onClose, onOpenPlan }: { ws: Workspace; today: string; now: string; onClose: () => void; onOpenPlan: (id: string) => void }) {
  const { dispatch } = useStore();
  const items = ws.planItems ?? [], windows = ws.windows ?? [], routine = ws.routines?.[0] ?? defaultRoutine();
  const rate = useHourValue(ws, today);
  const [span, setSpan] = useState<Span>("week");
  const [drill, setDrill] = useState<TimeKind | null>(null);
  const [edit, setEdit] = useState(false);
  const t = timeToday(items, windows, routine, today, now, ws.timeMoney, rate.minor);
  const dp = dayPlan(ws, today, now, t.leftMin, t.spentMin);
  const [from, to, label] = spanRange(span, today);
  const s = timeSpan(items, windows, from, to, now, ws.timeMoney, rate.minor);
  const wk = spanRange("week", today);
  const week = timeSpan(items, windows, wk[0], wk[1], now, ws.timeMoney, rate.minor);
  const ahead = wealthAhead(items, windows, routine, today, now, 30);
  const aheadEh = Math.round(ahead.reduce((a, x) => a + x.eh, 0) * 10) / 10;
  const roi = topRoi(items, windows, now, rate.minor), sinks = timeSinks(items, windows, from, to, now);
  const max = Math.max(60, ...s.kinds.map((k) => Math.max(k.actualMin, k.budgetMin)));
  const heatMax = Math.max(30, ...week.byDay.flatMap((d) => Object.values(d.min)));
  const name = (id: string) => items.find((i) => i.id === id)?.text ?? "Plan";
  const aMax = Math.max(1, ...ahead.map((x) => x.eh));
  const pts = ahead.map((x, k) => `${(k / Math.max(1, ahead.length - 1)) * 100},${40 - (x.eh / aMax) * 36}`).join(" ");
  return (
    <Modal open onClose={onClose} title="Time as currency" className="sheet-dlg tc-sheet">
      <div className="tc-dash" data-testid="tc-dash">
        <div className="tc-story" data-testid="tc-story">
          <p>{dp.planned ? <>You planned <b>{fmtDur(dp.planned)}</b> today and have used <b>{fmtDur(dp.used)}</b> of it ({dp.pct}%).</> : <>Nothing is planned today yet; you have worked <b>{fmtDur(dp.used)}</b>.</>} <b>{fmtDur(dp.unplanned)}</b> of your day is not planned yet.</p>
          <p className="small muted">Dollar figures below are what your time is worth at your hour, not money in your account.</p>
          <details className="tc-how" data-testid="tc-how"><summary>How is this worked out?</summary>
            <ul className="small">
              <li><b>Your hour</b>: {rate.from === "you" ? "the value you set" : rate.from === "income" ? "your income ÷ 40 hours a week (set your own below)" : "not set yet (set it below)"}.</li>
              <li><b>Focus hours</b>: each hour counts by its kind — {TIME_KINDS.map((k) => `${k.short} ${k.mult}×`).join(", ")}. An hour of deep work is 1.4 focus hours.</li>
              <li><b>Worth</b> = focus hours × your hour. Free time is valued at your usual mix ({t.mult.toFixed(2)}× lately).</li>
              <li><b>Productivity</b>: 100 means every hour worked was at 1.5×; all admin-level work (1.0×) scores 67.</li>
            </ul></details>
        </div>

        <div className="tc-tiles">
          <div className="tc-tile" data-testid="tc-wealth"><small>Free time ahead · today + 30 days</small><b>{hrs((t.wealthEh + aheadEh) / Math.max(0.1, t.mult))}</b>
            {rate.minor !== null && <span className="tc-big-sub" data-testid="tc-wealth-usd">≈ {usd0(Math.round((t.wealthEh + aheadEh) * rate.minor))} of your time</span>}
            <span className="small muted">{fmtDur(t.leftMin)} today · about {hrs(aheadEh / 30 / Math.max(0.1, t.mult))} a day after</span></div>
          <div className="tc-tile" data-testid="tc-rate"><small>Your productive hour</small><b>{rate.minor !== null ? `${usd(rate.minor)} /h` : "Not set"}</b>
            <span className="small muted">{rate.from === "you" ? "set by you" : rate.from === "income" ? "estimated: your income ÷ 40 h a week" : "set it to see time in dollars"}</span></div>
          <div className="tc-tile" data-testid="tc-spent"><small>Worked today</small><b>{fmtDur(t.spentMin)}</b>
            <span className="tc-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (t.spentMin / Math.max(1, t.wakeMin)) * 100)}%` }} /></span>
            <span className="small muted">of {fmtDur(t.wakeMin)} awake · {Math.round((t.spentMin / Math.max(1, t.wakeMin)) * 100)}%</span>
            <span className="small muted">{ehText(t.effMin / 60)}{rate.minor !== null ? ` · worth ${usd0(Math.round((t.effMin / 60) * rate.minor))}` : ""}</span></div>
          <div className="tc-tile tc-prod" data-testid="tc-prod"><small>Productivity score</small>
            <Gauge value={t.score} />
            <span className="small muted">{t.score === null ? "Shows once you work on a plan today" : "100 = every hour at 1.5×"}</span></div>
        </div>

        <div className="tc-grid">
        <section className="tc-sec" aria-labelledby="tc-budget-h">
          <div className="tc-head"><h3 id="tc-budget-h">Time spent vs budgeted · {label}</h3>
            <div className="seg" role="group" aria-label="Period">{SPANS.map(([k, l]) => <button key={k} type="button" aria-pressed={span === k} data-testid={`tc-span-${k}`} onClick={() => { setSpan(k); setDrill(null); }}>{l}</button>)}</div></div>
          <ul className="tc-vbars" aria-label="Spent and budget by kind of time">
            {s.kinds.map((k) => { const ki = kindInfo(k.kind); return (
              <li key={k.kind}><button type="button" className="tc-vcol" data-testid={`tc-kind-${k.kind}`} aria-pressed={drill === k.kind} onClick={() => setDrill(drill === k.kind ? null : k.kind)}
                aria-label={`${ki.label}: ${fmtDur(k.actualMin)} spent of ${fmtDur(k.budgetMin)} budget. Show its plans`} title={`${ki.label}: ${fmtDur(k.actualMin)} spent of ${fmtDur(k.budgetMin)}`}>
                <span className="tc-vplot" aria-hidden="true"><i className="tc-vused" style={{ height: `${(k.actualMin / max) * 100}%`, background: ki.color }} /><i className="tc-vcap" style={{ height: `${(k.budgetMin / max) * 100}%` }} /></span>
                <span className="tc-bar-name">{ki.label}</span>
                <span className="tc-bar-num">{fmtDur(k.actualMin)} <small className="muted">/ {fmtDur(k.budgetMin)}</small></span>
              </button></li>); })}
          </ul>
          <p className="small muted">Budget = your daily minutes for each kind × the days in the period. Change them below.</p>
          <p className="small muted tc-legend"><span className="tc-key tc-used" /> spent · <span className="tc-key tc-capk" /> budgeted · {fmtDur(s.spentMin)} spent, {ehText(s.effMin / 60)} effective{s.valueMinor !== null ? ` worth ${usd0(s.valueMinor)}` : ""}{s.moneyMinor ? ` · ${usd(s.moneyMinor)} in costs` : ""}</p>
          {s.alerts.length > 0 && <ul className="tc-alerts" data-testid="tc-alerts">{s.alerts.map((a) => <li key={a}>⚠ {a}</li>)}</ul>}
          {drill && (() => { const k = s.kinds.find((x) => x.kind === drill)!; return (
            <div className="tc-drill" data-testid="tc-drill"><strong className="small">{kindInfo(drill).label} · {label}</strong>
              {k.plans.length ? <ul>{k.plans.map((id) => <li key={id}><button type="button" className="linkish" onClick={() => onOpenPlan(id)}>{name(id)}</button></li>)}</ul>
                : <p className="small muted">No time worked in this kind yet.</p>}</div>); })()}
        </section>

        <section className="tc-sec" aria-labelledby="tc-heat-h">
          <h3 id="tc-heat-h">Time usage heatmap · this week</h3>
          <table className="tc-heat" data-testid="tc-heat">
            <thead><tr><th scope="col"><span className="sr-only">Kind</span></th>{week.byDay.map((d) => <th key={d.date} scope="col">{new Date(`${d.date}T12:00`).toLocaleDateString("en-US", { weekday: "short" })}</th>)}</tr></thead>
            <tbody>{TIME_KINDS.map((k) => (
              <tr key={k.id}><th scope="row">{k.short}</th>{week.byDay.map((d) => { const m = d.min[k.id]; return (
                <td key={d.date} title={`${k.label}, ${prettyDate(d.date)}: ${fmtDur(m)}`}><span className="tc-cell" style={{ background: m ? k.color : "transparent", opacity: m ? 0.25 + 0.75 * (m / heatMax) : 1 }}>{m ? <span className="sr-only">{fmtDur(m)}</span> : null}</span></td>); })}</tr>))}</tbody>
          </table>
          <p className="small muted tc-heat-key" aria-hidden="true">Less <i style={{ opacity: 0.25 }} /><i style={{ opacity: 0.5 }} /><i style={{ opacity: 0.75 }} /><i /> More</p>
        </section>

        <section className="tc-sec" aria-labelledby="tc-ahead-h">
          <div className="tc-head"><h3 id="tc-ahead-h">Future time availability · 30 days</h3>
            <span className="tc-proj" data-testid="tc-proj"><small className="muted">Projected available</small> <b>{hrs(aheadEh / 30 / Math.max(0.1, t.mult))} free a day</b></span></div>
          <div className="tc-area-wrap">
            <span className="tc-ymax small muted" aria-hidden="true">{hrs(aMax / Math.max(0.1, t.mult))}</span>
            <svg className="tc-ahead" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`About ${hrs(aheadEh / 30 / Math.max(0.1, t.mult))} free a day for 30 days`} data-testid="tc-ahead">
              <line x1="0" x2="100" y1="4" y2="4" className="tc-grid-l" vectorEffect="non-scaling-stroke" /><line x1="0" x2="100" y1="22" y2="22" className="tc-grid-l" vectorEffect="non-scaling-stroke" />
              <polygon points={`0,40 ${pts} 100,40`} fill="var(--accent)" opacity="0.18" />
              <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              {ahead.map((x, k) => <rect key={x.date} x={(k / Math.max(1, ahead.length - 1)) * 100 - 1.6} y="0" width="3.2" height="40" fill="transparent"><title>{`${prettyDate(x.date)}: ${hrs(x.eh / Math.max(0.1, t.mult))} free`}</title></rect>)}
            </svg>
          </div>
          <p className="tc-xaxis small muted" aria-hidden="true"><span>Today</span><span>+15 days</span><span>+30 days</span></p>
          <p className="small muted">Waking time less fixed commitments and plans already planned</p>
        </section>

        <section className="tc-sec" aria-labelledby="tc-roi-h" data-testid="tc-roi"><h3 id="tc-roi-h">Recent plans ROI</h3>
          {roi.length ? <ul className="tc-roi-cards">{roi.map(({ item, ledger }) => <li key={item.id} className="tc-roi-card" data-testid="tc-roi-card">
            <button type="button" className="linkish tc-roi-name" onClick={() => onOpenPlan(item.id)}>{item.text}</button>
            <dl><div><dt>Time invested</dt><dd>{fmtDur(ledger.actualMin)}</dd></div><div><dt>Output value</dt><dd>{usd0(item.worthMinor!)}</dd></div><div><dt>ROI</dt><dd>{ledger.roi}×</dd></div></dl>
            <span className={`tc-badge${(ledger.roi ?? 0) >= 3 ? " hi" : (ledger.roi ?? 0) >= 1 ? " mid" : " lo"}`}>{(ledger.roi ?? 0) >= 3 ? "High return" : (ledger.roi ?? 0) >= 1 ? "Return" : "Low return"}</span>
          </li>)}</ul>
            : <p className="small muted">Add “Worth to you” on a plan to see its return on your time.</p>}
          <div data-testid="tc-sinks"><h4 className="small">Time sinks · {label}</h4>
            {sinks.length ? <ul>{sinks.map(({ item, ledger }) => <li key={item.id}><button type="button" className="linkish" onClick={() => onOpenPlan(item.id)}>{item.text}</button>
              <span className="small muted"> · {fmtDur(ledger.actualMin)} at {ledger.mult.toFixed(1)}×</span></li>)}</ul>
              : <p className="small muted">No low-yield time in this period.</p>}</div>
        </section>
        </div>

        {edit ? <TimeSettings tm={ws.timeMoney} onCancel={() => setEdit(false)} onSave={(tm) => { dispatch({ type: "patch", patch: { timeMoney: tm } }); setEdit(false); }} />
          : <button type="button" className="btn" data-testid="tc-edit" onClick={() => setEdit(true)}>Set my hourly value and budgets</button>}
      </div>
    </Modal>
  );
}

/** Figure 3's productivity gauge: a half ring from 0 to 100. */
function Gauge({ value }: { value: number | null }) {
  const v = Math.max(0, Math.min(100, value ?? 0)), r = 40, len = Math.PI * r;
  return (
    <span className="tc-gauge" role="img" aria-label={value === null ? "No productivity score yet" : `Productivity ${value} of 100`}>
      <svg viewBox="0 0 100 56" aria-hidden="true">
        <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="var(--line)" strokeWidth="9" strokeLinecap="round" />
        {value !== null && <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="#6c63ff" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(v / 100) * len} ${len}`} />}
      </svg>
      <b>{value ?? "—"}<small> /100</small></b>
    </span>
  );
}

function TimeSettings({ tm, onCancel, onSave }: { tm: TimeMoney | undefined; onCancel: () => void; onSave: (tm: TimeMoney) => void }) {
  const [rate, setRate] = useState(tm?.hourMinor ? (tm.hourMinor / 100).toFixed(2) : "");
  const [b, setB] = useState<Record<string, string>>(Object.fromEntries(TIME_KINDS.map((k) => [k.id, String(budgetOfKind(tm, k.id))])));
  const r = rate.trim() ? Math.round(Number(rate) * 100) : 0;
  const bad = (rate.trim() && !(r > 0)) || TIME_KINDS.some((k) => !(Number(b[k.id]) >= 0 && Number(b[k.id]) <= 1440));
  return (
    <form className="tc-settings" data-testid="tc-settings" onSubmit={(e) => { e.preventDefault(); if (bad) return;
      const budgets = Object.fromEntries(TIME_KINDS.filter((k) => Number(b[k.id]) !== k.budgetMin).map((k) => [k.id, Math.round(Number(b[k.id]))]));
      onSave({ ...(r > 0 ? { hourMinor: r } : {}), ...(Object.keys(budgets).length ? { budgets } : {}) }); }}>
      <label className="field">My productive hour is worth $<input data-testid="tc-rate-input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="from my income" /></label>
      <fieldset className="tc-budgets"><legend className="small muted">Budget, minutes a day</legend>
        {TIME_KINDS.map((k) => <label key={k.id} className="field">{k.label}<input data-testid={`tc-budget-${k.id}`} inputMode="numeric" value={b[k.id]} onChange={(e) => setB({ ...b, [k.id]: e.target.value })} /></label>)}</fieldset>
      {bad && <p className="small" role="alert">Enter an hourly value above zero (or leave it empty) and budgets from 0 to 1440 minutes.</p>}
      <div className="controls"><button className="btn primary" type="submit" data-testid="tc-save" disabled={!!bad}>Save</button><button className="btn" type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

/**
 * FEAT-PLAN-002 Figure 2: the Time Currency panel beside the dense timeline (a strip under it on a phone):
 * hours left with the share of the day, the value of the time left at your hourly rate, productivity,
 * when the day resets, Complete now and Pause for the plan that is timing, and the history (the dashboard).
 */
export function TimePanel({ ws, today, now, running, onComplete, onPause, onHistory }: {
  ws: Workspace; today: string; now: string; running: { id: string; text: string } | null;
  onComplete: (id: string) => void; onPause: (id: string) => void; onHistory: () => void;
}) {
  const rate = useHourValue(ws, today);
  const t = timeToday(ws.planItems ?? [], ws.windows ?? [], ws.routines?.[0] ?? defaultRoutine(), today, now, ws.timeMoney, rate.minor);
  const d = dayPlan(ws, today, now, t.leftMin, t.spentMin);
  const dayPct = t.wakeMin ? Math.min(100, Math.round((d.unplanned / t.wakeMin) * 100)) : 0;
  const nowMin = +now.slice(11, 13) * 60 + +now.slice(14, 16), reset = 1440 - nowMin;
  const score = t.score ?? null;
  return (
    <aside className="tc-panel" data-testid="tc-panel" aria-label="Time currency">
      <h3 className="tc-panel-h">Time Currency <span className="small muted">· today</span></h3>
      <div className="tc-row" data-testid="tcp-used">
        <span className="tc-ico" aria-hidden="true">⌛</span>
        <span className="tc-txt"><b>{d.planned ? `${fmtDur(d.used)} / ${fmtDur(d.planned)}` : "—"}</b><small>Planned time used</small></span>
        <span className="tc-meter"><i className="m-value" style={{ width: `${Math.min(100, d.pct ?? 0)}%` }} /></span>
        <small className="tc-note">{d.pct !== null ? `${d.pct}% of what you planned${d.pct > 100 ? " · over plan" : ""}` : "Nothing planned yet"}</small>
      </div>
      <div className="tc-row" data-testid="tcp-left">
        <span className="tc-ico" aria-hidden="true">⏱</span>
        <span className="tc-txt"><b>{fmtDur(d.unplanned)}</b><small>Not planned yet</small></span>
        <span className="tc-meter"><i className="m-time" style={{ width: `${dayPct}%` }} /></span><small className="tc-note">{dayPct}% of your waking day</small>
      </div>
      <div className="tc-row" data-testid="tcp-score">
        <span className="tc-ico" aria-hidden="true">◎</span>
        <span className="tc-txt"><b>{score !== null ? `${score}%` : "—"}</b><small>Productivity · focus-weighted</small></span>
        <span className="tc-meter"><i className="m-score" style={{ width: `${score ?? 0}%` }} /></span>
        <small className="tc-note">{score === null ? "Shows once you work on a plan" : score >= 80 ? "High" : score >= 50 ? "Steady" : "Low"}</small>
      </div>
      <p className="small muted tc-reset" data-testid="tcp-reset">Resets in {fmtDur(reset)}</p>
      <div className="tc-btns">
      <button type="button" className="btn tc-go" data-testid="tcp-complete" disabled={!running} onClick={() => running && onComplete(running.id)}
        title={running ? `Complete ${running.text}` : "Nothing is timing"}>✓ Complete now</button>
      <button type="button" className="btn tc-pause" data-testid="tcp-pause" disabled={!running} onClick={() => running && onPause(running.id)}
        title={running ? `Pause ${running.text}` : "Nothing is timing"}>❙❙ Pause day</button>
      </div>
      <p className="small muted tc-running">{running ? <>Timing: <b>{running.text.length > 40 ? `${running.text.slice(0, 39)}…` : running.text}</b></> : "Nothing is timing now."}</p>
      <button type="button" className="tc-hist" data-testid="tcp-history" onClick={onHistory}>View time currency history →</button>
    </aside>
  );
}
