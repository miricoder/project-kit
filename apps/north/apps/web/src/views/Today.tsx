import { useMemo } from "react";
import type { Workspace } from "@north/test-fixtures";
import { addDays, budgetRows, moneyGoals, goalTotal, goalWhen, needsDecision, schengenKnown, sortGoals, spanLastDay, usd as money, windowVelocity, windowWhenLabel } from "@north/domain";
import { useStore } from "../store.tsx";
import { UploadCosts } from "./UploadCosts.tsx";
import { SchengenTripCosts } from "../components/SchengenPlaces.tsx";
import { SCH_UNKNOWN } from "../components/BorderCount.tsx";
import { CardsCard } from "../components/Cards.tsx";
import { YourYear } from "../components/YourYear.tsx";
import { MoneyCalm } from "../components/MoneyCalm.tsx";
import { WhatIf } from "../components/WhatIf.tsx";
import { DecisionBadge, Goals } from "./Goals.tsx";
import { allPresence, reconciliation, story, timeline } from "../derive.ts";
import { usd, usd0 } from "../fmt.ts";
import { monthName, prettyDate } from "../time.ts";
import { Metric, Modal, RunwayChart, ScenarioBars, Timeline } from "../components/ui.tsx";
import { useRef, useState } from "react";
import { exportScreenshot, UNREDACTED_OPT_IN } from "../capture.ts";
import { PlanReminders } from "../components/PlanReminders.tsx";
import { isEmptyWorkspace, scrollToWhenReady } from "../scrollTo.ts";
import { MoneyStory } from "../components/MoneyStory.tsx";
import { MoneyExtras, MoneyHub } from "./Money.tsx";
import { openMoney, openTrips } from "../moneyNav.ts";
import { MoneyView } from "../components/MoneyView.tsx";
import { moneyLook, setMoneyLook, type MoneyLook } from "../moneyLook.ts";
import { useEffect } from "react";

export function Today({ ws, today, onQuickAdd, go, focusId = null, r1 = false }: { r1?: boolean; ws: Workspace; today: string; onQuickAdd: () => void; go: (r: "forecast" | "plan" | "goals" | "settings") => void; focusId?: string | null }) {
  const s = useMemo(() => story(ws, today), [ws, today]);
  const schKnown = schengenKnown(allPresence(ws, { today }), ws.borderCounts, today);
  const root = useRef<HTMLDivElement>(null);
  const [shot, setShot] = useState(false);
  const [unredacted, setUnredacted] = useState(false);
  const [shotError, setShotError] = useState<string | null>(null);
  const { dispatch } = useStore();
  const [upload, setUpload] = useState(false);
  const [upMsg, setUpMsg] = useState("");
  const [goalsOpen, setGoalsOpen] = useState(false); // slice 107: Money → Goals with a cost (Release 1)
  const spans = (ws.windows ?? []).filter((w) => w.level === "span" && !w.closed && spanLastDay(w) >= today).sort((a, b) => a.start.localeCompare(b.start));
  const budgeted = spans.filter((w) => w.budget?.on);
  const lodging = useMemo(() => timeline(ws, today, addDays(today, 365)).find((i) => i.kind === "lodging" && i.confirmation), [ws, today]);
  const checkingName = ws.accounts.find((a) => a.kind === "checking")?.name;
  const upcoming = useMemo(() => timeline(ws, today, addDays(today, 120)).slice(0, 6), [ws, today]);
  const risk = s.fundingGap
    ? { tone: "danger", title: "Funding gap", body: `${usd0(s.fundingGap.amountMinor)} short on ${prettyDate(s.fundingGap.date, true)}. A forecast gap, not a real negative balance.` }
    : s.reserveBreach
      ? { tone: "", title: `Reserve breach · ${monthName(s.reserveBreach.date.slice(0, 7))}`, body: `Checking falls below the ${usd0(s.reserve)} reserve on ${prettyDate(s.reserveBreach.date, true)}.` }
      : { tone: "ok", title: "No reserve risk", body: `Checking stays above ${usd0(s.reserve)} through ${prettyDate(s.endDate, true)}.` };

  // Slice 140: the redesigned Money tab (Release 1), with the page below kept whole as "Previous Money view".
  const [look, setLook] = useState<MoneyLook>(moneyLook);
  useEffect(() => { const on = (e: Event) => setLook((e as CustomEvent<MoneyLook>).detail); addEventListener("north-money-look", on); return () => removeEventListener("north-money-look", on); }, []);
  const getStarted = isEmptyWorkspace(ws) && (
        <section className="card callout" aria-labelledby="start-h" data-testid="get-started">
          <span className="kicker">Get started</span>
          <h2 id="start-h" style={{ margin: "6px 0" }}>Bring in your data</h2>
          <p className="muted">This workspace is empty. Import a file you already have instead of typing everything in, or restore an encrypted backup.</p>
          <div className="controls" style={{ marginTop: 10 }}>
            <button className="btn primary" type="button" onClick={() => openMoney("import", "imp-h")}>Import a file</button>
            <button className="btn" type="button" onClick={() => { go("settings"); scrollToWhenReady("priv-h"); }}>Restore a backup</button>
            <button className="btn" type="button" data-testid="start-restore-email" onClick={() => { go("settings"); scrollToWhenReady("restore-email-h"); }}>Restore windows from an email</button>
            <button className="btn" type="button" onClick={() => openMoney("accounts", "acct-h")}>Add accounts</button>
            <button className="btn ghost" type="button" onClick={onQuickAdd}>Add a transaction</button>
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>Import takes bank CSV exports, the NORTH spreadsheet template, and NORTH v8 backups. You see a preview first; nothing changes until you approve it.</p>
        </section>
      );
  const reconcile = reconciliation(ws).suggestions.length > 0 && (
        <section className="card callout" data-testid="reconcile-notice">
          <strong>{reconciliation(ws).suggestions.length === 1 ? "A trip cost may be counted twice" : `${reconciliation(ws).suggestions.length} trip costs may be counted twice`}</strong>
          <p className="small muted" style={{ margin: "4px 0 8px" }}>A payment looks like a stay or flight already priced on the trip. Both are counted until you decide.</p>
          <button className="btn" type="button" onClick={() => openMoney("transactions", "rec-h")}>Review trip costs</button>
        </section>
      );
  if (r1 && look === "new") return (
    <div className="grid" data-testid="view-today" ref={root}>
      {getStarted}
      {reconcile}
      <MoneyView ws={ws} today={today} story={s} focusId={focusId} onQuickAdd={onQuickAdd} />
    </div>
  );

  return (
    <div className="grid" data-testid="view-today" ref={root}>
      {r1 && !isEmptyWorkspace(ws) && <MoneyCalm ws={ws} today={today}><WhatIf ws={ws} today={today} /></MoneyCalm>}
      {r1 && <p className="small" style={{ margin: 0 }}><button className="btn ghost" type="button" data-testid="mv-new" onClick={() => setMoneyLook("new")}>Back to the new Money view</button></p>}
      {getStarted}
      {reconcile}
      {!isEmptyWorkspace(ws) && <MoneyStory ws={ws} today={today} story={s} onAddCommitment={() => openMoney("commitments", "com-h")} />}
      {moneyGoals(ws.goals ?? []).length > 0 && (() => {
        const goals = moneyGoals(ws.goals ?? []);
        const next = sortGoals(goals.filter((g) => g.decision !== "dropped" && g.from && (g.to ?? g.from) >= today), "date")[0];
        const open = needsDecision(goals);
        return (
          <section className="card goals-today" aria-labelledby="tg-h" data-testid="today-goals">
            <div className="controls" style={{ justifyContent: "space-between" }}>
              <h2 id="tg-h" style={{ margin: 0 }}>Goals</h2>
              <button className="btn" type="button" onClick={() => { if (r1) { setGoalsOpen(true); scrollToWhenReady("money-goals"); } else go("goals"); }}>Review goals</button>
            </div>
            {next && <p style={{ margin: "8px 0 4px" }}><span className="small muted">Next:</span> <strong>{next.name}</strong> · <strong>{goalWhen(next, today)}</strong> · {usd0(goalTotal(next))} <DecisionBadge d={next.decision} /></p>}
            {open.length > 0 && <p className="small warn-t" style={{ margin: 0 }}>{open.length} goal{open.length === 1 ? "" : "s"} still to decide{open[0]!.decideBy ? ` · first by ${prettyDate(open[0]!.decideBy)}` : ""}: {open.slice(0, 3).map((g) => g.name).join(", ")}{open.length > 3 ? "…" : ""}</p>}
          </section>);
      })()}
      {r1 && <details className="card money-goals" id="money-goals" data-testid="money-goals" open={goalsOpen} onToggle={(e) => setGoalsOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary><b>Goals with a cost</b> <span className="small muted">· {moneyGoals(ws.goals ?? []).length} · add, edit, decide</span></summary>
        {goalsOpen && <Goals ws={ws} today={today} part="money" />}
      </details>}
      {spans.length > 0 && (() => {   // slices 71 and 73: every window ahead, its velocity and money, and costs to upload
        const t = budgeted.map((w) => budgetRows(w).total).reduce((a, x) => ({ plan: a.plan + x.plan, spent: a.spent + x.spent }), { plan: 0, spent: 0 });
        const toApprove = budgeted.filter((w) => !w.budget?.approvedAt && budgetRows(w).rows.length > 0);
        return (
          <section className="card compass-wins" data-testid="compass-costs" aria-labelledby="cc-h">
            <div className="controls" style={{ justifyContent: "space-between" }}>
              <h2 id="cc-h" style={{ margin: 0 }}>Windows</h2>
              {budgeted.length > 0 && <button className="btn primary" type="button" data-testid="compass-upload" onClick={() => { setUpMsg(""); setUpload(true); }}>Upload costs</button>}
            </div>
            {budgeted.length > 0 && <p className="small muted" style={{ margin: "8px 0 0" }}>{budgeted.length} window{budgeted.length === 1 ? "" : "s"} with a budget · {money(t.spent)} spent of {money(t.plan)} planned</p>}
            {toApprove.length > 0 && <p className="small warn-t" style={{ margin: "4px 0 0" }} data-testid="compass-approve">Budget to approve: {toApprove.map((w) => w.title).join(", ")}</p>}
            {upMsg && <p className="small" role="status" data-testid="compass-upload-msg">{upMsg}</p>}
            <ul className="compass-win-list">{spans.slice(0, 8).map((w) => {
              const v = windowVelocity(w, ws.planItems ?? [], today), b = w.budget?.on ? budgetRows(w).total : null;
              return <li key={w.id}><button type="button" className="compass-win" data-testid="compass-window" onClick={() => { location.hash = `#/plan?open=window:${w.id}`; }}>
                <span className="compass-win-h"><b>{w.title}</b><span className={`pace-tag ${v.status.replace(" ", "-")}`}>{v.status === "not started" ? windowWhenLabel(w, today) : v.status === "ended" ? "Ended" : `${v.status[0]!.toUpperCase()}${v.status.slice(1)} · ${windowWhenLabel(w, today)}`}</span></span>
                <span className="small muted">{v.tasks.doneNow} of {v.tasks.total} tasks{b ? ` · ${money(b.spent)} of ${money(b.plan)}` : ""}</span>
                {v.next && <span className="small">Next: {v.next.text}{v.next.due ? ` · due ${prettyDate(v.next.due)}` : ""}</span>}
              </button></li>; })}</ul>
          </section>);
      })()}
      {upload && <UploadCosts windows={ws.windows ?? []} onClose={() => setUpload(false)}
        onSave={(next, added) => { dispatch({ type: "patch", patch: { windows: next } }); setUpload(false); setUpMsg(`${added} cost${added === 1 ? "" : "s"} added as spent.`); }} />}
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
        <Metric id="metric-net-liquidity" valueTestId="net-liquidity-value" label="Net liquidity" value={usd(s.netLiquidity)} badge="actual" why={s.formulas.netLiquidity} />
        <Metric id="metric-projected" label={s.projectedNet >= 0 ? "Forecast new savings" : "Forecast loss"} value={usd0(s.projectedNet, true)} tone={s.projectedNet >= 0 ? "pos" : "neg"} badge="estimate" note={`to ${prettyDate(s.endDate)}`} why={s.formulas.projected} />
        <Metric id="metric-daily" label="Total daily spend now" value={`${usd(s.dailySpend)}/day`} badge="estimate" note="next 30 days" why={s.formulas.daily} />
        <Metric id="metric-schengen" label="Schengen days left" value={schKnown ? `${s.schengenRemaining} / 90` : "—"} tone={schKnown && s.schengenRemaining < 15 ? "warn-t" : undefined}
          note={!schKnown ? SCH_UNKNOWN : s.schengenLowest ? `lowest ${s.schengenLowest.remaining} on ${prettyDate(s.schengenLowest.date)}` : undefined} why={s.formulas.schengen} />
      </section>
      <details className="more-metrics" data-testid="more-metrics">
        <summary>More numbers · checking, cash, card debt, projected liquidity</summary>
        <section aria-label="More metrics" className="grid g4">
        <Metric id="metric-checking" label="Checking" value={usd(s.checking)} badge="actual" why={s.formulas.checking} note={checkingName ? <span data-sensitive="account">{checkingName}</span> : undefined} />
        <Metric id="metric-cash" label="Physical cash" value={usd(s.cash)} badge="actual" />
        <Metric id="metric-debt" label="Card debt" value={usd(s.debt)} tone={s.debt > 0 ? "warn-t" : undefined} badge="actual" why={s.formulas.debt} />
        <Metric id="metric-liq-end" label="Projected liquidity" value={usd0(s.projectedEndLiquidity)} badge="estimate" note={prettyDate(s.endDate, true)} />
        </section>
      </details>

      <CardsCard ws={ws} today={today} />

      <YourYear ws={ws} today={today} />

      <MoneyHub ws={ws} focusId={focusId} onQuickAdd={onQuickAdd} />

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
          </>) : <p className="muted" style={{ marginTop: 6 }}>No trips planned. Add one in Plan → Trips.</p>}
        </article>
      </section>

      <SchengenTripCosts ws={ws} today={today} />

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
            <button className="btn" type="button" onClick={() => { openTrips(); go("plan"); }}>Plan a trip</button>
            <button className="btn" type="button" onClick={() => openMoney("commitments", "com-h")}>Edit commitments</button>
            <button className="btn" type="button" onClick={() => go("forecast")}>Open the forecast</button>
            <button className="btn" type="button" onClick={() => setShot(true)}>Save screenshot</button>
          </div>
        </article>
      </section>
      <MoneyExtras ws={ws} focusId={focusId} />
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
