/**
 * Slice 127 (PBI 40, deck slide 25, owner-approved 2026-12-28): Plan a visit. Enter and leave dates are checked against
 * the 90/180 rule as you type; costs are the entry fee, flights and stays. "Add as window + trip" saves a window for its
 * days and a planned trip with its costs (the forecast counts them); Undo takes both away again.
 */
import { useState } from "react";
import { checkVisit, parseAmount, visitRecords, type Presence } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyDate, nowISO } from "../time.ts";
import { Modal } from "./ui.tsx";

const minor = (v: string) => { try { return Math.abs(parseAmount(v.replace(/[$,\s]/g, "") || "0", "USD").minor); } catch { return NaN; } };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export interface AddedVisit { name: string; tripId: string; windowId: string; ruleIds: string[] }

export function PlanVisit({ ws, presence, onClose, onAdded, initial }: { ws: Workspace; presence: readonly Presence[]; onClose: () => void; onAdded: (a: AddedVisit) => void; initial?: { from: string; to: string } }) {
  const { dispatch } = useStore();
  const [f, setF] = useState({ name: "", where: "", from: initial?.from ?? "", to: initial?.to ?? "", fee: "", flights: "", stays: "" });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setError(null); };
  const dated = ISO.test(f.from) && ISO.test(f.to) && f.to >= f.from;
  const chk = dated ? checkVisit(presence, f.from, f.to) : null;
  const fee = minor(f.fee), flights = minor(f.flights), stays = minor(f.stays);
  const nights = dated ? Math.round((Date.parse(f.to) - Date.parse(f.from)) / 86_400_000) : 0;
  const money = [fee, flights, stays].every(Number.isFinite);
  const total = money ? fee + flights + (nights > 0 ? Math.round(stays / nights) * nights : stays) : 0;
  return (
    <Modal open onClose={onClose} title="Plan a visit" className="sheet-dlg visit-sheet">
      <form className="form-grid visit-form" aria-label="Plan a visit" onSubmit={(e) => {
        e.preventDefault();
        if (!dated) { setError("Choose the day you enter and the day you leave, on or after it"); return; }
        if (!money) { setError("Write amounts as numbers, like 640 or 1,450.00"); return; }
        const account = ws.accounts.find((a) => a.kind === "checking") ?? ws.accounts[0];
        const r = visitRecords({ name: f.name.replace(/[<>]/g, "").slice(0, 80), where: f.where.replace(/[<>]/g, "").slice(0, 80), from: f.from, to: f.to,
          flightsMinor: flights, staysMinor: stays, feeMinor: fee, currency: "USD", accountId: account?.id ?? "", now: nowISO(), id: crypto.randomUUID().slice(0, 8) });
        dispatch({ type: "patch", patch: { trips: [...ws.trips, r.trip], windows: [...(ws.windows ?? []), r.window], rules: [...ws.rules, ...r.rules] } });
        onAdded({ name: r.trip.name, tripId: r.trip.id, windowId: r.window.id, ruleIds: r.rules.map((x) => x.id) });
      }}>
        <label className="field">Name<input value={f.name} maxLength={80} placeholder="Summer trip" onChange={set("name")} /></label>
        <label className="field">Where<input value={f.where} maxLength={80} placeholder="City, country" onChange={set("where")} /></label>
        <label className="field">Enter<input type="date" value={f.from} onChange={set("from")} /></label>
        <label className="field">Leave<input type="date" value={f.to} min={f.from} onChange={set("to")} /></label>
        {chk && (
          <div className={chk.ok ? "visit-check ok" : "visit-check over"} data-testid="visit-check" role="status">
            {chk.ok
              ? <><b>✓ Allowed</b><span>Day {chk.dayOn} of 90 on {prettyDate(f.to)} · {chk.days} {chk.days === 1 ? "day" : "days"}</span></>
              : <><b>Over 90 from {prettyDate(chk.overOn!)}</b><span>{chk.latestExit ? `Entering ${prettyDate(f.from)}, the last day you can stay is ${prettyDate(chk.latestExit, true)}.` : `No days are free on ${prettyDate(f.from)}.`}
                {chk.days > 90 ? " No stay longer than 90 days fits." : chk.fitsFrom ? ` ${chk.days} days fit from ${prettyDate(chk.fitsFrom, true)}.` : ""}</span></>}
          </div>)}
        {chk && (
          <table className="visit-steps" data-testid="visit-steps">
            <tbody>
              <tr><th scope="row">Enter</th><td>{prettyDate(f.from, true)}</td></tr>
              <tr><th scope="row">Leave</th><td>{prettyDate(f.to, true)}</td></tr>
              {chk.latestExit && <tr><th scope="row">Latest you could stay</th><td>{prettyDate(chk.latestExit, true)}</td></tr>}
              {chk.ok && <tr><th scope="row">Full 90 again</th><td>{chk.full90After ? prettyDate(chk.full90After, true) : "—"}</td></tr>}
            </tbody>
          </table>)}
        <fieldset className="visit-costs">
          <legend>Costs (USD)</legend>
          <label className="field">Entry fee<input inputMode="decimal" value={f.fee} placeholder="0" onChange={set("fee")} /></label>
          <label className="field">Flights<input inputMode="decimal" value={f.flights} placeholder="0" onChange={set("flights")} /></label>
          <label className="field">Stays<input inputMode="decimal" value={f.stays} placeholder="0" onChange={set("stays")} /></label>
          {money && total > 0 && <p className="small muted" data-testid="visit-total">Total {usd(total)}{nights > 0 && stays > 0 ? ` · stays ${nights} ${nights === 1 ? "night" : "nights"} × ${usd(Math.round(stays / nights))}` : ""}</p>}
        </fieldset>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="btn primary" type="submit">Add as window + trip</button>
        <p className="small muted">The visit becomes a window for its days and a trip with its costs in Money.</p>
      </form>
    </Modal>
  );
}
