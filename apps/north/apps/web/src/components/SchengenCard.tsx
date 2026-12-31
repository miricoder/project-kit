/**
 * Slice 126 (PBI 40, owner-approved 2026-12-28): one Schengen card. Days left of 90 in the 180 days to today, and,
 * while in the area, the planned exit, the latest exit for this stay and the next date a 30-day stay fits; outside it,
 * the next visit and when a stay fits again. Counted as the EU short-stay calculator does. Trips shows it in full;
 * Today shows one line (SchengenLine) while you are in the area or a visit is near.
 */
import { addDays, schengenKnown, schengenStatus, type Presence, type SchengenStatus } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useState } from "react";
import { prettyDate } from "../time.ts";
import { useStore } from "../store.tsx";
import { PlanVisit, type AddedVisit } from "./PlanVisit.tsx";
import { BorderCountBox, SchengenUnknown, SCH_UNKNOWN } from "./BorderCount.tsx";
import { TryDatesButton } from "./TryDates.tsx";

/** The place a stay comes from: the city of a trip's stay that day, the trip's name, or a window's "Where". */
export function stayPlace(ws: Workspace, source: string | undefined, day: string): string | null {
  if (!source) return null;
  if (source.startsWith("window:")) return ws.windows?.find((w) => w.id === source.slice(7))?.where?.trim() || null;
  const trip = ws.trips.find((t) => t.id === source);
  if (!trip) return null;
  return trip.stays.find((s) => s.checkIn <= day && s.checkOut >= day)?.city || trip.name || null;
}
const flightOn = (ws: Workspace, source: string | undefined, day: string) =>
  !!source && !!ws.trips.find((t) => t.id === source)?.legs.some((l) => l.date === day && l.fromZone === "schengen");

function Ring({ left }: { left: number }) {
  const r = 30, c = 2 * Math.PI * r, pct = Math.max(0, Math.min(1, left / 90));
  return (
    <svg className="sch-ring" width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
      <circle cx="38" cy="38" r={r} fill="none" className="sch-ring-bg" strokeWidth="8" />
      {pct > 0 && <circle cx="38" cy="38" r={r} fill="none" className={left <= 10 ? "sch-ring-fill low" : "sch-ring-fill"} strokeWidth="8" strokeLinecap="round"
        strokeDasharray={`${(c * pct).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 38 38)" />}
    </svg>
  );
}

export function SchengenCard({ ws, presence, today, st: given }: { ws: Workspace; presence: readonly Presence[]; today: string; st?: SchengenStatus }) {
  const st = given ?? schengenStatus(presence, today);
  const ins = st.inside, up = st.upcoming;
  const place = ins ? stayPlace(ws, ins.source, today) : null;
  const { dispatch } = useStore();
  const known = schengenKnown(presence, ws.borderCounts, today);
  const [planning, setPlanning] = useState(false);
  const [added, setAdded] = useState<AddedVisit | null>(null);
  const undo = (a: AddedVisit) => {
    dispatch({ type: "patch", patch: { trips: ws.trips.filter((t) => t.id !== a.tripId), windows: (ws.windows ?? []).filter((w) => w.id !== a.windowId), rules: ws.rules.filter((r) => !a.ruleIds.includes(r.id)) } });
    setAdded(null);
  };
  return (
    <section className="card sch-card" aria-labelledby="sch-card-h" data-testid="schengen-card">
      <h2 id="sch-card-h">Schengen</h2>
      {!known && <SchengenUnknown ws={ws} today={today} />}
      {known && <><div className="sch-head">
        <div className="sch-ring-wrap"><Ring left={st.left} /><span className="sch-left" data-testid="sch-left"><b>{st.left}</b><small>days left</small></span></div>
        <div className="sch-head-text">
          <strong data-testid="sch-used">{st.used} of 90 used</strong>
          <span className="small muted">in the 180 days to today</span>
          {ins && <span className="small" data-testid="sch-since">In the Schengen area since {prettyDate(ins.since)}{place ? ` · ${place}` : ""}</span>}
        </div>
      </div>
      <div className="sch-tiles">
        {ins && <div className="sch-tile" data-testid="sch-exit"><span className="sch-k">{flightOn(ws, ins.source, ins.until) ? "Your return flight" : "Your last day in"}</span>
          <span className="sch-v">{prettyDate(ins.until)}</span>
          {st.latestExit && st.latestExit >= ins.until
            ? <span className="sch-s">{st.leftAfterExit} days left after it</span>
            : <span className="sch-s danger-text">Over 90 from {prettyDate(st.latestExit ? addDays(st.latestExit, 1) : ins.since)}</span>}</div>}
        {ins && <div className="sch-tile" data-testid="sch-latest"><span className="sch-k">Latest exit for this stay</span>
          <span className="sch-v warn-text">{st.latestExit ? prettyDate(st.latestExit, true) : "Today"}</span><span className="sch-s">day 90 if you stay on</span></div>}
        {!ins && up && <div className="sch-tile" data-testid="sch-upcoming"><span className="sch-k">Next visit</span>
          <span className="sch-v">{prettyDate(up.from)} – {prettyDate(up.to)}</span>
          <span className={up.overOn ? "sch-s danger-text" : "sch-s"}>{up.overOn ? `Over 90 from ${prettyDate(up.overOn)}` : `${up.leftAfter} days left after it`}</span></div>}
        <div className="sch-tile" data-testid="sch-next"><span className="sch-k">Next {st.nextDays}-day stay from</span>
          <span className="sch-v">{st.nextEntry ? prettyDate(st.nextEntry, true) : "—"}</span>
          <span className="sch-s">{ins ? `after you leave on ${prettyDate(ins.until)}` : st.nextEntry === today ? "from today" : `a full 90 from ${st.full90 ? prettyDate(st.full90) : "—"}`}</span></div>
      </div>
      <BorderCountBox ws={ws} today={today} /></>}
      {added && <p className="sch-added" data-testid="visit-added" role="status"><span>Added “{added.name}” as a window and a trip.</span>
        <button type="button" className="btn ghost" onClick={() => undo(added)}>Undo</button></p>}
      <div className="sch-count-btns">
        <button type="button" className="btn sch-plan" data-testid="sch-plan" onClick={() => { setAdded(null); setPlanning(true); }}>Plan a visit</button>
        <TryDatesButton ws={ws} presence={presence} today={today} />
      </div>
      <p className="small muted">{st.disclaimer}</p>
      {planning && <PlanVisit ws={ws} presence={presence} onClose={() => setPlanning(false)} onAdded={(a) => { setPlanning(false); setAdded(a); }} />}
    </section>
  );
}

/** Today's one line: only while in the area or a visit starts within 30 days. */
export function SchengenLine({ st, onOpen, unknown = false }: { st: SchengenStatus; onOpen: () => void; unknown?: boolean }) {
  if (!st.onToday) return null;
  const ins = st.inside, up = st.upcoming;
  const text = unknown ? (up ? `visit in ${up.inDays} ${up.inDays === 1 ? "day" : "days"} · ${SCH_UNKNOWN}` : `days left: — · ${SCH_UNKNOWN}`) : ins
    ? `${st.left} days left · leaving ${prettyDate(ins.until)}`
    : up ? (up.overOn ? `visit in ${up.inDays} ${up.inDays === 1 ? "day" : "days"} · over 90 from ${prettyDate(up.overOn)}` : `visit in ${up.inDays} ${up.inDays === 1 ? "day" : "days"} · ${up.leftAfter} days left after it`) : "";
  const warn = unknown || (!!ins && (!st.latestExit || st.latestExit < ins.until)) || !!up?.overOn;
  return (
    <button type="button" className={warn ? "sch-line warn" : "sch-line"} data-testid="schengen-line" onClick={onOpen}>
      <span className="sch-line-k">Schengen</span><span className="sch-line-v">{text}</span><span aria-hidden="true">›</span>
    </button>
  );
}
