/**
 * Slice 148 (PBI 53, asks review step 5): Try dates. Pick enter and leave days and a buffer of spare days; NORTH says
 * whether the stay fits, the last day to leave, the first dates that fit and when a full 90 is back. Nothing is saved
 * unless you choose "Plan this visit" (a window and a trip, with Undo).
 */
import { addDays, BUFFERS, schengenKnown, tryDates, type Presence } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useState } from "react";
import { useStore } from "../store.tsx";
import { prettyDate } from "../time.ts";
import { PlanVisit, type AddedVisit } from "./PlanVisit.tsx";
import { Modal } from "./ui.tsx";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const BUF_KEY = "north.schengen.buffer";
const readBuf = (): number => { try { const n = Number(localStorage.getItem(BUF_KEY) ?? "2"); return BUFFERS.includes(n as 0) ? n : 2; } catch { return 2; } };

export function TryDatesSheet({ ws, presence, today, onClose, onPlan }: { ws: Workspace; presence: readonly Presence[]; today: string; onClose: () => void; onPlan: (from: string, to: string) => void }) {
  const [from, setFrom] = useState(addDays(today, 14)), [to, setTo] = useState(addDays(today, 27));
  const [buffer, setBufState] = useState(readBuf);
  const setBuffer = (n: number) => { setBufState(n); try { localStorage.setItem(BUF_KEY, String(n)); } catch { /* per device */ } };
  const dated = ISO.test(from) && ISO.test(to) && to >= from;
  const r = dated ? tryDates(presence, from, to, buffer) : null;
  const known = schengenKnown(presence, ws.borderCounts, today);
  const spare = buffer ? ` and keep ${buffer} spare` : "";
  return (
    <Modal open onClose={onClose} title="Try dates" className="sheet-dlg try-sheet">
      <div className="try-dates" data-testid="try-dates">
        {!known && <p className="small warn-text" data-testid="try-unknown">Your past stays aren&apos;t in NORTH yet, so this counts only the dates you try.</p>}
        <div className="form-grid">
          <label className="field">Enter<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="try-from" /></label>
          <label className="field">Leave<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} data-testid="try-to" /></label>
        </div>
        <div className="try-buffer" role="radiogroup" aria-label="Days to keep spare">
          <span className="small">Keep spare</span>
          {BUFFERS.map((n) => <button key={n} type="button" role="radio" aria-checked={buffer === n} className={buffer === n ? "chip on" : "chip"} data-testid={`try-buffer-${n}`} onClick={() => setBuffer(n)}>{n} {n === 1 ? "day" : "days"}</button>)}
        </div>
        {!dated && <p className="small danger-text" role="alert">Choose the day you enter and the day you leave, on or after it.</p>}
        {r && <div className={r.ok ? "visit-check ok" : "visit-check over"} role="status" data-testid="try-result">
          {r.ok
            ? <><b>✓ Fits{r.buffer ? ` with ${r.buffer} spare` : ""}</b><span>{r.days} {r.days === 1 ? "day" : "days"} · day {r.dayOn} of 90 on {prettyDate(to, true)} · {r.spare} spare at the busiest</span></>
            : <><b>Past {r.limit} from {prettyDate(r.overOn!, true)}</b><span>{r.fitsFrom ? `${r.days} days fit${spare} from ${prettyDate(r.fitsFrom, true)} to ${prettyDate(addDays(r.fitsFrom, r.days - 1), true)}.` : "No stay this long fits in the next year."}</span></>}
        </div>}
        {r && !r.ok && r.fitsFrom && <button type="button" className="btn" data-testid="try-use-fit" onClick={() => { setFrom(r.fitsFrom!); setTo(addDays(r.fitsFrom!, r.days - 1)); }}>Try those dates</button>}
        {r && <table className="visit-steps" data-testid="try-steps"><tbody>
          <tr><th scope="row">Enter</th><td>{prettyDate(from, true)}</td></tr>
          <tr><th scope="row">Leave</th><td>{prettyDate(to, true)}</td></tr>
          <tr><th scope="row">Must leave by{r.buffer ? ` (${r.buffer} spare)` : ""}</th><td data-testid="try-leave-by">{r.mustLeaveBy ? prettyDate(r.mustLeaveBy, true) : "No days free"}</td></tr>
          <tr><th scope="row">Full {r.limit} again from</th><td data-testid="try-full">{r.full90After ? prettyDate(r.full90After, true) : "—"}</td></tr>
        </tbody></table>}
        <p className="small muted" data-testid="try-nothing-saved">Nothing is saved. Your past stays don&apos;t change. {r?.disclaimer}</p>
        <div className="sch-count-btns">
          {r?.ok && <button type="button" className="btn primary" data-testid="try-plan" onClick={() => onPlan(from, to)}>Plan this visit</button>}
          <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}

/** A "Try dates" button with its sheet, and Plan this visit (window + trip) with Undo. */
export function TryDatesButton({ ws, presence, today, testId = "sch-try", className = "btn" }: { ws: Workspace; presence: readonly Presence[]; today: string; testId?: string; className?: string }) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState(false), [plan, setPlan] = useState<{ from: string; to: string } | null>(null), [added, setAdded] = useState<AddedVisit | null>(null);
  const undo = (a: AddedVisit) => {
    dispatch({ type: "patch", patch: { trips: ws.trips.filter((t) => t.id !== a.tripId), windows: (ws.windows ?? []).filter((w) => w.id !== a.windowId), rules: ws.rules.filter((x) => !a.ruleIds.includes(x.id)) } });
    setAdded(null);
  };
  return (
    <>
      <button type="button" className={className} data-testid={testId} onClick={() => { setAdded(null); setOpen(true); }}>Try dates</button>
      {added && <p className="sch-added" data-testid="try-added" role="status"><span>Added “{added.name}” as a window and a trip.</span>
        <button type="button" className="btn ghost" onClick={() => undo(added)}>Undo</button></p>}
      {open && <TryDatesSheet ws={ws} presence={presence} today={today} onClose={() => setOpen(false)} onPlan={(from, to) => { setOpen(false); setPlan({ from, to }); }} />}
      {plan && <PlanVisit ws={ws} presence={presence} initial={plan} onClose={() => setPlan(null)} onAdded={(a) => { setPlan(null); setAdded(a); }} />}
    </>
  );
}
