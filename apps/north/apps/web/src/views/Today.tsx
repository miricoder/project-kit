import { useMemo } from "react";
import type { Workspace } from "@north/test-fixtures";
import { addDays } from "@north/domain";
import { reconciliation, story, timeline } from "../derive.ts";
import { usd, usd0 } from "../fmt.ts";
import { monthName, prettyDate } from "../time.ts";
import { Metric, Modal, RunwayChart, ScenarioBars, Timeline } from "../components/ui.tsx";
import { useRef, useState } from "react";
import { exportScreenshot, UNREDACTED_OPT_IN } from "../capture.ts";
import { PlanReminders } from "../components/PlanReminders.tsx";
import { isEmptyWorkspace, scrollToWhenReady } from "../scrollTo.ts";

export function Today({ ws, today, onQuickAdd, go }: { ws: Workspace; today: string; onQuickAdd: () => void; go: (r: "forecast" | "workspace" | "plan") => void }) {
  const s = useMemo(() => story(ws, today), [ws, today]);
  const root = useRef<HTMLDivElement>(null);
  const [shot, setShot] = useState(false);
  const [unredacted, setUnredacted] = useState(false);
  const [shotError, setShotError] = useState<string | null>(null);
  const lodging = useMemo(() => timeline(ws, today, addDays(today, 365)).find((i) => i.kind === "lodging" && i.confirmation), [ws, today]);
  const checkingName = ws.accounts.find((a) => a.kind === "checking")?.name;
  const upcoming = useMemo(() => timeline(ws, today, addDays(today, 120)).slice(0, 6), [ws, today]);
  const risk = s.fundingGap
    ? { tone: "danger", title: "Funding gap", body: `${usd0(s.fundingGap.amountMinor)} short on ${prettyDate(s.fundingGap.date, true)}. A forecast gap, not a real negative balance.` }
    : s.reserveBreach
      ? { tone: "", title: `Reserve breach · ${monthName(s.reserveBreach.date.slice(0, 7))}`, body: `Checking falls below the ${usd0(s.reserve)} reserve on ${prettyDate(s.reserveBreach.date, true)}.` }
      : { tone: "ok", title: "No reserve risk", body: `Checking stays above ${usd0(s.reserve)} through ${prettyDate(s.endDate, true)}.` };

  return (
    <div className="grid" data-testid="view-today" ref={root}>
      {isEmptyWorkspace(ws) && (
        <section className="card callout" aria-labelledby="start-h" data-testid="get-started">
          <span className="kicker">Get started</span>
          <h2 id="start-h" style={{ margin: "6px 0" }}>Bring in your data</h2>
          <p className="muted">This workspace is empty. Import a file you already have instead of typing everything in, or restore an encrypted backup.</p>
          <div className="controls" style={{ marginTop: 10 }}>
            <button className="btn primary" type="button" onClick={() => { go("workspace"); scrollToWhenReady("imp-h"); }}>Import a file</button>
            <button className="btn" type="button" onClick={() => { go("workspace"); scrollToWhenReady("priv-h"); }}>Restore a backup</button>
            <button className="btn" type="button" onClick={() => { go("workspace"); scrollToWhenReady("acct-h"); }}>Add accounts</button>
            <button className="btn ghost" type="button" onClick={onQuickAdd}>Add a transaction</button>
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>Import takes bank CSV exports, the NORTH spreadsheet template, and NORTH v8 backups. You see a preview first; nothing changes until you approve it.</p>
        </section>
      )}
      {reconciliation(ws).suggestions.length > 0 && (
        <section className="card callout" data-testid="reconcile-notice">
          <strong>{reconciliation(ws).suggestions.length === 1 ? "A trip cost may be counted twice" : `${reconciliation(ws).suggestions.length} trip costs may be counted twice`}</strong>
          <p className="small muted" style={{ margin: "4px 0 8px" }}>A payment looks like a stay or flight already priced on the trip. Both are counted until you decide.</p>
          <button className="btn" type="button" onClick={() => { go("workspace"); scrollToWhenReady("rec-h"); }}>Review trip costs</button>
        </section>
      )}
      <section className="hero" aria-labelledby="story-h">
        <div>
          <span className="kicker">30-second story</span>
          <h2 id="story-h" data-testid="hero-story">{s.headline}</h2>
          <p className="muted">{s.sentence}</p>
        </div>
        <div className="side">
          <span className="small muted">Net liquidity now</span>
          <span className="big num" data-testid="primary-total-today">{usd0(s.netLiquidity)}</span>
          <span className={`small ${s.projectedNet >= 0 ? "pos" : "neg"}`}>{usd0(s.projectedNet, true)} projected by {prettyDate(s.endDate)}</span>
        </div>
      </section>

      <section aria-label="Key metrics" className="grid g4">
        <Metric id="metric-checking" label="Checking" value={usd(s.checking)} badge="actual" why={s.formulas.checking} note={checkingName ? <span data-sensitive="account">{checkingName}</span> : undefined} />
        <Metric id="metric-cash" label="Physical cash" value={usd(s.cash)} badge="actual" />
        <Metric id="metric-debt" label="Card debt" value={usd(s.debt)} tone={s.debt > 0 ? "warn-t" : undefined} badge="actual" why={s.formulas.debt} />
        <Metric id="metric-net-liquidity" valueTestId="net-liquidity-value" label="Net liquidity" value={usd(s.netLiquidity)} badge="actual" why={s.formulas.netLiquidity} />
        <Metric id="metric-projected" label={s.projectedNet >= 0 ? "Forecast new savings" : "Forecast loss"} value={usd0(s.projectedNet, true)} tone={s.projectedNet >= 0 ? "pos" : "neg"} badge="estimate" note={`to ${prettyDate(s.endDate)}`} why={s.formulas.projected} />
        <Metric id="metric-daily" label="Total daily spend now" value={`${usd(s.dailySpend)}/day`} badge="estimate" note="next 30 days" why={s.formulas.daily} />
        <Metric id="metric-schengen" label="Schengen days left" value={`${s.schengenRemaining} / 90`} tone={s.schengenRemaining < 15 ? "warn-t" : undefined}
          note={s.schengenLowest ? `lowest ${s.schengenLowest.remaining} on ${prettyDate(s.schengenLowest.date)}` : undefined} why={s.formulas.schengen} />
        <Metric id="metric-liq-end" label="Projected liquidity" value={usd0(s.projectedEndLiquidity)} badge="estimate" note={prettyDate(s.endDate, true)} />
      </section>

      <section className="grid g3" aria-label="Risk and next move">
        <article className={`card callout ${risk.tone}`} data-testid="risk-card">
          <span className="kicker">Reserve risk</span>
          <h3 style={{ margin: "6px 0" }}>{risk.title}</h3>
          <p className="muted">{risk.body}</p>
        </article>
        <article className="card callout ok" data-testid="next-move-card">
          <span className="kicker">Next move</span>
          <h3 style={{ margin: "6px 0" }}>{s.nextMove.title}</h3>
          <p className="muted">{s.nextMove.detail}</p>
          <button className="btn" type="button" style={{ marginTop: 12 }} onClick={() => go("forecast")}>Compare scenarios</button>
        </article>
        <article className="card" data-testid="next-trip-card">
          <span className="kicker">Next travel</span>
          {s.nextTrip ? (<>
            <h3 style={{ margin: "6px 0" }}>{s.nextTrip.title}</h3>
            <p className="muted">{prettyDate(s.nextTrip.date, true)} · {s.nextTrip.detail}</p>
            {lodging?.confirmation && <p className="small muted">Hotel ref <span className="mono" data-sensitive="booking">{lodging.confirmation}</span></p>}
            <p className="small"><span className={`badge ${s.nextTrip.status === "optional" ? "optional" : s.nextTrip.status === "committed" ? "committed" : "estimate"}`}>{s.nextTrip.status}</span></p>
          </>) : <p className="muted" style={{ marginTop: 6 }}>No trips planned. Add one in Workspace.</p>}
        </article>
      </section>

      <PlanReminders ws={ws} today={today} openPlan={() => go("plan")} />

      <section className="grid split" aria-label="Charts">
        <article className="card"><h2>Cash runway</h2><RunwayChart points={s.runway} reserve={s.reserve} label="Projected checking balance" /></article>
        <article className="card"><h2>Scenario comparison</h2>
          <p className="small muted" style={{ marginBottom: 12 }}>Net savings to {prettyDate(s.endDate)}</p>
          <ScenarioBars items={s.scenarioResults} />
        </article>
      </section>

      <section className="grid split" aria-label="Upcoming">
        <article className="card"><h2>Next flights, stays and deadlines</h2><Timeline items={upcoming} empty="Nothing in the next 120 days." /></article>
        <article className="card"><h2>Quick actions</h2>
          <div className="grid" style={{ gap: 10 }}>
            <button className="btn primary" type="button" onClick={onQuickAdd}>Add expense or income</button>
            <button className="btn" type="button" onClick={() => go("workspace")}>Plan a trip or edit commitments</button>
            <button className="btn" type="button" onClick={() => go("forecast")}>Open the forecast</button>
            <button className="btn" type="button" onClick={() => setShot(true)}>Save screenshot</button>
          </div>
        </article>
      </section>
      <Modal open={shot} onClose={() => { setShot(false); setUnredacted(false); setShotError(null); }} title="Save a screenshot of Today">
        <p className="muted">Saved to this device as a PNG. Account names and booking references are hidden unless you choose otherwise. Screenshots are not backups.</p>
        <label className="check"><input type="checkbox" checked={unredacted} onChange={(e) => setUnredacted(e.target.checked)} /> {UNREDACTED_OPT_IN}</label>
        {shotError && <p role="alert" className="error">{shotError}</p>}
        <button className="btn primary" type="button" onClick={async () => {
          try {
            const blob = await exportScreenshot(root.current!, unredacted ? { unredacted: true, optIn: UNREDACTED_OPT_IN } : {});
            const url = URL.createObjectURL(blob); const a = document.createElement("a");
            a.href = url; a.download = `north-today-${today}${unredacted ? "" : "-redacted"}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
            setShot(false);
          } catch (e) { setShotError(e instanceof Error ? e.message : "Could not create the image"); }
        }}>Save {unredacted ? "unredacted" : "redacted"} PNG</button>
      </Modal>
    </div>
  );
}
