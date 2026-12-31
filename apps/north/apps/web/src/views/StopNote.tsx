import { useState } from "react";
import { addDays, fmtMin, lastStop, minutesBetween, planSessions, startChoices, type PlanItem, type SessionTimes, type StopNote, type TimeWindow } from "@north/domain";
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

/** The plan's work log (slice 63): every start and stop, with the note left at each stop. Slice 113: ✎ fixes a start or end. */
export function WorkLog({ item, today, now, onEdit }: { item: PlanItem; today: string; now?: string; onEdit?: (k: number, t: SessionTimes) => string | null }) {
  const [open, setOpen] = useState<number | null>(null);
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
            <li key={`${k}-${s.in}`} data-testid="work-session">
              <span>{day(s.in)}{s.in.slice(11, 16)}–{s.out ? s.out.slice(11, 16) : "now"}{s.out ? ` · ${fmtMin(Math.max(0, minutesBetween(s.in, s.out)))}` : " · running"}
                {s.edited && <span className="small muted" data-testid="session-edited"> · edited</span>}
                {onEdit && now && open !== k && <button type="button" className="chip work-edit" data-testid="work-session-edit" onClick={() => setOpen(k)}
                  aria-label={`Fix the times of the session from ${s.in.slice(11, 16)}`} title="Fix the times" />}</span>
              {note && <span className="small muted">⏸ {stopLine(note, today)}</span>}
              {onEdit && now && open === k && <SessionEditor session={s} onCancel={() => setOpen(null)}
                onSave={(t) => { const bad = onEdit(k, t); if (!bad) setOpen(null); return bad; }} />}
            </li>);
        })}
      </ol>
    </section>
  );
}

/** Slice 113: the start (and, for a finished session, the end) of one work session, as times of its day. */
export function SessionEditor({ session, onSave, onCancel }: { session: { in: string; out?: string }; onSave: (t: SessionTimes) => string | null; onCancel: () => void }) {
  const [from, setFrom] = useState(session.in.slice(11, 16));
  const [to, setTo] = useState(session.out?.slice(11, 16) ?? "");
  const [err, setErr] = useState<string | null>(null);
  const outDay = (session.out ?? session.in).slice(0, 10);
  return (
    <div className="session-edit" data-testid="session-editor">
      <label className="field">Started<input type="time" value={from} onChange={(e) => { setFrom(e.target.value); setErr(null); }} data-testid="session-in" /></label>
      {session.out && <label className="field">Ended<input type="time" value={to} onChange={(e) => { setTo(e.target.value); setErr(null); }} data-testid="session-out" /></label>}
      {session.out && (() => { const m = /^\d{2}:\d{2}$/.test(from) && /^\d{2}:\d{2}$/.test(to) ? minutesBetween(`${session.in.slice(0, 10)}T${from}`, `${outDay}T${to}`) : NaN;
        return <span className="small muted" data-testid="session-worked">{Number.isFinite(m) && m > 0 ? `${fmtMin(m)} worked` : "Ended must be after Started"}</span>; })()}
      {err && <span className="small over-text" role="alert" data-testid="session-error">{err}</span>}
      <span className="controls">
        <button type="button" className="btn primary" data-testid="session-save"
          onClick={() => setErr(onSave({ in: `${session.in.slice(0, 10)}T${from}`, ...(session.out ? { out: `${outDay}T${to}` } : {}) }))}>Save</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      </span>
    </div>
  );
}

/**
 * Slice 113: "When did you start?" for the plan running now: quick picks, or any time.
 * Slice 141 (PBI 47): after ⏸ or ✓ it asks for both: when the work started and when it ended.
 */
export function RealStartSheet({ item, window, now, onSave, onClose }: {
  item: PlanItem; window?: Pick<TimeWindow, "start">; now: string; onSave: (t: SessionTimes) => string | null; onClose: () => void;
}) {
  const ss = planSessions(item), cur = ss.at(-1);
  const [err, setErr] = useState<string | null>(null);
  if (!cur) return null;
  const pick = (at: string) => setErr(onSave({ in: at, ...(cur.out ? { out: cur.out } : {}) }));
  const hm = (x: string) => x.slice(11, 16);
  return (
    <Modal open onClose={onClose} title={cur.out ? "When did you start and end?" : "When did you start?"}>
      {cur.out
        ? <p className="small muted" data-testid="start-done-note">{minutesBetween(cur.in, cur.out) < 2
          ? <>You {item.done ? "completed" : "stopped"} it at {hm(cur.out)}, but only {fmtMin(Math.max(0, minutesBetween(cur.in, cur.out)))} were logged. Set when you really started and ended.</>
          : <>You {item.done ? "completed" : "stopped"} it at {hm(cur.out)} after {fmtMin(minutesBetween(cur.in, cur.out))}. Did you work on it {hm(cur.in)}–{hm(cur.out)}?</>}</p>
        : <p className="small muted">You clocked in at {hm(cur.in)}. If the work began earlier, pick when, so the time you worked is right.</p>}
      {cur.out && <button type="button" className="btn primary" data-testid="start-keep" onClick={onClose}>Yes, {hm(cur.in)}–{hm(cur.out)}</button>}
      {cur.out && startChoices(item, window, now).length > 0 && <p className="small muted">Or it started earlier:</p>}
      <div className="start-picks" role="group" aria-label="When it started">
        {startChoices(item, window, now).map((c) => <button key={c.at} type="button" className="chip" data-testid="start-pick" onClick={() => pick(c.at)}>{c.label}</button>)}
      </div>
      {err && <span className="small over-text" role="alert" data-testid="start-error">{err}</span>}
      {cur.out && <p className="small muted">Or set both times:</p>}
      <SessionEditor session={cur.out ? { in: cur.in, out: cur.out } : { in: cur.in }} onCancel={onClose} onSave={(t) => onSave(t)} />
    </Modal>
  );
}

/**
 * Slice 141 (PBI 48): log time on a plan without ▶, for a day that is not today (▶ only clocks in
 * now). Asks when the work started and ended; the guess is the window's times, never after now.
 */
export function AddTimeSheet({ item, window, day, now, onSave, onClose }: {
  item: PlanItem; window?: Pick<TimeWindow, "start" | "end">; day: string; now: string; onSave: (t: { in: string; out: string }) => string | null; onClose: () => void;
}) {
  const n = now.slice(0, 16), hm = (x: string) => x.slice(11, 16);
  const ws = window && window.start.slice(0, 10) === day ? window.start.slice(0, 16) : `${day}T09:00`;
  const we0 = window && window.end.slice(0, 10) === day ? window.end.slice(0, 16) : `${day}T10:00`;
  const we = we0 > n ? n : we0;
  const [from, setFrom] = useState(hm(ws));
  const [to, setTo] = useState(hm(we));
  const [err, setErr] = useState<string | null>(null);
  const ok = /^\d{2}:\d{2}$/.test(from) && /^\d{2}:\d{2}$/.test(to);
  const m = ok ? minutesBetween(`${day}T${from}`, `${day}T${to}`) : NaN;
  return (
    <Modal open onClose={onClose} title="Add time">
      <p className="small muted" data-testid="addtime-note">When did you work on {item.text.length > 60 ? `${item.text.slice(0, 59)}…` : item.text} on {prettyDay(day)}?</p>
      <div className="session-edit" data-testid="addtime-editor">
        <label className="field">Started<input type="time" value={from} onChange={(e) => { setFrom(e.target.value); setErr(null); }} data-testid="addtime-in" /></label>
        <label className="field">Ended<input type="time" value={to} onChange={(e) => { setTo(e.target.value); setErr(null); }} data-testid="addtime-out" /></label>
        <span className="small muted" data-testid="addtime-worked">{Number.isFinite(m) && m > 0 ? `${fmtMin(m)} worked` : "Ended must be after Started"}</span>
        {err && <span className="small over-text" role="alert" data-testid="addtime-error">{err}</span>}
        <span className="controls">
          <button type="button" className="btn primary" data-testid="addtime-save" onClick={() => setErr(ok ? onSave({ in: `${day}T${from}`, out: `${day}T${to}` }) : "Enter a time")}>Save</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </span>
      </div>
    </Modal>
  );
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const prettyDay = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
