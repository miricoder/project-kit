import { useState, type ReactNode } from "react";
import { kindInfo, statusOf, type PlanItem, type TimeKind, type TimeWindow } from "@north/domain";

/**
 * FEAT-PLAN-002 Figure 1: the high-density time-window card. A progress ring, the window's time, a thin bar of time planned,
 * a plan table (drag handle, title with pencil, status, cost with pencil) and one action row for the chosen plan.
 * It only draws; every change goes back through the Plan view so Undo, clocks and the ledger stay one path.
 */
export interface PlanCardRow { item: PlanItem; kind: TimeKind; mult: number; costMinor: number; clockedIn: boolean; paused: boolean; minutes: number }

export function PlanCard({
  w, dateLabel, rows, totalMin, plannedMin, donePct, live, leftLabel, selecting, selected, money, aside,
  onPick, onRename, onCost, onStart, onPause, onComplete, onReschedule, onMore, onOpen, onAdd, onReorder, onSelectMode,
}: {
  w: TimeWindow; dateLabel: string; rows: PlanCardRow[]; totalMin: number; plannedMin: number; donePct: number; live: boolean; leftLabel: string;
  selecting: boolean; selected: string[]; money: (minor: number) => string; aside?: ReactNode;
  onPick: (id: string) => void; onRename: (id: string, text: string) => void; onCost: (id: string) => void; onStart: (id: string) => void; onPause: (id: string) => void;
  onComplete: (id: string) => void; onReschedule: (id: string) => void; onMore: (id: string) => void; onOpen: () => void; onAdd: () => void;
  onReorder: (id: string, before: string | null) => void; onSelectMode: () => void;
}) {
  const open = rows.filter((r) => statusOf(r.item) !== "done");
  const [cur, setCur] = useState<string | null>(null);
  const [folded, setFolded] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [drag, setDrag] = useState<{ id: string; over: string | null; after: boolean } | null>(null);
  const chosen = rows.find((r) => r.item.id === cur) ?? rows.find((r) => r.clockedIn) ?? open[0] ?? rows[0] ?? null;
  const c = chosen?.item, done = !!c && statusOf(c) === "done";
  const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`;
  const barPct = totalMin ? Math.min(100, Math.round((plannedMin / totalMin) * 100)) : 0;
  const R = 34, C = 2 * Math.PI * R;
  const focusKind = chosen ? kindInfo(chosen.kind) : null;
  const statusLabel = (r: PlanCardRow) => statusOf(r.item) === "done" ? "Done" : r.clockedIn ? "In progress" : r.paused ? "Paused"
    : r.item.status === "waiting" ? "Waiting" : r.item.priority === "low" ? "Optional" : "Planned";
  const statusTone = (r: PlanCardRow) => statusOf(r.item) === "done" ? "done" : r.clockedIn ? "prog" : r.paused ? "pause" : r.item.priority === "low" ? "opt" : "plan";
  const tm = (iso: string) => iso.slice(11, 16);

  return (
    <div className={`pc-wrap${aside ? " with-aside" : ""}`} data-testid="pc-wrap">
      <section className="card pc" data-testid="plan-card" aria-label={`${w.title} plan card`}>
        <div className="pc-head">
          <span className="pc-title"><span aria-hidden="true">🗓</span> <strong>Daily Plan</strong> <span className="muted">{dateLabel}</span></span>
          <span className="pc-head-acts">
            {focusKind && <span className="pc-focus" data-testid="pc-focus"><i style={{ background: focusKind.color }} aria-hidden="true" />{live ? "Focused" : "Next"} · {focusKind.label}</span>}
            <button type="button" className="btn ghost pc-icon" data-testid="pc-fold" aria-expanded={!folded} aria-label={folded ? "Show the plan list" : "Fold the plan list"} onClick={() => setFolded(!folded)}>{folded ? "⤢" : "⤡"}</button>
            <button type="button" className="btn ghost pc-icon" data-testid="pc-open" aria-label={`Open ${w.title}`} onClick={onOpen}>⋮</button>
          </span>
        </div>
        <div className="pc-top">
          <div className="pc-ring" data-testid="pc-ring" role="img" aria-label={`${donePct}% complete`}>
            <svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r={R} className="pc-ring-bg" />
              <circle cx="40" cy="40" r={R} className="pc-ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - donePct / 100)} transform="rotate(-90 40 40)" /></svg>
            <span className="pc-ring-n"><b>{donePct}%</b><small>COMPLETE</small></span>
          </div>
          <div className="pc-time">
            <span className="pc-kicker">TIME WINDOW{live ? ` · NOW · ${leftLabel} left` : ""}</span>
            <span className="pc-range" data-testid="pc-range">{tm(w.start)} – {tm(w.end)}</span>
            <span className="small pc-sub"><span>{hm(totalMin)} total</span> <span className="pc-dot-g" aria-hidden="true">●</span> <span data-testid="pc-planned">{hm(plannedMin)} planned</span></span>
            <span className="pc-bar" aria-label={`${barPct}% of the window planned`}><i style={{ width: `${barPct}%` }} /></span>
          </div>
          <span className="pc-barpct small" aria-hidden="true">{barPct}%</span>
        </div>
        {!folded && <div className="pc-table" role="table" aria-label={`Plans in ${w.title}`}>
          <div className="pc-tr pc-th" role="row"><span role="columnheader">PLAN</span><span role="columnheader">STATUS</span><span role="columnheader">COST</span><span aria-hidden="true" /></div>
          {rows.map((r) => {
            const i = r.item, on = chosen?.item.id === i.id, k = kindInfo(r.kind);
            return (
              <div key={i.id} role="row" data-testid="pc-row" data-pc-plan={i.id}
                className={`pc-tr${on ? " on" : ""}${statusOf(i) === "done" ? " done" : ""}${selected.includes(i.id) ? " picked" : ""}${drag?.over === i.id && drag.id !== i.id ? ` drop-${drag.after ? "after" : "before"}` : ""}`}>
                <span role="cell" className="pc-plan">
                  <span className="pc-grip" data-testid="pc-grip" aria-hidden="true" title="Drag to change the order"
                    onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setDrag({ id: i.id, over: null, after: false }); }}
                    onPointerMove={(e) => { if (drag?.id !== i.id) return; const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-testid=pc-row]");
                      if (!row) return; const b = row.getBoundingClientRect(); setDrag({ id: i.id, over: row.dataset.pcPlan!, after: e.clientY > b.top + b.height / 2 }); }}
                    onPointerUp={() => { const d = drag; setDrag(null); if (!d?.over || d.over === i.id) return;
                      const ids = rows.map((x) => x.item.id).filter((x) => x !== i.id); onReorder(i.id, d.after ? ids[ids.indexOf(d.over) + 1] ?? null : d.over); }}
                    onPointerCancel={() => setDrag(null)}>⋮⋮</span>
                  {selecting && <input type="checkbox" className="pc-check" data-testid="pc-select" checked={selected.includes(i.id)} onChange={() => onPick(i.id)} aria-label={`Select ${i.text}`} />}
                  <i className="pc-kdot" style={{ background: k.color }} title={k.label} aria-hidden="true" />
                  {editing?.id === i.id
                    ? <form className="pc-edit" onSubmit={(e) => { e.preventDefault(); const t = editing.text.trim(); if (t && t !== i.text) onRename(i.id, t); setEditing(null); }}>
                        <input data-testid="pc-title-input" aria-label={`New name for ${i.text}`} value={editing.text} maxLength={1200} autoFocus onChange={(e) => setEditing({ id: i.id, text: e.target.value })}
                          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setEditing(null); } }} onBlur={(e) => e.currentTarget.form?.requestSubmit()} />
                      </form>
                    : <button type="button" className="pc-name" data-testid="pc-name" onClick={() => (selecting ? onPick(i.id) : setCur(i.id))} aria-pressed={on} title={i.text}>{i.text}</button>}
                  {editing?.id !== i.id && statusOf(i) !== "done" && <button type="button" className="btn ghost pc-pen" data-testid="pc-rename" aria-label={`Rename ${i.text}`} onClick={() => setEditing({ id: i.id, text: i.text })}>✎</button>}
                </span>
                <span role="cell" className={`pc-status s-${statusTone(r)}`} data-testid="pc-status"><i aria-hidden="true" />{statusLabel(r)}</span>
                <span role="cell" className="pc-cost">
                  <button type="button" className={`pc-costbtn${r.costMinor ? " has" : ""}`} data-testid="pc-cost" aria-label={r.costMinor ? `Cost of ${i.text}: ${money(r.costMinor)}. Edit` : `Add a cost to ${i.text}`} onClick={() => onCost(i.id)}>
                    {money(r.costMinor)} <span aria-hidden="true">✎</span></button>
                </span>
                <span role="cell"><button type="button" className="btn ghost pc-chev" data-testid="pc-details" aria-label={`Details for ${i.text}`} onClick={() => onMore(i.id)}>›</button></span>
              </div>);
          })}
          <div className="pc-tr pc-addrow" role="row">
            <span role="cell"><button type="button" className="pc-add" data-testid="pc-add" onClick={onAdd}>＋ Add plan item</button></span>
            <span role="cell" /><span role="cell" className="small muted pc-freemin">{Math.max(0, Math.round(totalMin - plannedMin))} min free</span><span role="cell" />
          </div>
        </div>}
        {folded && <p className="small muted pc-folded" data-testid="pc-folded">{rows.length} plan{rows.length === 1 ? "" : "s"} · {open.length} open · tap ⤢ to show</p>}
        <div className="pc-actions" role="toolbar" aria-label={c ? `Actions for ${c.text}` : "Plan actions"} data-testid="pc-actions">
          <button type="button" className="pc-act ok" data-testid="pc-complete" disabled={!c} onClick={() => c && onComplete(c.id)}><span aria-hidden="true">{done ? "↺" : "✔"}</span> {done ? "Reopen" : "Complete"}</button>
          <button type="button" className="pc-act" data-testid="pc-pause" disabled={!c || !chosen?.clockedIn} onClick={() => c && onPause(c.id)}><span aria-hidden="true">❙❙</span> Pause</button>
          <button type="button" className="pc-act go" data-testid="pc-start" disabled={!c || done || !!chosen?.clockedIn} onClick={() => c && onStart(c.id)}><span aria-hidden="true">▷</span> {chosen?.paused ? "Resume" : "Start"}</button>
          <button type="button" className="pc-act" data-testid="pc-addcost" disabled={!c} onClick={() => c && onCost(c.id)}><span aria-hidden="true">＋</span> Add Cost</button>
          <button type="button" className="pc-act" data-testid="pc-reschedule" disabled={!c || done} onClick={() => c && onReschedule(c.id)}><span aria-hidden="true">🗓</span> Reschedule</button>
          <button type="button" className="pc-act" data-testid="pc-more" disabled={!c} onClick={() => c && onMore(c.id)}><span aria-hidden="true">⋮</span> More</button>
        </div>
        <div className="pc-foot small muted">
          {c ? <span data-testid="pc-chosen">Actions apply to <b>{c.text.length > 48 ? `${c.text.slice(0, 47)}…` : c.text}</b>. Tap a plan to choose it.</span> : <span>Add a plan to act on it here.</span>}
          {rows.length > 0 && <button type="button" className="chip" data-testid="pc-select-mode" aria-pressed={selecting} onClick={onSelectMode}>{selecting ? "Done selecting" : "☑ Select several"}</button>}
        </div>
      </section>
      {aside}
    </div>
  );
}
