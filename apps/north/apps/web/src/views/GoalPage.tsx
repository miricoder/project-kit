/**
 * Slice 122 (PBI 36, owner-approved design 2026-12-27; Done when answered 2026-12-28): one goal's page.
 *
 * What is done and left, the day's target (1% for hours, the minutes a day for a goal kept at for a span), the last
 * 7 days' pace and when it would finish, a burn-up of real worked time against the line needed, where the time came
 * from (each session, past the 1% included), "Done when" and the goal's own action items.
 */
import { useState } from "react";
import {
  applyDoneWhen, burnUp, closeGoal, dailyGoal, dayWord, daysMoved, diffDays, doneWhenWords, effortText, fullDate, goalActions, goalPace, goalStreak,
  type DoneWhenUnit, type PlanItem, type Goal, type GoalCard,
} from "@north/domain";

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
const UNITS: Array<[DoneWhenUnit, string]> = [["hours", "Hours"], ["days", "Days"], ["weeks", "Weeks"], ["months", "Months"], ["years", "Years"], ["date", "By a date"]];
const short = (d: string) => fullDate(d).split(" ").slice(1, 3).join(" ");

/** The goal's target in words: "120 h by Sun 27 Jun 2027", "365 days of 15 min a day", "No target yet". */
export function goalTargetText(c: GoalCard): string {
  const e = c.goal.effort!;
  const daily = doneWhenWords(e, fullDate);
  if (daily) return daily;
  if (!c.report.total) return e.deadline ? `By ${fullDate(e.deadline)} · no target yet` : "no target yet";
  return `${effortText(c.report.total)}${e.deadline ? ` by ${fullDate(e.deadline)}` : ""}`;
}

function Chart({ c, today }: { c: GoalCard; today: string }) {
  const b = burnUp(c, today);
  if (!b.total) return null;
  const W = 320, H = 150, L = 34, B = 20, span = Math.max(1, diffDays(b.to, b.from));
  const x = (d: string) => L + ((W - L - 6) * diffDays(d, b.from)) / span;
  const top = Math.max(b.total, b.worked.at(-1)?.min ?? 0);
  const y = (m: number) => H - B - ((H - B - 8) * m) / top;
  const path = b.worked.map((p, k) => `${k ? "L" : "M"}${x(p.day).toFixed(1)},${y(p.min).toFixed(1)}`).join(" ");
  const h = (m: number) => `${Math.round(m / 60)}`;
  return (
    <figure className="gchart" data-testid="goal-chart">
      <figcaption className="small muted"><b>Progress</b> · solid: worked · dashed: needed</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Worked ${effortText(b.worked.at(-1)?.min ?? 0)} of ${effortText(b.total)}`}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - 6} y1={y(top * f)} y2={y(top * f)} className="gchart-grid" /><text x={L - 6} y={y(top * f) + 4} textAnchor="end">{f === 0 ? "0 h" : h(top * f)}</text></g>)}
        {b.needed.length === 2 && <line x1={x(b.needed[0]!.day)} y1={y(0)} x2={x(b.needed[1]!.day)} y2={y(b.total)} className="gchart-need" />}
        <path d={path} className="gchart-work" />
        {b.worked.length > 0 && <circle cx={x(b.worked.at(-1)!.day)} cy={y(b.worked.at(-1)!.min)} r={3.5} className="gchart-dot" />}
        <line x1={x(today)} x2={x(today)} y1={8} y2={H - B} className="gchart-today" />
        {b.from !== today && <text x={L} y={H - 4}>{short(b.from)}</text>}
        <text x={x(today)} y={H - 4} textAnchor={b.from === today ? "start" : "middle"}>Today</text>
        {b.to !== today && <text x={W - 6} y={H - 4} textAnchor="end">{short(b.to)}</text>}
      </svg>
    </figure>
  );
}

function DoneWhenForm({ goal, today, onSave }: { goal: Goal; today: string; onSave: (g: Goal) => void }) {
  const e = goal.effort!, dw = e.doneWhen;
  const [unit, setUnit] = useState<DoneWhenUnit>(dw?.unit ?? "hours");
  const [amount, setAmount] = useState(dw?.amount ? String(dw.amount) : e.totalMin && (!dw || dw.unit === "hours") ? String(Math.round((e.totalMin / 60) * 10) / 10) : "");
  const [daily, setDaily] = useState(dw?.dailyMin ? String(dw.dailyMin) : "");
  const [by, setBy] = useState(e.deadline ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const isDaily = unit !== "hours";
  const n = Number(amount), m = Number(daily);
  const note = !isDaily
    ? n > 0 ? `1% a day is 1% of the ${effortText(n * 60)}: ${effortText((n * 60) / 100)}. Every minute you work on it counts, past the 1% too.` : "Every minute you work on it counts, past the 1% too."
    : m > 0 ? `Met each day by ${effortText(m)}. Every minute you work on it counts.` : "How many minutes a day keep it going.";
  return (
    <form className="gdone" data-testid="goal-done-when" onSubmit={(ev) => {
      ev.preventDefault();
      const r = applyDoneWhen(e, { unit, ...(unit !== "date" ? { amount: n } : {}), ...(isDaily ? { dailyMin: m } : {}), ...(by && (unit === "hours" || unit === "date") ? { by } : {}) }, today);
      if (!r.ok) { setErr(r.error); setSaved(false); return; }
      setErr(null); setSaved(true); onSave({ ...goal, effort: r.effort, updatedAt: nowISO() });
    }}>
      <h3 className="gsub">Done when</h3>
      <div className="plan-focus" role="group" aria-label="Done when">
        {UNITS.map(([u, label]) => <button key={u} type="button" className="chip chip-btn" aria-pressed={unit === u} onClick={() => { setUnit(u); setSaved(false); setErr(null); }}>{label}</button>)}
      </div>
      <div className="gdone-fields">
        {unit !== "date" && <label className="field">{UNITS.find((x) => x[0] === unit)![1]}<input inputMode="decimal" value={amount} onChange={(ev) => { setAmount(ev.target.value.replace(/[^\d.]/g, "")); setSaved(false); }} /></label>}
        {isDaily && <label className="field">Minutes a day<input inputMode="numeric" value={daily} onChange={(ev) => { setDaily(ev.target.value.replace(/\D/g, "")); setSaved(false); }} /></label>}
        {(unit === "hours" || unit === "date") && <label className="field">{unit === "hours" ? "By (optional)" : "By"}<input type="date" min={today} value={by} onChange={(ev) => { setBy(ev.target.value); setSaved(false); }} /></label>}
      </div>
      <p className="small muted" data-testid="goal-done-note">{note}</p>
      {err && <p className="small error" role="alert">{err} Nothing was changed.</p>}
      <div className="controls"><button type="submit" className="btn primary">Save target</button>{saved && <span className="small" role="status">Saved.</span>}</div>
    </form>
  );
}

export function GoalPage({ c, items, today, onBack, onSave, onAsk }: { c: GoalCard; items: readonly PlanItem[]; today: string; onBack: () => void; onSave: (g: Goal) => void; onAsk: () => void }) {
  const g = c.goal, e = g.effort!, r = c.report, p = goalPace(c, today), daily = dailyGoal(e);
  const [all, setAll] = useState(false);
  const [text, setText] = useState("");
  const acts = e.actions ?? [];
  const shown = all ? c.sessions : c.sessions.slice(0, 4);
  const floor = r.floor;
  const share = (min: number) => {
    if (!floor) return "";
    const pct = Math.round((min / floor) * 100);
    const past = Math.round(min - floor);
    return pct > 100 ? `${pct}% · ${effortText(past)} past ${daily ? "the day's minutes" : "the 1%"} counted` : daily ? `${pct}% of the day's ${effortText(floor)}` : `${pct}% of the day's 1%`;
  };
  const pct = r.pct ?? 0;
  // Slice 124: what the last 14 days moved, and the streak with its pause day.
  const moved = daysMoved(g, items, today), streak = goalStreak(g, items, today);
  return (
    <section className="gpage" data-testid="goal-page" aria-labelledby="gpage-h">
      <button type="button" className="btn ghost gpage-back" onClick={onBack} data-testid="goal-back">‹ Goals</button>
      <div className="gpage-head">
        <span className="gpage-pct" data-testid="goal-page-pct">{pct > 0 && pct < 0.1 ? (Math.round(pct * 1000) / 10).toString() : Math.round(pct * 100)}%</span>
        <div><h2 id="gpage-h" style={{ margin: 0 }}>{g.name}</h2><span className="small muted" data-testid="goal-page-target">Target: {goalTargetText(c)}</span></div>
      </div>
      {r.total ? <div className="gtiles g4" data-testid="goal-page-tiles">
        <div className="gtile"><b>{daily && p.daysMet !== null ? `${p.daysMet} of ${p.spanDays}` : effortText(r.doneMin)}</b><span className="small muted">{daily ? `days met · ${effortText(r.doneMin)} done` : `done · ${effortText(p.leftMin ?? 0)} to go`}</span></div>
        <div className="gtile"><b>{effortText(floor!)}</b><span className="small muted">{daily ? "a day keeps it going" : `your 1% a day${p.keepMin !== null && e.deadline ? ` · ${effortText(Math.ceil(p.keepMin))} keeps ${short(e.deadline)}` : ""}`}</span></div>
        <div className="gtile"><b>{effortText(Math.round(p.avg7))}</b><span className="small muted">a day, last 7 days</span></div>
        <div className="gtile"><b>{p.finish ? (p.finish.slice(0, 4) === today.slice(0, 4) ? short(p.finish) : `${short(p.finish)} ${p.finish.slice(0, 4)}`) : "—"}</b><span className="small muted">{!p.finish ? "work on it to see when it would finish" : p.early === null ? "finish at this pace" : p.early >= 0 ? `finish at this pace, ${p.early} day${p.early === 1 ? "" : "s"} early` : `finish at this pace, ${-p.early} day${p.early === -1 ? "" : "s"} late`}</span></div>
      </div> : <p className="small muted">Set a target below to see your 1% and pace.</p>}
      {moved && <div className="gmoved" data-testid="goal-moved">
        <p style={{ margin: 0 }}><b data-testid="goal-moved-line">{moved.line}</b> <span className="small muted" data-testid="goal-moved-detail">· {moved.detail}</span></p>
        {streak.line && <p className="small" style={{ margin: "4px 0 0" }} data-testid="goal-streak">{streak.line}</p>}
        <details className="small muted gmoved-how"><summary>ⓘ How this is counted</summary>
          <p style={{ margin: "4px 0" }}>{daily ? "The minutes you really worked on those days. A day is met by the day's minutes." : `The minutes you really worked on those days, out of the goal's ${effortText(r.total!)}. Each day you meet your 1% adds at least 1%; days you go past it add more.`} Today counts once it is met.</p>
          <p style={{ margin: "4px 0" }}>Pause day: the first day you miss in a week (Monday to Sunday) keeps your streak by itself. A second missed day that week ends it.</p>
        </details>
      </div>}
      <Chart c={c} today={today} />
      <section aria-labelledby="gsrc-h" data-testid="goal-sessions">
        <h3 id="gsrc-h" className="gsub">Where the time came from <span className="small muted">from Today and Plan</span></h3>
        {c.sessions.length === 0 ? <p className="small muted">Nothing yet. A plan that counts toward this goal adds its real minutes here when you tick it done.</p> :
          <ul className="gsess">{shown.map((s, k) => (
            <li key={k} data-testid="goal-session">
              <span className="gsess-when">{dayWord(s.day, today)}{s.from ? ` ${s.from}–${s.to}` : ""}</span><b className="gsess-min">+{effortText(s.min)}</b>
              <span className="small muted">{s.windowTitle ? `Window ${s.windowTitle}` : "No window"} · {s.planText}{s.planMin ? ` · planned ${effortText(s.planMin)}` : ""}</span>
              <span className="small muted gsess-share">{share(s.min)}</span>
            </li>))}</ul>}
        {c.sessions.length > 4 && <button type="button" className="btn ghost" onClick={() => setAll(!all)}>{all ? "Fewer" : `All ${c.sessions.length} sessions`}</button>}
      </section>
      <DoneWhenForm key={`${g.id}${g.updatedAt}`} goal={g} today={today} onSave={onSave} />
      <section aria-labelledby="gact-h" data-testid="goal-actions">
        <h3 id="gact-h" className="gsub">Action items {acts.length > 0 && <span className="small muted">{acts.filter((a) => a.done).length} of {acts.length} done</span>}</h3>
        <ul className="gacts">{acts.map((a) => (
          <li key={a.id}><label className="check"><input type="checkbox" checked={!!a.done} onChange={() => onSave(goalActions(g, { toggle: a.id }, "", nowISO()))} /><span className={a.done ? "muted" : ""}>{a.text}</span></label>
            <button type="button" className="btn ghost" aria-label={`Remove ${a.text}`} onClick={() => onSave(goalActions(g, { remove: a.id }, "", nowISO()))}>×</button></li>))}</ul>
        <form className="controls" onSubmit={(ev) => { ev.preventDefault(); if (!text.trim()) return; onSave(goalActions(g, { add: text }, uid(), nowISO())); setText(""); }}>
          <input className="grow" aria-label="New action item" placeholder="Add an action item" value={text} maxLength={300} onChange={(ev) => setText(ev.target.value)} />
          <button type="submit" className="btn" disabled={!text.trim()}>Add</button>
        </form>
      </section>
      {r.status !== "closed" && r.status !== "done" && <div className="controls">
        <button type="button" className="btn" onClick={onAsk}>{r.total ? "Re-plan with Claude" : "Ask Claude for a target"}</button>
        <button type="button" className="btn ghost" onClick={() => onSave(closeGoal(g, today, nowISO()))}>Close goal</button>
      </div>}
    </section>
  );
}
