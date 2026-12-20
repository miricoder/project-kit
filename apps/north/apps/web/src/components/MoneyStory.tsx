import { useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import {
  incomeStreams, moneyNeeds, moneyPeriod, parseAmount, pastNowNext, RATE_UNITS, STREAM_PERS, STREAM_TYPES, streamRule, yearBounds, DEFAULT_SET_ASIDE_PCT,
  type ClassRow, type IncomeStream, type MoneyPeriod, type RateUnit, type StreamPer, type StreamType, type Tier,
} from "@north/domain";
import { useStore } from "../store.tsx";
import { moneyInput, type Story } from "../derive.ts";
import { usd0 } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { Modal } from "./ui.tsx";
import { Tip } from "./Tip.tsx";

/**
 * Slice 80: the Compass money story (design option 1). A headline of what you keep, income
 * against spending, what needs you, income streams with their rates, spending from most to
 * least, past · now · next, and balances. Income and Spending open a sheet with the detail.
 */
const UNIT_LABEL: Record<RateUnit, string> = { hour: "Hour", day: "Day", week: "Week", month: "Month", year: "Year" };
const PER_UNIT: Record<RateUnit, string> = { hour: "an hour", day: "a day", week: "a week", month: "a month", year: "a year" };
const TIER_LABEL: Record<Tier, string> = { most: "Most", medium: "Medium", least: "Least" };
const ratePref = (): RateUnit => { try { const v = localStorage.getItem("north.money.rate"); return (RATE_UNITS as readonly string[]).includes(v ?? "") ? v as RateUnit : "day"; } catch { return "day"; } };

export function MoneyStory({ ws, today, story, onAddCommitment }: { ws: Workspace; today: string; story: Story; onAddCommitment: () => void }) {
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(today.slice(5, 7) === "12" ? thisYear + 1 : thisYear);
  const [unit, setUnitState] = useState<RateUnit>(ratePref);
  const [sheet, setSheet] = useState<null | "income" | "add" | { spend: string | null }>(null);
  const setUnit = (u: RateUnit) => { setUnitState(u); try { localStorage.setItem("north.money.rate", u); } catch { /* private mode */ } };
  const input = useMemo(() => moneyInput(ws, today), [ws, today]);
  const y = useMemo(() => moneyPeriod(input, ...yearBounds(year)), [input, year]);
  const pnn = useMemo(() => pastNowNext(input), [input]);
  const streams = useMemo(() => incomeStreams(input.rules, ws.incomeStreams ?? [], today), [input, ws.incomeStreams, today]);
  const needs = moneyNeeds({ checkingMinor: story.checking, reserveMinor: story.reserve, rules: input.rules, today, fundingGap: story.fundingGap });
  const empty = y.incomeMinor === 0 && y.spendMinor === 0;
  const top = y.classes.slice(0, 3).map((c) => c.cls.toLowerCase());
  const max = Math.max(y.incomeMinor, y.spendMinor, 1);

  return (
    <section className="card mstory" aria-labelledby="ms-h" data-testid="money-story">
      <div className="mstory-top">
        <span className="kicker">The story of {year} <Tip id="money-counts">Counts your recurring items, trips, goals, approved window budgets and plan costs for the whole year, plus imported transactions{ws.livingPerDayMinor ? ` and daily living (${usd0(ws.livingPerDayMinor)}/day) from tomorrow` : ""}. Maybe trips are left out.{y.skipped ? ` ${y.skipped} item${y.skipped === 1 ? "" : "s"} in another currency not counted.` : ""} Tap Income, a spending class or All for the detail.</Tip></span>
        <div className="seg mstory-years" role="group" aria-label="Year">
          {[thisYear, thisYear + 1].map((yr) => <button key={yr} type="button" aria-pressed={yr === year} data-testid="ms-year" onClick={() => setYear(yr)}>{yr}</button>)}
        </div>
      </div>
      {empty ? (
        <p id="ms-h" className="muted" data-testid="ms-headline">No income or costs for {year} yet. Import your file or add income under Money below.</p>
      ) : (<>
        <h2 id="ms-h" className="mstory-head" data-testid="ms-headline">
          {y.keptMinor >= 0 ? <>You keep <span className="pos">{usd0(y.keptMinor)}</span>, about {usd0(y.keptPerDayMinor)} a day.</>
            : <>You spend <span className="neg">{usd0(-y.keptMinor)}</span> more than comes in, about {usd0(-y.keptPerDayMinor)} a day.</>}
        </h2>
        <p className="muted mstory-sub">{usd0(y.incomeMinor)} comes in. {usd0(y.spendMinor)} goes out{top.length ? `: most to ${top.join(", ").replace(/, ([^,]*)$/, " and $1")}` : ""}.</p>
        <div className="mstory-bars" data-testid="ms-bars">
          <div><span>Income</span><i className="bar in" style={{ width: `${(y.incomeMinor / max) * 100}%` }} /><b>{usd0(y.incomeMinor)}</b></div>
          <div><span>Spending</span><i className="bar out" style={{ width: `${(y.spendMinor / max) * 100}%` }} /><b>{usd0(y.spendMinor)}</b></div>
        </div>
      </>)}

      <Missing ws={ws} noHome={!y.classes.some((c) => c.cls === "Rent & home")} onAddCommitment={onAddCommitment} />
      {needs.length > 0 && (
        <div className="mstory-needs" data-testid="ms-needs" role="note">
          <b>Needs you</b>
          <ul>{needs.map((n, i) => <li key={i}>{n.kind === "reserve" ? <>{n.text} by <b>{usd0(n.amountMinor)}</b>.</>
            : n.kind === "gap" ? <>{n.text} by <b>{usd0(n.amountMinor)}</b> on {prettyDate(n.date!)}.</>
            : <>{n.text}: <b>{usd0(n.amountMinor)}</b> due {prettyDate(n.date!)}.</>}</li>)}</ul>
        </div>
      )}

      <div className="mstory-grid">
        <article className="mstory-box" data-testid="ms-income" aria-labelledby="ms-inc-h">
          <div className="mstory-box-h"><h3 id="ms-inc-h">Income</h3><button type="button" className="btn ghost small-btn" data-testid="ms-income-open" onClick={() => setSheet("income")}>Streams ›</button></div>
          <RateSwitch unit={unit} setUnit={setUnit} />
          <p className="mstory-big" data-testid="ms-income-total"><b>{usd0(streams.total[unit])}</b> <span className="muted">{PER_UNIT[unit]}{streams.rows.length > 1 ? ", all streams" : ""}</span></p>
          <ul className="mstory-list">{streams.rows.map((r) => <li key={r.ruleId} data-testid="ms-stream"><span>{r.name} {r.type ? <em className="type-tag">{r.type}</em> : <em className="type-tag unset">Type?</em>}</span><b>{usd0(r.rates[unit])}</b></li>)}</ul>
          {streams.rows.length === 0 && <p className="small muted">No repeating income yet.</p>}
          <button type="button" className="btn small-btn" data-testid="ms-add-stream" onClick={() => setSheet("add")}>+ Add a stream</button>
        </article>

        <article className="mstory-box" data-testid="ms-spend" aria-labelledby="ms-sp-h">
          <div className="mstory-box-h"><h3><span id="ms-sp-h">Spending, most to least</span> <Tip id="money-tiers">Most: a sixth or more of your spending. Medium: 3% or more. Least: the rest. Tap a class to see what makes it up.</Tip></h3><button type="button" className="btn ghost small-btn" data-testid="ms-spend-open" onClick={() => setSheet({ spend: null })}>All ›</button></div>
          {y.classes.length === 0 ? <p className="small muted">No costs in {year} yet.</p> : (["most", "medium", "least"] as const).map((t) => {
            const rows = y.classes.filter((c) => c.tier === t);
            return rows.length > 0 && <div key={t} className="tier"><span className={`tier-h ${t}`}>{TIER_LABEL[t]}</span>
              {rows.map((c) => <button key={c.cls} type="button" className="mstory-row" data-testid="ms-class" onClick={() => setSheet({ spend: c.cls })}><span>{c.cls}</span><b>{usd0(c.amountMinor)}</b></button>)}</div>;
          })}
          {y.maybeMinor > 0 && <p className="small muted" data-testid="ms-maybe">Maybe, not counted: +{usd0(y.maybeMinor)}</p>}
        </article>
      </div>

      <div className="mstory-pnn" data-testid="ms-pnn">
        <div><span className="small muted">Past · {pnn.year} so far</span><b>{usd0(pnn.past.spendMinor)}</b><span className="small muted">spent</span></div>
        <div><span className="small muted">Now · rest of {new Date(`${today}T00:00:00`).toLocaleString("en-US", { month: "short" })}</span><b>{usd0(pnn.now?.spendMinor ?? 0)}</b><span className="small muted">due</span></div>
        <div><span className="small muted">Next · {pnn.year + 1}</span><b>{usd0(pnn.next.spendMinor)}</b><span className="small muted">planned</span></div>
      </div>
      {pnn.trips.length > 0 && <p className="small mstory-next" data-testid="ms-next-trip">{pnn.trips.map((t, i) => <span key={t.name}>{i ? "Then: " : "Next: "}<b>{t.name}</b> · {prettyDate(t.first)} · {usd0(t.amountMinor)}{t.optional ? " (maybe)" : ""}</span>)}</p>}

      <div className="mstory-bal" data-testid="ms-balances">
        <div><span className="small muted">Cash &amp; checking</span><b>{usd0(story.checking + story.cash)}</b></div>
        <div><span className="small muted">Cards owed</span><b className={story.debt > 0 ? "warn-t" : ""}>{usd0(story.debt)}</b></div>
        <div><span className="small muted">Net liquid</span><b>{usd0(story.netLiquidity)}</b></div>
      </div>

      {sheet === "income" || sheet === "add" ? <IncomeSheet ws={ws} today={today} adding={sheet === "add"} unit={unit} setUnit={setUnit} onClose={() => setSheet(null)} />
        : sheet && <SpendSheet input={{ year, pnn, y }} open={sheet.spend} onClose={() => setSheet(null)} />}
    </section>
  );
}

/** What the story cannot know yet: daily living and rent are often not in an imported file, and "You keep" is too high without them. */
function Missing({ ws, noHome, onAddCommitment }: { ws: Workspace; noHome: boolean; onAddCommitment: () => void }) {
  const { dispatch } = useStore();
  const [living, setLiving] = useState("");
  const [err, setErr] = useState("");
  if (ws.livingPerDayMinor > 0 && !noHome) return null;
  return (
    <div className="mstory-missing" data-testid="ms-missing" role="note">
      <b>Not counted yet</b>
      {ws.livingPerDayMinor === 0 && <form className="mstory-living" onSubmit={(e) => {
        e.preventDefault();
        try { const m = parseAmount(living.replace(/[$,\s]/g, ""), ws.currency).minor; if (m <= 0) throw new Error(); dispatch({ type: "set-living", minor: m }); setErr(""); }
        catch { setErr("Enter an amount per day, e.g. 100"); }
      }}>
        <label className="small">Daily living (food, everyday spending) per day<input data-testid="ms-living" inputMode="decimal" placeholder="e.g. 100" value={living} onChange={(e) => setLiving(e.target.value)} /></label>
        <button type="submit" className="btn small-btn" data-testid="ms-living-save">Save</button>
        {err && <span role="alert" className="small error">{err}</span>}
      </form>}
      {noHome && <p className="small" style={{ margin: 0 }}>No rent or home costs. <button type="button" className="btn ghost small-btn" data-testid="ms-add-rent" onClick={onAddCommitment}>Add rent</button></p>}
    </div>
  );
}

function RateSwitch({ unit, setUnit }: { unit: RateUnit; setUnit: (u: RateUnit) => void }) {
  return <div className="seg rate-seg" role="group" aria-label="Rate">{RATE_UNITS.map((u) => <button key={u} type="button" aria-pressed={u === unit} data-testid="ms-rate" onClick={() => setUnit(u)}>{UNIT_LABEL[u]}</button>)}</div>;
}

function IncomeSheet({ ws, today, adding, unit, setUnit, onClose }: { ws: Workspace; today: string; adding: boolean; unit: RateUnit; setUnit: (u: RateUnit) => void; onClose: () => void }) {
  const { dispatch } = useStore();
  const metas = ws.incomeStreams ?? [];
  const { rows, total } = incomeStreams(moneyInput(ws, today).rules, metas, today);
  const [form, setForm] = useState(adding);
  const [msg, setMsg] = useState("");
  const setType = (ruleId: string, type: StreamType) => {
    const cur = metas.find((s) => s.ruleId === ruleId);
    const next: IncomeStream[] = cur ? metas.map((s) => (s.ruleId === ruleId ? { ...s, type } : s)) : [...metas, { id: `st-${crypto.randomUUID().slice(0, 8)}`, ruleId, type }];
    dispatch({ type: "patch", patch: { incomeStreams: next } });
    setMsg(`Saved as ${type}.`);
  };
  const remove = (ruleId: string) => {
    dispatch({ type: "patch", patch: { incomeStreams: metas.filter((s) => s.ruleId !== ruleId), rules: ws.rules.filter((r) => r.id !== ruleId) } });
    setMsg("Stream removed.");
  };
  return (
    <Modal open onClose={onClose} title="Income streams" className="sheet-wide">
      <div data-testid="income-sheet">
        <RateSwitch unit={unit} setUnit={setUnit} />
        <ul className="stream-list">{rows.map((r) => (
          <li key={r.ruleId} data-testid="stream-row">
            <div className="stream-h"><b>{r.name}</b>
              <label className="small">Type <select data-testid="stream-type" value={r.type ?? ""} onChange={(e) => setType(r.ruleId, e.target.value as StreamType)}>
                {!r.type && <option value="">Not set</option>}{STREAM_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            </div>
            <div className="rate-grid">{RATE_UNITS.map((u) => <span key={u} className={u === unit ? "on" : ""}><em>{UNIT_LABEL[u]}</em><b>{usd0(r.rates[u])}</b></span>)}</div>
            {r.beforeTax && <p className="small muted">Entered before tax: {usd0(r.beforeTax.amountMinor)} per {r.beforeTax.per}, {r.beforeTax.setAsidePct}% set aside for tax. Rates are what you keep.</p>}
            {r.added && <button type="button" className="btn ghost small-btn" data-testid="stream-remove" onClick={() => remove(r.ruleId)}>Remove</button>}
          </li>))}
        </ul>
        {rows.length > 1 && <div className="stream-total" data-testid="stream-total"><b>All streams</b><div className="rate-grid">{RATE_UNITS.map((u) => <span key={u} className={u === unit ? "on" : ""}><em>{UNIT_LABEL[u]}</em><b>{usd0(total[u])}</b></span>)}</div></div>}
        {rows.length === 0 && <p className="muted">No repeating income yet.</p>}
        <p className="small muted">Rates use a normal year: 26 two-weekly or 12 monthly pays, 52 weeks, 365 days, 40 hours a week unless you set the hours.</p>
        {msg && <p className="small" role="status" data-testid="stream-msg">{msg}</p>}
        {form ? <AddStream ws={ws} today={today} onDone={(m) => { setForm(false); setMsg(m); }} /> : <button type="button" className="btn" data-testid="ms-add-stream-sheet" onClick={() => setForm(true)}>+ Add a stream</button>}
      </div>
    </Modal>
  );
}

function AddStream({ ws, today, onDone }: { ws: Workspace; today: string; onDone: (msg: string) => void }) {
  const { dispatch } = useStore();
  const [name, setName] = useState("");
  const [type, setType] = useState<StreamType>("Side hustle");
  const [amount, setAmount] = useState("");
  const [per, setPer] = useState<StreamPer>("month");
  const [hours, setHours] = useState("40");
  const [projects, setProjects] = useState("1");
  const [tax, setTax] = useState<"after" | "before">("after");
  const [pct, setPct] = useState(String(DEFAULT_SET_ASIDE_PCT));
  const [start, setStart] = useState(today);
  const [err, setErr] = useState("");
  const save = () => {
    try {
      if (!name.trim()) throw new Error("Give the stream a name");
      const amountMinor = parseAmount(amount.replace(/[$,\s]/g, ""), ws.currency).minor;
      const entry = { amountMinor, per, tax, ...(per === "hour" ? { hoursPerWeek: Math.max(1, Number(hours) || 40) } : {}), ...(per === "project" ? { projectsPerYear: Math.max(1, Number(projects) || 1) } : {}), ...(tax === "before" ? { setAsidePct: Math.min(90, Math.max(0, Number(pct) || 0)) } : {}) };
      const id = `st-${crypto.randomUUID().slice(0, 8)}`;
      const rule = streamRule({ id, name, entry, start, accountId: ws.accounts.find((a) => a.kind === "checking")?.id ?? "chk", currency: ws.currency });
      dispatch({ type: "patch", patch: { rules: [...ws.rules, rule], incomeStreams: [...(ws.incomeStreams ?? []), { id, ruleId: rule.id, type, entered: entry }] } });
      onDone(`${name.trim()} added. Forecast and Compass now count it.`);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not add it"); }
  };
  return (
    <form className="stream-form" data-testid="stream-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h3>Add a stream</h3>
      <label>Name<input data-testid="stream-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Weekend coaching" /></label>
      <label>Type<select data-testid="stream-new-type" value={type} onChange={(e) => setType(e.target.value as StreamType)}>{STREAM_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
      <div className="stream-pair">
        <label>Amount<input data-testid="stream-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></label>
        <label>Per<select data-testid="stream-per" value={per} onChange={(e) => setPer(e.target.value as StreamPer)}>{STREAM_PERS.map((p) => <option key={p}>{p}</option>)}</select></label>
      </div>
      {per === "hour" && <label>Hours a week<input data-testid="stream-hours" inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} /></label>}
      {per === "project" && <label>Projects a year<input data-testid="stream-projects" inputMode="numeric" value={projects} onChange={(e) => setProjects(e.target.value)} /></label>}
      <div className="seg" role="group" aria-label="Tax">
        <button type="button" aria-pressed={tax === "after"} data-testid="stream-after" onClick={() => setTax("after")}>After tax</button>
        <button type="button" aria-pressed={tax === "before"} data-testid="stream-before" onClick={() => setTax("before")}>Before tax</button>
      </div>
      {tax === "before" && <label>Set aside for tax (%)<input data-testid="stream-pct" inputMode="numeric" value={pct} onChange={(e) => setPct(e.target.value)} /></label>}
      <label>Starts<input type="date" data-testid="stream-start" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      {err && <p role="alert" className="error">{err}</p>}
      <button type="submit" className="btn primary" data-testid="stream-save">Add stream</button>
      <p className="small muted">Paid by the hour counts weekly; by the year or project counts monthly. Before tax, NORTH counts what is left after the share you set aside.</p>
    </form>
  );
}

type Tab = "past" | "now" | "next" | "year";
function SpendSheet({ input, open, onClose }: { input: { year: number; pnn: ReturnType<typeof pastNowNext>; y: MoneyPeriod }; open: string | null; onClose: () => void }) {
  const { year, pnn, y } = input;
  const [tab, setTab] = useState<Tab>("year");
  const period: MoneyPeriod | null = tab === "year" ? y : tab === "past" ? pnn.past : tab === "now" ? pnn.now : pnn.next;
  const tabs: Array<[Tab, string]> = [["year", `${year}`], ["past", `Past · ${pnn.year} so far`], ["now", "Now · this month"], ["next", `Next · ${pnn.year + 1}`]];
  return (
    <Modal open onClose={onClose} title="Spending" className="sheet-wide">
      <div data-testid="spend-sheet">
        <div className="seg spend-tabs" role="tablist" aria-label="Period">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} aria-pressed={tab === k} data-testid="spend-tab" onClick={() => setTab(k)}>{l}</button>)}</div>
        {!period || period.classes.length === 0 ? <p className="muted">Nothing in this period.</p> : (<>
          <p className="small muted" data-testid="spend-summary">{usd0(period.spendMinor)} over {period.days} days · {usd0(Math.round(period.spendMinor / period.days))} a day{period.incomeMinor ? ` · ${Math.round((period.spendMinor / period.incomeMinor) * 100)}% of income` : ""}</p>
          <ul className="spend-classes">{period.classes.map((c) => <ClassItem key={c.cls} c={c} open={open === c.cls} income={period.incomeMinor} />)}</ul>
          {period.maybe.length > 0 && <details className="spend-maybe" data-testid="spend-maybe"><summary>Maybe, not counted · {usd0(period.maybeMinor)}</summary>
            <ul>{period.maybe.map((g) => <li key={g.name}><span>{g.name} · {prettyDate(g.first)}</span><b>{usd0(g.amountMinor)}</b></li>)}</ul></details>}
        </>)}
      </div>
    </Modal>
  );
}

function ClassItem({ c, open, income }: { c: ClassRow; open: boolean; income: number }) {
  return (
    <li data-testid="spend-class">
      <details open={open}>
        <summary><span className={`tier-dot ${c.tier}`} aria-hidden="true" /><span className="spend-name">{c.cls}<em className="small muted"> · {TIER_LABEL[c.tier].toLowerCase()} · {Math.round(c.share * 100)}%{income ? ` · ${Math.round((c.amountMinor / income) * 100)}% of income` : ""}</em></span><b>{usd0(c.amountMinor)}</b></summary>
        <ul className="spend-groups">{c.groups.slice(0, 30).map((g) => <li key={g.name} data-testid="spend-group"><span>{g.name}</span><b>{usd0(g.amountMinor)}</b></li>)}</ul>
      </details>
    </li>
  );
}
