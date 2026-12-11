import { useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { addDays, maxStay, presenceSet, schengen, usedOn, ENGINE_VERSION, type PeriodRow } from "@north/domain";
import { allPresence, allRules, runForecast, scenarios, timeline } from "../derive.ts";
import { usd, usd0 } from "../fmt.ts";
import { monthName, prettyDate } from "../time.ts";
import { Metric, Timeline } from "../components/ui.tsx";

const HORIZONS = [{ d: 91, l: "3 months" }, { d: 182, l: "6 months" }, { d: 365, l: "12 months" }, { d: 547, l: "18 months" }];

function label(p: PeriodRow, by: "month" | "quarter") {
  return by === "month" ? monthName(p.label) : p.label.replace("-", " ");
}

export function Forecast({ ws, today }: { ws: Workspace; today: string }) {
  const [by, setBy] = useState<"month" | "quarter">("month");
  const [horizon, setHorizon] = useState(182);
  const defs = scenarios(ws);
  const [sid, setSid] = useState("base");
  const def = defs.find((d) => d.id === sid) ?? defs[0]!;
  const f = useMemo(() => runForecast(ws, today, horizon, def.scenario, addDays(today, 1)), [ws, today, horizon, def]);
  const rows = by === "month" ? f.months : f.quarters;
  const end = addDays(today, horizon);
  const presence = useMemo(() => allPresence(ws, { includeOptional: !def.scenario.disabledGroups?.length }), [ws, def]);
  const sch = useMemo(() => schengen(presence, { from: today, to: end }), [presence, today, end]);
  const lowest = useMemo(() => {
    const set = presenceSet(presence); let lo = { r: 90, d: today };
    for (let i = 0; i <= horizon; i++) { const d = addDays(today, i); const r = Math.max(0, 90 - usedOn(set, d)); if (r < lo.r) lo = { r, d }; }
    return lo;
  }, [presence, today, horizon]);
  const rules = allRules(ws);
  const tl = useMemo(() => timeline(ws, today, end), [ws, today, end]);

  return (
    <div className="grid" data-testid="view-forecast">
      <section className="card" aria-label="Forecast controls">
        <div className="controls">
          <div className="seg" role="group" aria-label="Group by">
            <button type="button" aria-pressed={by === "month"} onClick={() => setBy("month")}>Month</button>
            <button type="button" aria-pressed={by === "quarter"} onClick={() => setBy("quarter")}>Quarter</button>
          </div>
          <label className="field">Horizon<select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>{HORIZONS.map((h) => <option key={h.d} value={h.d}>{h.l}</option>)}</select></label>
          <label className="field">Scenario<select value={sid} onChange={(e) => setSid(e.target.value)}>{defs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        </div>
      </section>

      <section className="grid g4" aria-label="Forecast totals">
        <Metric id="primary-total-forecast" label="Net savings in horizon" value={usd0(f.totals.netMinor, true)} tone={f.totals.netMinor >= 0 ? "pos" : "neg"} badge="estimate" note={`${prettyDate(addDays(today, 1))} – ${prettyDate(end, true)}`} />
        <Metric id="fc-cost-day" label="All cost / day" value={usd(f.totals.costPerDayMinor)} note={`income ${usd(f.totals.incomePerDayMinor)}/day`} />
        <Metric id="fc-surplus" label="Surplus / day · hour" value={`${usd(f.totals.surplusPerDayMinor, true)}`} note={`${usd(f.totals.surplusPerHourMinor, true)} per hour (24h equivalent)`} tone={f.totals.surplusPerDayMinor >= 0 ? "pos" : "neg"} />
        <Metric id="fc-risk" label="First reserve breach" value={f.reserveBreach ? prettyDate(f.reserveBreach.date, true) : "None"} tone={f.reserveBreach ? "warn-t" : "pos"}
          note={f.fundingGap ? `funding gap ${usd0(f.fundingGap.amountMinor)} on ${prettyDate(f.fundingGap.date)}` : "no funding gap"} />
      </section>

      <section className="card" aria-labelledby="table-h">
        <h2 id="table-h">{by === "month" ? "Monthly" : "Quarterly"} forecast · {def.name}</h2>
        <div className="tablewrap period-table">
          <table>
            <caption className="sr-only">Forecast by {by}; amounts in USD; partial periods marked</caption>
            <thead><tr>
              <th scope="col">Period</th><th scope="col" className="n">Income</th><th scope="col" className="n">Recurring</th><th scope="col" className="n">One-time</th>
              <th scope="col" className="n">Daily living</th><th scope="col" className="n">Cost/day</th><th scope="col" className="n">Net</th>
              <th scope="col" className="n">Checking end</th><th scope="col" className="n">Debt end</th><th scope="col" className="n">Net liquidity</th>
            </tr></thead>
            <tbody>{rows.map((p) => (
              <tr key={p.label} className={p.partial ? "partial" : undefined}>
                <th scope="row" style={{ color: "var(--text)", textTransform: "none", letterSpacing: 0, fontSize: 14, position: "static" }}>{label(p, by)}</th>
                <td className="n">{usd0(p.incomeMinor)}</td><td className="n">{usd0(p.recurringMinor)}</td><td className="n">{usd0(p.oneTimeMinor)}</td>
                <td className="n">{usd0(p.livingMinor)}</td><td className="n">{usd(p.costPerDayMinor)}</td>
                <td className={`n ${p.netMinor >= 0 ? "pos" : "neg"}`}>{usd0(p.netMinor, true)}</td>
                <td className={`n ${p.checkingEndMinor < 0 ? "neg" : ""}`}>{usd0(p.checkingEndMinor)}</td><td className="n">{usd0(p.debtEndMinor)}</td><td className="n">{usd0(p.netLiquidityEndMinor)}</td>
              </tr>))}</tbody>
          </table>
        </div>
        <div className="period-cards">
          {rows.map((p) => (
            <details key={p.label}>
              <summary><span>{label(p, by)}{p.partial ? <span className="small muted"> (partial)</span> : null}</span><span className={`num ${p.netMinor >= 0 ? "pos" : "neg"}`}>{usd0(p.netMinor, true)}</span></summary>
              <dl>
                <dt>Income</dt><dd>{usd0(p.incomeMinor)}</dd><dt>Recurring</dt><dd>{usd0(p.recurringMinor)}</dd>
                <dt>One-time</dt><dd>{usd0(p.oneTimeMinor)}</dd><dt>Daily living</dt><dd>{usd0(p.livingMinor)}</dd>
                <dt>Total cost / day</dt><dd>{usd(p.costPerDayMinor)}</dd><dt>Checking end</dt><dd>{usd0(p.checkingEndMinor)}</dd>
                <dt>Debt end</dt><dd>{usd0(p.debtEndMinor)}</dd><dt>Net liquidity</dt><dd>{usd0(p.netLiquidityEndMinor)}</dd>
              </dl>
            </details>))}
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>Quarterly totals add up daily ledger entries, not monthly averages. Negative checking is a funding gap, not a bank balance.</p>
      </section>

      <section className="grid split" aria-label="Travel and assumptions">
        <article className="card"><h2>Travel timeline</h2><Timeline items={tl} empty="No travel in this horizon." /></article>
        <div className="grid">
          <article className="card" data-testid="schengen-card"><h2>Schengen 90/180</h2>
            <div className="grid g2">
              <Metric id="sch-today" label="Remaining today" value={`${90 - usedOn(presenceSet(presence), today)} days`} />
              <Metric id="sch-low" label="Lowest in horizon" value={`${lowest.r} days`} note={prettyDate(lowest.d, true)} tone={lowest.r < 10 ? "warn-t" : undefined} />
            </div>
            <p style={{ marginTop: 10 }}>Longest stay if entering today: <strong>{maxStay(presence, today)} days</strong>.</p>
            {sch.flags.length > 0 && <ul className="small warn-t">{sch.flags.slice(0, 4).map((fl, i) => <li key={i}>{fl.kind}: {fl.detail} ({prettyDate(fl.from)})</li>)}</ul>}
            <p className="small muted" style={{ marginTop: 8 }}>{sch.disclaimer}</p>
          </article>
          <article className="card"><h2>Assumptions</h2>
            <ul className="list small">
              <li><span>Daily living estimate</span><span className="num">{usd(def.scenario.dailyLivingMinor ?? 0)}/day</span></li>
              <li><span>Rules and trip costs</span><span className="num">{rules.length}</span></li>
              <li><span>Optional trips</span><span>{def.scenario.disabledGroups?.length ? "excluded" : "included"}</span></li>
              <li><span>Currency</span><span>{ws.currency} (no conversions)</span></li>
              <li><span>Engine</span><span className="mono">v{ENGINE_VERSION}</span></li>
            </ul>
          </article>
        </div>
      </section>
    </div>
  );
}
