/**
 * Slice 123 (PBI 36, owner-approved design 2026-12-27): adding to a window lists the goals that need time today, and
 * picking one asks "How many minutes for this goal?" with its share of today's 1%, the finish date at that pace and
 * whether it fits in the window, then "Add N min to <window>".
 */
import { useState } from "react";
import { dailyGoal, effortReport, goalMinutesPreview, goalsNeedingTime, minuteChoices, type Goal, type PlanItem, type TimeWindow } from "@north/domain";
import { Modal } from "./ui.tsx";

export function GoalsForWindow({ goals, items, window: w, today, now, onAdd }: {
  goals: readonly Goal[]; items: readonly PlanItem[]; window: TimeWindow; today: string; now: string; onAdd: (g: Goal, min: number) => void;
}) {
  const [pick, setPick] = useState<Goal | null>(null);
  const need = goalsNeedingTime(goals, items, today);
  if (!need.length) return null;
  return (
    <section className="card gfw" aria-labelledby="gfw-h" data-testid="goals-for-window">
      <h3 id="gfw-h" className="gsub">Goals that need time today</h3>
      <ul className="gfw-list">{need.map((n) => (
        <li key={n.goal.id}><button type="button" className="gfw-btn" data-testid="gfw-goal" data-name={n.goal.name} onClick={() => setPick(n.goal)}>
          <b>{n.goal.name}</b><span className="small muted">{n.line}</span><span aria-hidden="true">›</span></button></li>))}</ul>
      {pick && <MinutesSheet goal={pick} items={items} window={w} today={today} now={now} onClose={() => setPick(null)} onAdd={(m) => { onAdd(pick, m); setPick(null); }} />}
    </section>
  );
}

function MinutesSheet({ goal, items, window: w, today, now, onClose, onAdd }: {
  goal: Goal; items: readonly PlanItem[]; window: TimeWindow; today: string; now: string; onClose: () => void; onAdd: (min: number) => void;
}) {
  const r = effortReport(goal, items, today), choices = minuteChoices(r, dailyGoal(goal.effort));
  const [min, setMin] = useState<number>(choices.find((c) => c.min === 30)?.min ?? 30);
  const [other, setOther] = useState<string | null>(null);
  const m = other !== null ? Number(other) : min;
  const ok = Number.isFinite(m) && m >= 1 && m <= 1440 && Math.round(m) === m;
  const p = ok ? goalMinutesPreview(goal, items, w, m, today, now) : null;
  return (
    <Modal open onClose={onClose} title={goal.name} className="sheet-dlg">
      <div className="gmin" data-testid="goal-minutes">
        <p className="gmin-q"><b>How many minutes for this goal?</b></p>
        <div className="plan-focus" role="group" aria-label="Minutes">
          {choices.map((c) => <button key={c.label} type="button" className="chip chip-btn" aria-pressed={other === null && min === c.min} onClick={() => { setMin(c.min); setOther(null); }}>{c.label}</button>)}
          <button type="button" className="chip chip-btn" aria-pressed={other !== null} onClick={() => setOther(other ?? "")}>Other</button>
        </div>
        {other !== null && <label className="field">Other minutes<input inputMode="numeric" autoFocus value={other} onChange={(e) => setOther(e.target.value.replace(/\D/g, "").slice(0, 4))} /></label>}
        {p && <ul className="gmin-lines small" data-testid="goal-minutes-preview">
          {p.share && <li>{p.share}</li>}
          {p.finish && <li>{p.finish}</li>}
          <li className={p.fits ? "" : "warn"}>{p.fit}</li>
        </ul>}
        {other !== null && !ok && <p className="small muted">Type 1 to 1440 minutes.</p>}
        <div className="controls">
          <button type="button" className="btn primary" data-testid="goal-minutes-add" disabled={!ok} onClick={() => onAdd(m)}>Add {ok ? `${m} min` : ""} to {w.title}</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
