import { useState } from "react";
import { addDays, fmtMin, lastStop, minutesBetween, planSessions, type PlanItem, type StopNote } from "@north/domain";
import { Modal } from "../components/ui.tsx";

const WHY = ["Interrupted", "Blocked", "Taking a break", "Out of time", "Switched task"];
const dayLabel = (d: string, today: string) => d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow"
  : new Date(`${d}T12:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
/** "by Today 17:00", "by Tomorrow 09:00", "by Fri, Mar 5 10:00". */
export const byLabel = (by: string, today: string) => `${dayLabel(by.slice(0, 10), today)} ${by.slice(11, 16)}`;
/** One line for a stop note: "Blocked · next: call Sam · complete by Tomorrow 09:00". */
export function stopLine(s: StopNote, today: string): string {
  return [s.why, s.next ? `next: ${s.next}` : "", s.by ? `complete by ${byLabel(s.by, today)}` : ""].filter(Boolean).join(" · ");
}

/**
 * The stop note (slice 63): asked when a plan is stopped but not complete. Why it stopped, what is
 * next, and when it should be complete. Every answer is optional; "Later" leaves a reminder on the plan.
 */
export function StopNoteSheet({ item, now, onSave, onLater }: {
  item: PlanItem; now: string; onSave: (note: { why?: string; next?: string; by?: string }) => void; onLater: () => void;
}) {
  const today = now.slice(0, 10), n = now.slice(0, 16);
  const prev = lastStop(item);
  const [why, setWhy] = useState(prev?.why ?? "");
  const [next, setNext] = useState(prev?.next ?? "");
  const [day, setDay] = useState(prev?.by?.slice(0, 10) ?? today);
  const [at, setAt] = useState(prev?.by?.slice(11, 16) ?? "");
  const s = planSessions(item).at(-1);
  const mins = s?.out ? Math.max(0, minutesBetween(s.in, s.out)) : 0;
  const by = at ? `${day}T${at}` : "";
  const bad = !!by && by <= n;
  const inHour = (() => { const d = new Date(`${n}:00Z`); d.setUTCMinutes(d.getUTCMinutes() + 60); return d.toISOString().slice(0, 16); })();
  const quick = [
    { label: `In 1 hour · ${inHour.slice(11, 16)}`, v: inHour },
    ...(n.slice(11, 16) < "19:30" ? [{ label: "Tonight · 20:00", v: `${today}T20:00` }] : []),
    { label: "Tomorrow · 09:00", v: `${addDays(today, 1)}T09:00` },
  ];
  return (
    <Modal open onClose={onLater} title="Stopped, not complete" className="stop-note">
      <div className="grid" style={{ gap: 12 }} data-testid="stop-note">
        <p className="small muted" data-testid="stop-note-head"><b className="stop-note-plan">{item.text}</b><br />
          {s?.out ? `Worked ${s.in.slice(11, 16)}–${s.out.slice(11, 16)} · ${fmtMin(mins)}. ` : ""}Leave a note so you know where to pick up.</p>
        <fieldset className="stop-field">
          <legend className="small">Why did it stop?</legend>
          <div className="chips">{WHY.map((w) => <button key={w} type="button" className={`chip${why === w ? " on" : ""}`} aria-pressed={why === w} onClick={() => setWhy(why === w ? "" : w)}>{w}</button>)}</div>
          <input type="text" data-testid="stop-why" aria-label="Why did it stop" placeholder="Or say why" value={WHY.includes(why) ? "" : why} onChange={(e) => setWhy(e.target.value)} maxLength={300} />
        </fieldset>
        <label className="field">What's next?
          <textarea data-testid="stop-next" rows={2} placeholder="e.g. Send the draft to Sam" value={next} onChange={(e) => setNext(e.target.value)} maxLength={600} />
        </label>
        <fieldset className="stop-field">
          <legend className="small">Projected completion</legend>
          <div className="chips">{quick.map((q) => <button key={q.v} type="button" className={`chip${by === q.v ? " on" : ""}`} aria-pressed={by === q.v} onClick={() => { setDay(q.v.slice(0, 10)); setAt(q.v.slice(11, 16)); }}>{q.label}</button>)}</div>
          <div className="stop-when">
            <label className="field">Day<input type="date" data-testid="stop-by-day" aria-label="Complete by day" value={day} min={today} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
            <label className="field">Time<input type="time" data-testid="stop-by-time" aria-label="Complete by time" value={at} onChange={(e) => setAt(e.target.value)} /></label>
          </div>
          {bad && <span className="small over" role="alert">Pick a time later than now.</span>}
        </fieldset>
        <div className="controls">
          <button type="button" className="btn primary" data-testid="stop-save" disabled={bad || (!why.trim() && !next.trim() && !by)}
            onClick={() => onSave({ why, next, ...(by ? { by } : {}) })}>Save note</button>
          <button type="button" className="btn ghost" data-testid="stop-later" onClick={onLater}>Later</button>
        </div>
      </div>
    </Modal>
  );
}

/** The plan's work log (slice 63): every start and stop, with the note left at each stop. */
export function WorkLog({ item, today }: { item: PlanItem; today: string }) {
  const ss = planSessions(item), notes = item.stops ?? [];
  if (!ss.length && !notes.length) return null;
  const total = ss.reduce((t, s) => t + (s.out ? Math.max(0, minutesBetween(s.in, s.out)) : 0), 0);
  const day = (st: string) => (st.slice(0, 10) === today ? "" : `${dayLabel(st.slice(0, 10), today)} `);
  return (
    <section className="work-log" data-testid="work-log" aria-label="Work log">
      <span className="small muted">Work log{total ? ` · ${fmtMin(total)} worked` : ""}</span>
      <ol>
        {ss.map((s, k) => {
          const note = s.out ? notes.find((x) => x.at >= s.out! && (k === ss.length - 1 || x.at < ss[k + 1]!.in)) : undefined;
          return (
            <li key={s.in} data-testid="work-session">
              <span>{day(s.in)}{s.in.slice(11, 16)}–{s.out ? s.out.slice(11, 16) : "now"}{s.out ? ` · ${fmtMin(Math.max(0, minutesBetween(s.in, s.out)))}` : " · running"}</span>
              {note && <span className="small muted">⏸ {stopLine(note, today)}</span>}
            </li>);
        })}
      </ol>
    </section>
  );
}
