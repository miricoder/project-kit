/**
 * Slice 129 (PBI 40.6, deck slide 24): Schengen where it matters. Money: trip costs. Timeline: a band.
 * Goals: a trip goal shows its days (in GoalsTab). Counted as the EU short-stay calculator does.
 */
import type { Workspace } from "@north/test-fixtures";
import { addDays, diffDays, schengenBand, schengenKnown, schengenStatus, schengenTrips, tripSpend } from "@north/domain";
import { allPresence, reconciliation } from "../derive.ts";
import { usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { SchengenUnknown, SCH_UNKNOWN } from "./BorderCount.tsx";
import { TryDatesButton } from "./TryDates.tsx";

export const schengenPresence = (ws: Workspace, today: string) => allPresence(ws, { today });
const range = (a: string, b: string) => a === b ? prettyDate(a) : `${prettyDate(a)} – ${prettyDate(b)}`;
/** Slice 148: the band's dates carry their years ("Jul 2, 2026 – Jul 20, 2026" reads as "Jul 2 – Jul 20, 2026" in one year). */
const rangeY = (a: string, b: string) => a === b ? prettyDate(a, true) : a.slice(0, 4) === b.slice(0, 4) ? `${prettyDate(a)} – ${prettyDate(b, true)}` : `${prettyDate(a, true)} – ${prettyDate(b, true)}`;

/** Money: each trip in the area ahead, its days and what it costs, counted once as in the forecast. */
export function SchengenTripCosts({ ws, today }: { ws: Workspace; today: string }) {
  const all = schengenPresence(ws, today), list = schengenTrips(ws.trips, all, today);
  const known = schengenKnown(all, ws.borderCounts, today);
  if (!list.length) return null;
  const rec = reconciliation(ws);
  const cost = (id: string) => { const t = ws.trips.find((x) => x.id === id); return t ? tripSpend(t, ws.rules, rec).totalMinor : 0; };
  const total = list.reduce((n, t) => n + cost(t.id), 0);
  return (
    <article className="card sch-money" data-testid="money-schengen" aria-labelledby="sch-money-h">
      <span className="kicker">Schengen trips</span>
      <h3 id="sch-money-h" style={{ margin: "6px 0" }}>{list.length} trip{list.length === 1 ? "" : "s"} · {usd0(total)}</h3>
      <TryDatesButton ws={ws} presence={all} today={today} testId="money-schengen-try" className="btn ghost" />
      <ul className="sch-money-list">
        {list.map((t) => (
          <li key={t.id} data-testid="money-schengen-trip">
            <span><strong>{t.name}</strong>{t.optional ? <> <span className="badge optional">optional</span></> : null}</span>
            <span className="small muted">{range(t.from, t.to)} · {t.days} day{t.days === 1 ? "" : "s"} · {!known ? SCH_UNKNOWN : t.overOn ? <span className="neg">over 90 from {prettyDate(t.overOn)}</span> : `${t.leftAfter} left after`}</span>
            <span className="num">{usd0(cost(t.id))}</span>
          </li>))}
      </ul>
    </article>
  );
}

/** Timeline: the last 180 days and the next 180, days in the area marked, past solid and planned faded. */
export function SchengenBandView({ ws, today }: { ws: Workspace; today: string }) {
  const from = addDays(today, -179), days = 360;
  const presence = schengenPresence(ws, today);
  if (!schengenKnown(presence, ws.borderCounts, today)) return (
    <section className="card sch-band" data-testid="tl-schengen" aria-label="Schengen days">
      <div className="sch-band-head"><strong>Schengen</strong></div>
      <SchengenUnknown ws={ws} today={today} />
      <TryDatesButton ws={ws} presence={presence} today={today} testId="tl-schengen-try" className="btn ghost" />
    </section>);
  const b = schengenBand(presence, today, from, days);
  if (!b.runs.length) return null;
  const st = schengenStatus(presence, today);
  const pos = (d: string) => `${(diffDays(d, from) / days) * 100}%`;
  const wid = (r: { from: string; to: string }) => `${((diffDays(r.to, r.from) + 1) / days) * 100}%`;
  return (
    <section className="card sch-band" data-testid="tl-schengen" aria-label="Schengen days">
      <div className="sch-band-head">
        <strong>Schengen</strong>
        <span className="small" data-testid="tl-schengen-left">{b.leftToday} days left today</span>
        {b.lowest.left < b.leftToday && <span className="small muted" data-testid="tl-schengen-low">· lowest {b.lowest.left} on {prettyDate(b.lowest.date)}</span>}
      </div>
      <div className="sch-band-bar" role="img" aria-label={b.runs.map((r) => `${r.kind} ${rangeY(r.from, r.to)}, ${r.days} days`).join("; ")}>
        {b.runs.map((r) => <span key={r.from} className={`sch-run ${r.kind}`} style={{ left: pos(r.from), width: wid(r) }} />)}
        <span className="sch-today" style={{ left: pos(today) }} aria-hidden="true" />
      </div>
      <div className="sch-band-axis small muted"><span data-testid="tl-schengen-from">{prettyDate(from, true)}</span><span>Today</span><span data-testid="tl-schengen-to">{prettyDate(b.to, true)}</span></div>
      <div className="sch-band-runs small" data-testid="tl-schengen-runs">
        {b.runs.map((r) => <span key={r.from} className={r.kind}>{rangeY(r.from, r.to)} · {r.days} day{r.days === 1 ? "" : "s"}{r.kind === "planned" ? " planned" : ""}</span>)}
      </div>
      <div className="sch-band-dates small" data-testid="tl-schengen-dates">
        {st.inside && <span data-testid="tl-schengen-leave">Must leave by {st.latestExit ? prettyDate(st.latestExit, true) : "today"}</span>}
        <span data-testid="tl-schengen-full">Next full 90 from {st.full90 ? prettyDate(st.full90, true) : "—"}</span>
        <TryDatesButton ws={ws} presence={presence} today={today} testId="tl-schengen-try" className="btn ghost" />
      </div>
    </section>
  );
}
