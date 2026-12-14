import { useState } from "react";
import {
  fmtMin, inProgressBy, localStamp, membersOf, moveTo, postponeChoices, statusOf, windowWhen, withStatus,
  type MoveTarget, type PlanItem, type TimeWindow,
} from "@north/domain";
import { Modal } from "../components/ui.tsx";
import { prettyDate } from "../time.ts";

/**
 * Quick update (slice 58): what a tapped notification opens. Each plan gets three buttons: Done,
 * In progress (finished by: 15 min, 30 min, 1 h, 2 h or a time) and Postpone (in 1 hour, the next
 * window, tonight, tomorrow 09:00, or a day and time). A window that has ended offers its close-out.
 */
export function QuickUpdate({ window: w, planId, windows, items, now, onApply, onCloseOut, onShow, onClose }: {
  window?: TimeWindow; planId?: string; windows: TimeWindow[]; items: PlanItem[]; now: string;
  onApply: (patch: { windows?: TimeWindow[]; items: PlanItem[] }, msg: string) => void;
  onCloseOut?: () => void; onShow?: () => void; onClose: () => void;
}) {
  const plans = w ? membersOf(w, items) : items.filter((i) => i.id === planId);
  const home = w ?? windows.find((x) => x.id === plans[0]?.windowId);
  const [panel, setPanel] = useState<{ id: string; mode: "progress" | "postpone" } | null>(null);
  const [eta, setEta] = useState("");
  const [day, setDay] = useState(now.slice(0, 10));
  const [at, setAt] = useState("09:00");
  const [msg, setMsg] = useState<string | null>(null);
  const short = (t: string) => (t.length > 40 ? `${t.slice(0, 39)}…` : t);
  const stamp = () => localStamp(new Date());
  const apply = (patch: { windows?: TimeWindow[]; items: PlanItem[] }, m: string) => { onApply(patch, m); setMsg(m); setPanel(null); };
  const done = (i: PlanItem) => apply({ items: items.map((x) => (x.id === i.id ? withStatus(x, "done", stamp()) : x)) }, `${short(i.text)}: done.`);
  const progress = (i: PlanItem, by: number | string) => {
    const r = inProgressBy(items, i.id, by, stamp());
    if (!r) { setMsg("Pick a time later than now."); return; }
    apply({ items: r.items }, `${short(i.text)}: in progress, finish by ${r.by.slice(0, 10) === now.slice(0, 10) ? "" : `${prettyDate(r.by.slice(0, 10))} `}${r.by.slice(11, 16)}.`);
  };
  const postpone = (i: PlanItem, to: MoveTarget) => {
    const r = moveTo(windows, items, i.id, to, stamp());
    apply({ windows: r.windows, items: r.items }, `${short(i.text)}: moved to ${to.date ? prettyDate(to.date) : "Later"}${to.start ? ` ${to.start}` : ""}${r.window ? ` · in ${r.window.title}` : ""}.`);
  };
  const ended = !!w && !w.closed && w.end <= now.slice(0, 16);
  const choices = postponeChoices(windows, now);
  const meta = (i: PlanItem) => [statusOf(i) === "in_progress" ? "In progress" : statusOf(i) === "waiting" ? "Waiting" : "",
    i.start ? `${i.start}${i.time ? `–${i.time}` : ""}` : i.time ? `by ${i.time}` : "", i.durationMin ? fmtMin(i.durationMin) : ""].filter(Boolean).join(" · ");
  return (
    <Modal open onClose={onClose} title={home ? home.title : "Update plan"} className="quick-update">
      <div className="grid" style={{ gap: 12 }} data-testid="quick-update">
        {home && <p className="small muted" data-testid="qu-when">{windowWhen(home)}{w?.closed ? " · closed" : ended ? " · ended" : ""}</p>}
        {msg && <p className="small qu-msg" role="status" data-testid="qu-msg">{msg}</p>}
        {!plans.length && <p className="small muted">No plans in this window.</p>}
        <ul className="qu-list">
          {plans.map((i) => {
            const isDone = statusOf(i) === "done", open = panel?.id === i.id ? panel.mode : null;
            return (
              <li key={i.id} className="qu-plan" data-testid="qu-plan">
                <div className="qu-head"><b className={isDone ? "qu-strike" : ""}>{i.text}</b>{meta(i) && <span className="small muted">{meta(i)}</span>}</div>
                {isDone ? <span className="small qu-done">✓ Done</span> : w?.closed ? null : <>
                  <div className="qu-acts" role="group" aria-label={`Update ${short(i.text)}`}>
                    <button type="button" className="btn qu-btn-done" data-testid="qu-done" onClick={() => done(i)}>✓ Done</button>
                    <button type="button" className="btn qu-btn-prog" data-testid="qu-progress" aria-expanded={open === "progress"} onClick={() => { setPanel(open === "progress" ? null : { id: i.id, mode: "progress" }); setEta(""); }}>In progress</button>
                    <button type="button" className="btn qu-btn-post" data-testid="qu-postpone" aria-expanded={open === "postpone"} onClick={() => { setPanel(open === "postpone" ? null : { id: i.id, mode: "postpone" }); setDay(now.slice(0, 10)); }}>Postpone</button>
                  </div>
                  {open === "progress" && <div className="qu-panel" data-testid="qu-progress-panel">
                    <span className="small muted">Finished by</span>
                    <div className="chips">{[15, 30, 60, 120].map((m) => <button key={m} type="button" className="chip" onClick={() => progress(i, m)}>{fmtMin(m)}</button>)}</div>
                    <div className="qu-row"><label className="field">Or at<input type="time" aria-label="Finish by" value={eta} onChange={(e) => setEta(e.target.value)} /></label>
                      <button type="button" className="btn primary" data-testid="qu-eta-set" disabled={!eta} onClick={() => progress(i, eta)}>Set</button></div>
                  </div>}
                  {open === "postpone" && <div className="qu-panel" data-testid="qu-postpone-panel">
                    <div className="chips">{choices.map((c) => <button key={c.id} type="button" className="chip" data-testid={`qu-to-${c.id}`} onClick={() => postpone(i, c.to)}>{c.label}</button>)}</div>
                    <div className="qu-row"><label className="field">Day<input type="date" aria-label="Postpone to day" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
                      <label className="field">Time<input type="time" aria-label="Postpone to time" value={at} onChange={(e) => setAt(e.target.value)} /></label>
                      <button type="button" className="btn primary" data-testid="qu-move" disabled={!day || `${day}T${at || "23:59"}` <= now.slice(0, 16)} onClick={() => postpone(i, { date: day, ...(at ? { start: at } : {}) })}>Move</button></div>
                  </div>}
                </>}
              </li>);
          })}
        </ul>
        <div className="controls">
          {ended && onCloseOut && <button type="button" className="btn primary" data-testid="qu-closeout" onClick={onCloseOut}>Close out {w!.title}</button>}
          {onShow && <button type="button" className="btn" data-testid="qu-show" onClick={onShow}>Show {home ? "window" : "plan"}</button>}
          <button type="button" className="btn ghost" data-testid="qu-close" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}
