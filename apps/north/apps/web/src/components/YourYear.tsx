/**
 * Slice 132 (PBI 39.2 and 39.3, deck slides 15 and 23; owner-approved 2026-12-28 "Both: past solid, ahead faded"):
 * last year and the months ahead in one view. Each month is one bar of everyday, bills and trips, kept apart, so a trip
 * never reads as a bad month. Tap a month (on a phone it opens as a sheet) for what it held and what changed most.
 * Ahead uses the same forecast NORTH already runs from rules and trips; maybe-money is never counted.
 */
import { useMemo, useState } from "react";
import type { Workspace } from "@north/test-fixtures";
import { yearView, type YearMonth } from "@north/domain";
import { moneyInput } from "../derive.ts";
import { usd0 } from "../fmt.ts";
import { monthName } from "../time.ts";
import { Modal } from "./ui.tsx";

type Show = "past" | "ahead" | "both";
const LETTER = "JFMAMJJASOND";
const SERIES = [
  { key: "everydayMinor", name: "Everyday", cls: "yr-s1" },
  { key: "billsMinor", name: "Bills", cls: "yr-s2" },
  { key: "tripsMinor", name: "Trips", cls: "yr-s3" },
] as const;
const isPhone = () => { try { return matchMedia("(max-width: 720px)").matches; } catch { return false; } };
const total = (m: YearMonth) => m.everydayMinor + m.billsMinor + m.tripsMinor;
/** The past months' label: the calendar year when they sit in one, else the first and last month. */
export const pastLabel = (past: YearMonth[]) => {
  const a = past[0]!.key, b = past[past.length - 1]!.key;
  return a.slice(0, 4) === b.slice(0, 4) ? a.slice(0, 4) : `${monthName(a)} – ${monthName(b)}`;
};

export function YourYear({ ws, today }: { ws: Workspace; today: string }) {
  const v = useMemo(() => yearView(moneyInput(ws, today), ws.trips), [ws, today]);
  const [show, setShow] = useState<Show>("both");
  const [open, setOpen] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string>(() => v.months.find((m) => m.kind === "now")?.key ?? v.months[0]!.key);
  const past = v.months.filter((m) => m.kind !== "ahead");
  const label = pastLabel(past);
  const months = v.months.filter((m) => show === "both" || (show === "past" ? m.kind !== "ahead" : m.kind === "ahead"));
  const max = Math.max(1, ...months.map(total));
  const picked = v.months.find((m) => m.key === open) ?? null;
  const pastTrips = v.trips.filter((t) => !t.ahead);
  const phone = isPhone();
  if (!v.months.some((m) => total(m) > 0 || m.incomeMinor > 0)) return null;

  return (
    <section className="card your-year" data-testid="your-year" aria-labelledby="yr-h">
      <header className="yr-head">
        <h3 id="yr-h">Last year and the months ahead in one view</h3>
        <div className="seg" role="group" aria-label="Show">
          {([["past", label], ["ahead", "Next 6 months"], ["both", "Both"]] as Array<[Show, string]>).map(([k, t]) => (
            <button key={k} type="button" className={`seg-btn${show === k ? " on" : ""}`} aria-pressed={show === k} onClick={() => setShow(k)}>{t}</button>))}
        </div>
      </header>
      <p className="yr-line" data-testid="yr-line">
        <b className="num">{usd0(Math.abs(v.past.netMinor))}</b> {v.past.netMinor >= 0 ? "more in than out" : "more out than in"}
        <span className="muted"> · trips kept apart: {pastTrips.length} trip{pastTrips.length === 1 ? "" : "s"}, {usd0(v.past.tripsMinor)}</span>
      </p>
      <ul className="yr-legend" aria-label="Legend">
        {SERIES.map((s) => <li key={s.key}><i className={`yr-key ${s.cls}`} aria-hidden="true" />{s.name}</li>)}
      </ul>
      {/* One tab stop for the whole chart (a listbox): arrow keys move between months, Enter opens one; a tap opens it. */}
      <div className="yr-chart" role="listbox" aria-label="Months" tabIndex={0} aria-activedescendant={`yr-${cursor}`}
        onKeyDown={(e) => {
          const i = Math.max(0, months.findIndex((m) => m.key === cursor));
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); setCursor(months[Math.min(months.length - 1, Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1)))]!.key); }
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(cursor); }
        }}>
        {months.map((m) => (
          <div key={m.key} id={`yr-${m.key}`} role="option" aria-selected={open === m.key} data-testid="yr-month" data-month={m.key} data-kind={m.kind}
            className={`yr-col ${m.kind}${open === m.key ? " on" : ""}${cursor === m.key ? " cur" : ""}`} onClick={() => { setCursor(m.key); setOpen(open === m.key && !phone ? null : m.key); }}
            title={m.empty ? `${monthName(m.key)}: no records yet` : `${monthName(m.key)}: ${SERIES.map((s) => `${s.name} ${usd0(m[s.key])}`).join(", ")}`}
            aria-label={`${monthName(m.key)}${m.kind === "ahead" ? " (ahead)" : ""}: ${m.empty ? "no records yet" : `${usd0(total(m))} out`}`}>
            <span className={`yr-bar${m.empty ? " none" : ""}`} style={{ height: `${Math.max(2, (total(m) / max) * 100)}%` }}>
              {SERIES.map((s) => m[s.key] > 0 && <i key={s.key} className={s.cls} style={{ flexGrow: m[s.key] }} />)}
            </span>
            <span className="yr-letter">{LETTER[Number(m.key.slice(5, 7)) - 1]}</span>
          </div>))}
      </div>
      <p className="small muted yr-note">Faded = ahead, from bills, income and planned trips</p>
      {picked && !phone && <div className="yr-detail" data-testid="yr-detail"><MonthDetail m={picked} trips={v.trips} /></div>}
      {pastTrips.length > 0 && (
        <div className="yr-trips" data-testid="yr-trips">
          <h4>Trips {label}</h4>
          <ul>{pastTrips.map((t) => (
            <li key={t.name} data-testid="yr-trip"><span>{t.name}{t.days ? ` · ${t.days} days` : ""}</span>
              <span className="num">{usd0(t.totalMinor)}{t.perDayMinor ? <span className="muted"> {usd0(t.perDayMinor)}/d</span> : null}</span></li>))}</ul>
        </div>)}
      <p className="small muted">Ahead uses the same forecast NORTH already runs from rules and trips.</p>
      {phone && <Modal open={!!picked} onClose={() => setOpen(null)} title={picked ? monthName(picked.key) : ""}>
        {picked && <div data-testid="yr-detail"><MonthDetail m={picked} trips={v.trips} /></div>}
      </Modal>}
    </section>
  );
}

function MonthDetail({ m, trips }: { m: YearMonth; trips: ReturnType<typeof yearView>["trips"] }) {
  const tripGroups = m.groups.filter((g) => g.part === "trips");
  return (
    <div className="yr-month">
      {!isPhone() && <h4>{monthName(m.key)}{m.kind === "ahead" ? <span className="muted"> · ahead</span> : m.kind === "now" ? <span className="muted"> · this month</span> : null}</h4>}
      {m.empty ? <p className="small muted">No records yet for this month.</p> : <dl>
        <div><dt>Bills</dt><dd className="num">{usd0(m.billsMinor)}</dd></div>
        <div><dt>Everyday</dt><dd className="num">{usd0(m.everydayMinor)}</dd></div>
        {tripGroups.map((g) => { const t = trips.find((x) => x.name === g.name);
          return <div key={g.name}><dt>{g.name}{t?.days ? ` · ${t.days} days` : ""}</dt><dd className="num">{usd0(g.amountMinor)}</dd></div>; })}
        <div><dt>Income</dt><dd className="num pos">{usd0(m.incomeMinor, true)}</dd></div>
      </dl>}
      {m.biggestChange && <p className="small" data-testid="yr-change">Biggest change: {m.biggestChange.name.toLowerCase()} {usd0(m.biggestChange.deltaMinor, true)}</p>}
    </div>
  );
}
