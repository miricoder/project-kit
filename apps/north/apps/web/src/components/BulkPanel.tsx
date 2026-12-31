/**
 * Slice 151 (FEAT-PLAN-002 PBI-1): the bulk panel. The plans selected, each removable; Complete and Delete at once;
 * and a bulk edit of status, cost (each or per hour), reschedule (day, start, end) or window, applied to all of them.
 * Every change has Undo (the view keeps the state before it).
 */
import { useState } from "react";
import { bulkProblem, STATUSES, type BulkChange, type PlanItem, type PlanStatus, type TimeWindow } from "@north/domain";

export function BulkPanel({ selected, windows, today, onApply, onComplete, onDelete, onRemove, onClear }: {
  selected: PlanItem[]; windows: TimeWindow[]; today: string;
  onApply: (c: BulkChange) => void; onComplete: () => void; onDelete: () => void; onRemove: (id: string) => void; onClear: () => void;
}) {
  const [status, setStatus] = useState<PlanStatus | "">("");
  const [cost, setCost] = useState("");
  const [per, setPer] = useState<"each" | "hour">("each");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [win, setWin] = useState("");
  const [sure, setSure] = useState(false);
  const [editing, setEditing] = useState(true);
  const n = selected.length;
  const amount = cost.trim() ? Math.round(Number(cost) * 100) : 0;
  const change: BulkChange = {
    ...(status ? { status } : {}), ...(cost.trim() ? { cost: { amountMinor: Number.isFinite(amount) ? amount : NaN, per } } : {}),
    ...(date ? { date } : {}), ...(start ? { start } : {}), ...(end ? { end } : {}), ...(win ? { windowId: win } : {}),
  };
  const problem = bulkProblem(change, n);
  const open = windows.filter((w) => !w.closed && !w.reward && w.date >= today && !w.level).sort((a, b) => a.start.localeCompare(b.start));
  const reset = () => { setStatus(""); setCost(""); setDate(""); setStart(""); setEnd(""); setWin(""); };
  return (
    <section className="bulk-panel" data-testid="bulk-panel" aria-label="Bulk select">
      <div className="bulk-title"><span><span aria-hidden="true">⧉</span> BULK SELECT</span></div>
      <div className="bulk-head">
        <strong data-testid="bulk-count">{n} selected</strong>
        <span className="bulk-head-acts">
          <button type="button" className="chip" data-testid="bulk-edit-toggle" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? "Hide edit" : "Bulk edit…"}</button>
          <button type="button" className="chip" data-testid="bulk-clear" onClick={onClear}>Clear</button></span>
      </div>
      {n > 0 && <ul className="bulk-chips" aria-label="Selected plans">
        {selected.map((i) => <li key={i.id} data-testid="bulk-chip"><span>{i.text.length > 40 ? `${i.text.slice(0, 39)}…` : i.text}</span>
          <button type="button" className="bulk-x" aria-label={`Unselect ${i.text}`} onClick={() => onRemove(i.id)}>×</button></li>)}
      </ul>}
      <div className="bulk-quick">
        <button type="button" className="btn primary" data-testid="bulk-complete" disabled={n === 0} onClick={onComplete}>✓ Complete {n}</button>
        {sure ? <span className="bulk-sure">
            <button type="button" className="btn danger" data-testid="bulk-delete-yes" onClick={() => { setSure(false); onDelete(); }}>Delete {n}</button>
            <button type="button" className="btn" onClick={() => setSure(false)}>Keep</button></span>
          : <button type="button" className="btn ghost danger" data-testid="bulk-delete" disabled={n === 0} onClick={() => setSure(true)}>Delete…</button>}
      </div>
      {editing && <form className="bulk-edit" aria-label="Bulk edit" onSubmit={(e) => { e.preventDefault(); if (problem) return; onApply(change); reset(); setEditing(false); }}>
        <span className="bulk-kicker">BULK EDIT</span>
        <label className="field">Status<select data-testid="bulk-status" value={status} onChange={(e) => setStatus(e.target.value as PlanStatus | "")}>
          <option value="">Keep</option>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
        <div className="bulk-row">
          <label className="field">Cost $<input data-testid="bulk-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="add a planned cost" /></label>
          <label className="field">How<select data-testid="bulk-cost-per" value={per} onChange={(e) => setPer(e.target.value as "each" | "hour")}>
            <option value="each">Each plan</option><option value="hour">Per hour planned</option></select></label>
        </div>
        <div className="bulk-row three">
          <label className="field">Reschedule<input type="date" data-testid="bulk-date" value={date} min={today} onChange={(e) => { setDate(e.target.value); if (e.target.value) setWin(""); }} /></label>
          <label className="field">Start<input type="time" data-testid="bulk-start" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field">End<input type="time" data-testid="bulk-end" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
        <label className="field">Move to window<select data-testid="bulk-window" value={win} onChange={(e) => { setWin(e.target.value); if (e.target.value) { setDate(""); setStart(""); setEnd(""); } }}>
          <option value="">Keep</option>{open.map((w) => <option key={w.id} value={w.id}>{w.title} · {w.date === today ? "" : `${w.date} `}{w.start.slice(11, 16)}–{w.end.slice(11, 16)}</option>)}</select></label>
        {problem && n > 0 && (status || cost || date || start || end || win) ? <p className="small" role="alert" data-testid="bulk-problem">{problem}</p> : null}
        <button type="submit" className="btn primary" data-testid="bulk-apply" disabled={!!problem}>Apply to {n} item{n === 1 ? "" : "s"}</button>
      </form>}
    </section>
  );
}
