import { useState } from "react";
import { moneyBalances, reconciliation } from "../derive.ts";
import { kindGroups, parseAmount, setBalances, tripSpend, type Account, type AccountKind, type Rule, type Schedule, type Trip, type Zone } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyDate, todayISO } from "../time.ts";
import { Modal } from "./ui.tsx";

const minor = (v: string) => parseAmount(v.replace(/[$,\s]/g, "") || "0", "USD").minor;
const toInput = (m: number) => (m / 100).toFixed(2);

/**
 * Accounts and their balances. Slice 162: one balance per account, the same number Money → Update balances and the
 * card sheets show and set. Saving writes today's balance for each account you changed; nothing is asked twice.
 */
export function AccountsEditor({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const today = todayISO();
  const { balances, asOf } = moneyBalances(ws, today);
  const shown = (a: Account) => toInput(Math.abs(balances[a.id] ?? 0));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(ws.accounts.map((a) => [a.id, asOf[a.id] || balances[a.id] ? shown(a) : ""])));
  const [error, setError] = useState<string | null>(null), [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState(false);
  const label = (a: Account) => (a.kind === "card" ? `Amount owed on ${a.name}` : `Balance of ${a.name}`);
  const changed = ws.accounts.filter((a) => (values[a.id] ?? "").trim() !== "" && values[a.id] !== (asOf[a.id] || balances[a.id] ? shown(a) : ""));

  return (
    <section className="card" aria-labelledby="acct-h">
      <h2 id="acct-h">Accounts &amp; balances</h2>
      <p className="small muted" data-testid="acct-one">What each account holds today; for a card, what you owe. This is the same balance Money's Update balances and your cards use: change it in any of them and all show the new number.</p>
      <ul className="list small" data-testid="acct-totals" style={{ marginTop: 8 }}>
        {kindGroups(ws.accounts, balances).map((g) => <li key={g.kind} data-testid={`acct-total-${g.kind}`}><span className="grow">{g.word}{g.accounts.length > 1 ? ` · ${g.accounts.length} accounts` : ""}</span><b className="num">{usd(g.totalMinor)}{g.kind === "card" ? " owed" : ""}</b></li>)}
      </ul>
      <form className="grid" style={{ gap: 10, marginTop: 10 }} aria-label="Balances" onSubmit={(e) => {
        e.preventDefault();
        try {
          const vals = Object.fromEntries(changed.map((a) => [a.id, Math.abs(minor(values[a.id]!))]));
          const out = setBalances(ws.accounts, ws.transactions, vals, today, new Date().toISOString().slice(0, 16), ws.moneyAsk?.balanceAt);
          dispatch({ type: "patch", patch: { transactions: out.transactions as Workspace["transactions"], moneyAsk: { ...(ws.moneyAsk ?? {}), balanceAt: out.balanceAt } } });
          setValues({ ...values, ...Object.fromEntries(Object.entries(vals).map(([id, m]) => [id, toInput(m)])) });
          setError(null); setSaved(true);
        } catch (err) { setError((err as Error).message); setSaved(false); }
      }}>
        <div className="form-grid">
          {ws.accounts.map((a) => (
            <label key={a.id} className="field">{label(a)}
              <input inputMode="decimal" autoComplete="off" placeholder="0.00" value={values[a.id] ?? ""} data-testid={`acct-bal-${a.id}`} onChange={(e) => { setValues({ ...values, [a.id]: e.target.value }); setSaved(false); }} />
              <span className="small muted" data-testid={`acct-asof-${a.id}`}>{asOf[a.id] ? `Last set ${prettyDate(asOf[a.id]!)}` : "Not set yet"}</span>
            </label>))}
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        {saved && <p role="status" className="pos small">Balances saved. Money shows the same numbers.</p>}
        <div className="controls">
          <button className="btn primary" type="submit" disabled={changed.length === 0}>Save balances</button>
          <button className="btn" type="button" onClick={() => setAdding(true)}>Add account</button>
        </div>
      </form>
      <AddAccount open={adding} onClose={() => setAdding(false)} ws={ws} />
    </section>
  );
}

function AddAccount({ open, onClose, ws }: { open: boolean; onClose: () => void; ws: Workspace }) {
  const { dispatch } = useStore();
  const [name, setName] = useState(""), [kind, setKind] = useState<AccountKind>("checking"), [reserve, setReserve] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open={open} onClose={onClose} title="Add account">
      <form className="grid" style={{ gap: 10 }} aria-label="Add account" onSubmit={(e) => {
        e.preventDefault();
        const n = name.trim().replace(/[<>]/g, "").slice(0, 60);
        if (!n) { setError("Give the account a name"); return; }
        if (ws.accounts.some((a) => a.name.toLowerCase() === n.toLowerCase())) { setError("An account with that name exists"); return; }
        try {
          const acct: Account = { id: `acct-${crypto.randomUUID().slice(0, 8)}`, name: n, kind, currency: "USD", ...(reserve ? { reserveMinor: Math.abs(minor(reserve)) } : {}) };
          dispatch({ type: "patch", patch: { accounts: [...ws.accounts, acct] } });
          setName(""); setReserve(""); setError(null); onClose();
        } catch (err) { setError((err as Error).message); }
      }}>
        <label className="field">Account name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Kind<select value={kind} onChange={(e) => setKind(e.target.value as AccountKind)}><option value="checking">Checking</option><option value="savings">Savings</option><option value="cash">Cash</option><option value="card">Credit card</option></select></label>
        {kind === "checking" && <label className="field">Reserve to keep (optional)<input inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} /></label>}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="btn primary" type="submit">Add account</button>
      </form>
    </Modal>
  );
}

type Freq = "monthly" | "weekly" | "biweekly" | "every-n" | "once" | "yearly";
function freqOf(s: Schedule): { f: Freq; n: string } {
  if (s.type === "monthly") return { f: "monthly", n: "" };
  if (s.type === "once") return { f: "once", n: "" };
  if (s.type === "yearly") return { f: "yearly", n: "" };
  if (s.type === "every-n-days") return s.interval === 7 ? { f: "weekly", n: "" } : s.interval === 14 ? { f: "biweekly", n: "" } : { f: "every-n", n: String(s.interval) };
  return { f: "monthly", n: "" };
}
function firstDateOf(r: Rule): string {
  const s = r.schedule;
  if (s.type === "once") return s.date;
  if (s.type === "every-n-days") return s.anchor;
  if (s.type === "monthly") return r.effectiveFrom ?? `${todayISO().slice(0, 8)}${String(s.day).padStart(2, "0")}`;
  if (s.type === "yearly") return r.effectiveFrom ?? `${todayISO().slice(0, 4)}-${String(s.month).padStart(2, "0")}-${String(s.day).padStart(2, "0")}`;
  return todayISO();
}
const describe = (r: Rule) => r.schedule.type === "yearly" ? `yearly, ${prettyDate(`2000-${String(r.schedule.month).padStart(2, "0")}-${String(r.schedule.day).padStart(2, "0")}`)}` : r.schedule.type === "monthly" ? (r.schedule.day2 ? `twice a month, days ${r.schedule.day} and ${r.schedule.day2}` : `monthly, day ${r.schedule.day}`) : r.schedule.type === "every-n-days" ? (r.schedule.interval === 14 ? "every 2 weeks" : r.schedule.interval === 7 ? "weekly" : `every ${r.schedule.interval} days`) : r.schedule.type === "once" ? `once, ${prettyDate(r.schedule.date, true)}` : "daily";

export function CommitmentsEditor({ ws, focusId }: { ws: Workspace; focusId: string | null }) {
  const { dispatch } = useStore();
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  return (
    <section className="card" aria-labelledby="com-h">
      <div className="controls" style={{ justifyContent: "space-between" }}>
        <h2 id="com-h" style={{ margin: 0 }}>Recurring commitments &amp; income</h2>
        <button className="btn" type="button" onClick={() => setEditing("new")}>Add commitment</button>
      </div>
      <ul className="list" style={{ marginTop: 8 }}>
        {ws.rules.map((r) => (
          <li key={r.id} id={`rec-${r.id}`} className={focusId === r.id ? "highlight" : undefined}>
            <span className="grow"><strong>{r.name ?? r.id}</strong><br />
              <span className="small muted">{describe(r)}{r.effectiveTo ? ` until ${prettyDate(r.effectiveTo, true)}` : ""} · <span className={`badge ${r.certainty === "committed" ? "committed" : "estimate"}`}>{r.certainty}</span>{r.status === "paused" ? " · paused" : ""}</span></span>
            <span className={`num ${r.kind === "income" ? "pos" : ""}`}>{r.kind === "income" ? "+" : ""}{usd(r.amountMinor)}</span>
            <span className="controls" style={{ gap: 6 }}>
              <button type="button" className="btn" aria-label={`Edit ${r.name ?? r.id}`} onClick={() => setEditing(r)}>Edit</button>
              <button type="button" className="btn" aria-pressed={r.status === "paused"} onClick={() => dispatch({ type: "toggle-rule", id: r.id })}>{r.status === "paused" ? "Resume" : "Pause"}<span className="sr-only"> {r.name}</span></button>
              <button type="button" className="btn ghost danger" aria-label={`Delete ${r.name ?? r.id}`} onClick={() => setDeleting(r)}>Delete</button>
            </span>
          </li>))}
        {!ws.rules.length && <li className="muted">No commitments yet. Add rent, bills, subscriptions and your income schedule.</li>}
      </ul>
      {editing && <RuleForm ws={ws} rule={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title="Delete this commitment?">
        <p>“{deleting?.name}” is removed from every forecast. Past transactions are not affected.</p>
        <div className="controls">
          <button className="btn danger" type="button" onClick={() => { if (deleting) dispatch({ type: "patch", patch: { rules: ws.rules.filter((x) => x.id !== deleting.id) } }); setDeleting(null); }}>Delete</button>
          <button className="btn" type="button" onClick={() => setDeleting(null)}>Cancel</button>
        </div>
      </Modal>
    </section>
  );
}

function RuleForm({ ws, rule, onClose }: { ws: Workspace; rule: Rule | null; onClose: () => void }) {
  const { dispatch } = useStore();
  const init = rule ? freqOf(rule.schedule) : { f: "monthly" as Freq, n: "" };
  const [name, setName] = useState(rule?.name ?? "");
  const [kind, setKind] = useState<"expense" | "income">(rule?.kind ?? "expense");
  const [amount, setAmount] = useState(rule ? toInput(rule.amountMinor) : "");
  const [account, setAccount] = useState(rule?.accountId ?? ws.accounts.find((a) => a.kind === "checking")?.id ?? ws.accounts[0]?.id ?? "");
  const [freq, setFreq] = useState<Freq>(init.f), [every, setEvery] = useState(init.n);
  const [first, setFirst] = useState(rule ? firstDateOf(rule) : todayISO());
  const [end, setEnd] = useState(rule?.effectiveTo ?? "");
  const [certainty, setCertainty] = useState<Rule["certainty"]>(rule?.certainty ?? "committed");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title={rule ? `Edit ${rule.name ?? "commitment"}` : "Add commitment"}>
      <form className="form-grid" aria-label="Commitment" onSubmit={(e) => {
        e.preventDefault();
        try {
          const n = name.trim().replace(/[<>]/g, "").slice(0, 80);
          if (!n) throw new Error("Give it a name");
          const amt = Math.abs(minor(amount));
          if (!amt) throw new Error("Enter an amount above zero");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(first)) throw new Error("Choose the first date");
          const interval = freq === "weekly" ? 7 : freq === "biweekly" ? 14 : Number(every);
          if (freq === "every-n" && (!Number.isInteger(interval) || interval < 1 || interval > 366)) throw new Error("Every N days needs a whole number from 1 to 366");
          const schedule: Schedule = freq === "monthly" ? { type: "monthly", day: Number(first.slice(8, 10)) } : freq === "yearly" ? { type: "yearly", month: Number(first.slice(5, 7)), day: Number(first.slice(8, 10)) } : freq === "once" ? { type: "once", date: first } : { type: "every-n-days", anchor: first, interval };
          const next: Rule = { id: rule?.id ?? `rule-${crypto.randomUUID().slice(0, 8)}`, name: n, kind, amountMinor: amt, currency: "USD", accountId: account, schedule, certainty,
            category: rule?.category ?? (kind === "income" ? "income" : "general"), ...(rule?.status ? { status: rule.status } : {}),
            ...(freq !== "once" ? { effectiveFrom: first } : {}), ...(end && freq !== "once" ? { effectiveTo: end } : {}) };
          dispatch({ type: "patch", patch: { rules: rule ? ws.rules.map((x) => (x.id === rule.id ? next : x)) : [...ws.rules, next] } });
          onClose();
        } catch (err) { setError((err as Error).message); }
      }}>
        <label className="field">Name<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Type<select value={kind} onChange={(e) => setKind(e.target.value as "expense" | "income")}><option value="expense">Expense</option><option value="income">Income</option></select></label>
        <label className="field">Amount (USD)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field">Account<select value={account} onChange={(e) => setAccount(e.target.value)}>{ws.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="field">Frequency<select value={freq} onChange={(e) => setFreq(e.target.value as Freq)}>
          <option value="monthly">Monthly</option><option value="biweekly">Every 2 weeks</option><option value="weekly">Weekly</option><option value="every-n">Every N days</option><option value="yearly">Yearly</option><option value="once">Once</option></select></label>
        {freq === "every-n" && <label className="field">Every how many days<input inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} /></label>}
        <label className="field">First date<input type="date" value={first} onChange={(e) => setFirst(e.target.value)} /></label>
        {freq !== "once" && <label className="field">End date (optional)<input type="date" value={end} min={first} onChange={(e) => setEnd(e.target.value)} /></label>}
        <label className="field">Certainty<select value={certainty} onChange={(e) => setCertainty(e.target.value as Rule["certainty"])}><option value="committed">Committed</option><option value="estimate">Estimate</option><option value="optional">Optional</option></select></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="btn primary" type="submit">Save commitment</button>
      </form>
    </Modal>
  );
}

/** "paid by …" next to a stay or flight that a linked payment covers (counted once, as the payment). */
function paidNote(ids: string[] | undefined) {
  return ids?.length ? <span className="small muted"> · paid by a linked payment{ids.length > 1 ? ` (${ids.length})` : ""}</span> : null;
}

export function TripsEditor({ ws, focusId }: { ws: Workspace; focusId: string | null }) {
  const { dispatch } = useStore();
  const [adding, setAdding] = useState<Trip | "new" | null>(null);
  const [deleting, setDeleting] = useState<Trip | null>(null);
  return (
    <section className="card" aria-labelledby="trip-h">
      <div className="controls" style={{ justifyContent: "space-between" }}>
        <h2 id="trip-h" style={{ margin: 0 }}>Trips</h2>
        <button className="btn" type="button" onClick={() => setAdding("new")}>Add trip</button>
      </div>
      <div className="grid g3" style={{ marginTop: 10 }}>
        {ws.trips.map((t) => {
          const rec = reconciliation(ws);
          const total = tripSpend(t, ws.rules, rec).totalMinor;   // counted once, same as the forecast
          return (
            <article key={t.id} id={`rec-${t.id}`} className={`metric${focusId === t.id ? " highlight" : ""}`}>
              <small>{t.status}{t.optional ? " · optional" : ""}</small>
              <strong>{t.name}</strong>
              <span className="num" data-testid="trip-total">{usd(total)} · {t.party} traveler{t.party > 1 ? "s" : ""}</span>
              <ul className="small muted" style={{ margin: "4px 0", paddingLeft: 16 }}>
                {t.legs.map((l) => <li key={l.id}>{prettyDate(l.date)} · {l.label ?? "Flight"} · {usd(l.fareMinor)}{paidNote(rec.paidBy.get(l.id))}</li>)}
                {t.stays.map((s) => <li key={s.id}>{s.city} ({s.zone}) {prettyDate(s.checkIn)}–{prettyDate(s.checkOut)} · {usd(s.nightlyMinor)}/night{paidNote(rec.paidBy.get(s.id))}</li>)}
                {/* Slice 127: costs of their own on the trip (an entry fee), already in its total */}
                {ws.rules.filter((r) => r.linkedTripId === t.id && r.kind === "expense" && r.relation === "cost-only" && r.schedule.type === "once" && r.status !== "paused").map((r) =>
                  <li key={r.id} data-testid="trip-fee">{r.schedule.type === "once" ? prettyDate(r.schedule.date) : ""} · {(r.name ?? "").replace(`${t.name} — `, "")} · {usd(r.amountMinor)}</li>)}
              </ul>
              {t.stays.map((s) => (
                <label key={s.id} className="field">Check-out in {s.city}
                  <input type="date" value={s.checkOut} min={s.checkIn} onChange={(e) => e.target.value && dispatch({ type: "set-stay-checkout", tripId: t.id, stayId: s.id, checkOut: e.target.value })} />
                </label>))}
              <label className="check"><input type="checkbox" checked={t.optional} onChange={() => dispatch({ type: "toggle-trip-optional", id: t.id })} /> Optional (excluded by “Skip optional trips”)</label>
              <div className="controls" style={{ gap: 6 }}>
                <button type="button" className="btn" onClick={() => setAdding(t)}>Add flight or stay<span className="sr-only"> to {t.name}</span></button>
                <button type="button" className="btn ghost danger" aria-label={`Delete trip ${t.name}`} onClick={() => setDeleting(t)}>Delete</button>
              </div>
            </article>);
        })}
        {!ws.trips.length && <p className="muted">No trips yet. Add flights and stays to see their cost and Schengen impact.</p>}
      </div>
      {adding && <TripForm ws={ws} trip={adding === "new" ? null : adding} onClose={() => setAdding(null)} />}
      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title="Delete this trip?">
        <p>“{deleting?.name}” and its flights and stays are removed from forecasts and the Schengen count.</p>
        <div className="controls">
          <button className="btn danger" type="button" onClick={() => { if (deleting) dispatch({ type: "patch", patch: { trips: ws.trips.filter((x) => x.id !== deleting.id) } }); setDeleting(null); }}>Delete</button>
          <button className="btn" type="button" onClick={() => setDeleting(null)}>Cancel</button>
        </div>
      </Modal>
    </section>
  );
}

function TripForm({ ws, trip, onClose }: { ws: Workspace; trip: Trip | null; onClose: () => void }) {
  const { dispatch } = useStore();
  const [f, setF] = useState({ name: "", optional: false, party: "1", flightDate: "", flightLabel: "", flightCost: "", flightZone: "schengen" as Zone,
    city: "", zone: "schengen" as Zone, checkIn: "", checkOut: "", nightly: "" });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open onClose={onClose} title={trip ? `Add to ${trip.name}` : "New trip"}>
      <form className="form-grid" aria-label={trip ? "Add to trip" : "New trip"} onSubmit={(e) => {
        e.preventDefault();
        try {
          const base: Trip = trip ?? { id: `trip-${crypto.randomUUID().slice(0, 8)}`, name: f.name.trim().replace(/[<>]/g, "").slice(0, 80), status: "planned", optional: f.optional,
            party: Math.max(1, Math.min(20, Number(f.party) || 1)), currency: "USD", legs: [], stays: [] };
          if (!base.name) throw new Error("Give the trip a name");
          const next: Trip = { ...base, legs: [...base.legs], stays: [...base.stays] };
          if (f.flightDate || f.flightCost) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(f.flightDate)) throw new Error("Choose the flight date");
            next.legs.push({ id: `leg-${crypto.randomUUID().slice(0, 8)}`, date: f.flightDate, fromZone: "unknown", toZone: f.flightZone, fareMinor: Math.abs(minor(f.flightCost)), pricing: "quote", label: f.flightLabel.trim().slice(0, 60) || "Flight" });
          }
          if (f.city || f.checkIn || f.checkOut) {
            if (!f.city.trim()) throw new Error("Enter the stay city");
            if (!/^\d{4}-\d{2}-\d{2}$/.test(f.checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(f.checkOut)) throw new Error("Choose check-in and check-out dates");
            if (f.checkOut < f.checkIn) throw new Error("Check-out is before check-in");
            next.stays.push({ id: `stay-${crypto.randomUUID().slice(0, 8)}`, city: f.city.trim().replace(/[<>]/g, "").slice(0, 60), zone: f.zone, checkIn: f.checkIn, checkOut: f.checkOut, nightlyMinor: Math.abs(minor(f.nightly)) });
          }
          if (!next.legs.length && !next.stays.length) throw new Error("Add a flight, a stay, or both");
          dispatch({ type: "patch", patch: { trips: trip ? ws.trips.map((x) => (x.id === trip.id ? next : x)) : [...ws.trips, next] } });
          onClose();
        } catch (err) { setError((err as Error).message); }
      }}>
        {!trip && <>
          <label className="field">Trip name<input value={f.name} maxLength={80} onChange={set("name")} /></label>
          <label className="field">Travelers<input inputMode="numeric" value={f.party} onChange={set("party")} /></label>
          <label className="check"><input type="checkbox" checked={f.optional} onChange={(e) => setF({ ...f, optional: e.target.checked })} /> Optional trip</label>
        </>}
        <label className="field">Flight date<input type="date" value={f.flightDate} onChange={set("flightDate")} /></label>
        <label className="field">Flight (from → to)<input value={f.flightLabel} maxLength={60} onChange={set("flightLabel")} placeholder="Home → Synthport" /></label>
        <label className="field">Flight cost (USD)<input inputMode="decimal" value={f.flightCost} onChange={set("flightCost")} /></label>
        <label className="field">Arriving in<select value={f.flightZone} onChange={set("flightZone")}><option value="schengen">Schengen area</option><option value="non-schengen">Outside Schengen</option></select></label>
        <label className="field">Stay city<input value={f.city} maxLength={60} onChange={set("city")} /></label>
        <label className="field">Stay zone<select value={f.zone} onChange={set("zone")}><option value="schengen">Schengen area</option><option value="non-schengen">Outside Schengen</option></select></label>
        <label className="field">Check-in<input type="date" value={f.checkIn} onChange={set("checkIn")} /></label>
        <label className="field">Check-out<input type="date" value={f.checkOut} min={f.checkIn} onChange={set("checkOut")} /></label>
        <label className="field">Price per night (USD)<input inputMode="decimal" value={f.nightly} onChange={set("nightly")} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="btn primary" type="submit">Save trip</button>
      </form>
    </Modal>
  );
}

export function PresenceEditor({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const [from, setFrom] = useState(""), [to, setTo] = useState(""), [error, setError] = useState<string | null>(null);
  return (
    <section className="card" aria-labelledby="sch-h">
      <h2 id="sch-h">Past Schengen stays</h2>
      <p className="small muted">Days you already spent in the Schengen area count toward the rolling 90/180 limit. Entry and exit days both count.</p>
      <form className="form-grid" style={{ marginTop: 8 }} aria-label="Add past Schengen stay" onSubmit={(e) => {
        e.preventDefault();
        if (!from || !to || to < from) { setError("Choose an entry date and an exit date on or after it"); return; }
        dispatch({ type: "patch", patch: { presence: [...ws.presence, { id: `hist-${crypto.randomUUID().slice(0, 8)}`, from, to, zone: "schengen", status: "actual", source: "manual" }] } });
        setFrom(""); setTo(""); setError(null);
      }}>
        <label className="field">Entered<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field">Left<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="btn" type="submit">Add stay</button>
      </form>
      <ul className="list small" style={{ marginTop: 8 }}>
        {ws.presence.map((p) => (
          <li key={p.id ?? `${p.from}${p.to}`}><span className="grow">{prettyDate(p.from, true)} – {prettyDate(p.to, true)} <span className="muted">· {p.zone}{p.source ? ` · ${p.source}` : ""}</span></span>
            <button type="button" className="btn ghost danger" aria-label={`Remove stay from ${p.from}`} onClick={() => dispatch({ type: "patch", patch: { presence: ws.presence.filter((x) => x !== p) } })}>Remove</button></li>))}
        {!ws.presence.length && <li className="muted">None recorded.</li>}
      </ul>
    </section>
  );
}
