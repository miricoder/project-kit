import { useMemo, useState } from "react";
import { decide, describeItem, pricedItems, type Decision, type Rule, type Trip } from "@north/domain";
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyDate } from "../time.ts";
import { reconciliation } from "../derive.ts";

/** Every stay and flight, priced or not, so a payment can be linked to any of them. */
function allItems(trips: readonly Trip[]): Array<{ id: string; tripId: string; text: string }> {
  return trips.flatMap((t) => [
    ...t.stays.map((s) => ({ id: s.id, tripId: t.id, text: `${t.name} · stay in ${s.city}, ${prettyDate(s.checkIn)}–${prettyDate(s.checkOut)}${s.nightlyMinor ? ` · ${usd(s.nightlyMinor)}/night` : ""}` })),
    ...t.legs.map((l) => ({ id: l.id, tripId: t.id, text: `${t.name} · flight ${l.label ?? ""}, ${prettyDate(l.date)}${l.fareMinor ? ` · ${usd(l.fareMinor)}` : ""}` })),
  ]);
}
const when = (r: Rule) => { const s = r.schedule as { date?: string; anchor?: string }; const d = s.date ?? s.anchor; return d ? prettyDate(d, true) : ""; };

/**
 * Trip costs counted once (bug 20261207-NORTH-002). The same reconciliation result as the forecast:
 * possible duplicates with the evidence, the links already made, and a way to link or unlink any
 * payment, at any time, without importing again.
 */
export function ReconcileCard({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const rec = reconciliation(ws);
  const items = useMemo(() => new Map(pricedItems(ws.trips).map((i) => [i.id, i])), [ws.trips]);
  const everything = useMemo(() => allItems(ws.trips), [ws.trips]);
  const label = (id: string) => (items.get(id) ? describeItem(items.get(id)!) : everything.find((x) => x.id === id)?.text ?? "a removed stay or flight");
  const apply = (id: string, d: Decision) => dispatch({ type: "patch", patch: { rules: ws.rules.map((r) => (r.id === id ? decide(r, d) : r)) } });
  const linked = ws.rules.filter((r) => r.covers?.length);
  const [linking, setLinking] = useState(false);
  if (!ws.trips.length) return null;

  return (
    <section className="card" aria-labelledby="rec-h" data-testid="reconcile-card">
      <h2 id="rec-h">Trip costs counted once</h2>
      <p className="small muted">Payments and priced stays or flights of the same trip are compared on purpose, city or route, amount and date — never on the trip alone. Your choices here drive the forecast, Today and trip totals. Schengen days are not affected.</p>

      {rec.suggestions.length === 0 && <p className="small" data-testid="reconcile-clear">No possible double counting found.</p>}
      <ul className="import-rows">
        {rec.suggestions.map((sug) => {
          const p = ws.rules.find((r) => r.id === sug.paymentId)!;
          return (
            <li key={sug.id} className="import-row s-warning" data-testid="reconcile-suggestion">
              <div className="import-row-head"><span className="badge st-warning">{sug.confidence === "high" ? "Likely the same" : "Possibly the same"}</span></div>
              <div className="reconcile-pair">
                <div><span className="small muted">Payment</span><br /><strong>{p.name ?? "Payment"}</strong> · {usd(p.amountMinor)}{when(p) ? ` · ${when(p)}` : ""}</div>
                <div><span className="small muted">Trip {sug.itemIds.length > 1 ? "items" : "item"}</span>{sug.itemIds.map((i) => <div key={i}>{label(i)}</div>)}</div>
              </div>
              <div className="small">Why: {sug.reasons.join("; ")}{sug.against.length ? <><br />Against: {sug.against.join("; ")}</> : null}</div>
              <div className="controls">
                <button type="button" className="btn primary" onClick={() => apply(p.id, { kind: "same", itemIds: sug.itemIds })}>Same expense (count once)</button>
                <button type="button" className="btn" onClick={() => apply(p.id, { kind: "both", itemIds: sug.itemIds })}>Keep both</button>
                <button type="button" className="btn ghost" onClick={() => apply(p.id, { kind: "cost-only" })}>Not a stay or flight</button>
              </div>
            </li>);
        })}
      </ul>

      {linked.length > 0 && <>
        <h3 style={{ fontSize: 15, marginTop: 14 }}>Linked payments</h3>
        <ul className="list" data-testid="reconcile-links">
          {linked.map((r) => (
            <li key={r.id}>
              <span className="grow"><strong>{r.name ?? "Payment"}</strong> · {r.kind === "income" ? "+" : ""}{usd(r.amountMinor)}<br />
                <span className="small muted">{r.relation === "refund" ? "Refund of" : "Pays for"}: {r.covers!.map(label).join("; ")}</span></span>
              <button type="button" className="btn ghost" aria-label={`Unlink ${r.name ?? "payment"}`} onClick={() => apply(r.id, { kind: "unlink" })}>Unlink</button>
            </li>))}
        </ul></>}

      {!linking ? <button type="button" className="btn" style={{ marginTop: 10 }} onClick={() => setLinking(true)}>Link a payment to stays or flights</button>
        : <LinkForm ws={ws} items={everything} onCancel={() => setLinking(false)} onSave={(id, d, tripId) => {
            dispatch({ type: "patch", patch: { rules: ws.rules.map((r) => (r.id === id ? { ...decide(r, d), linkedTripId: r.linkedTripId ?? tripId } : r)) } });
            setLinking(false);
          }} />}
    </section>
  );
}

function LinkForm({ ws, items, onCancel, onSave }: { ws: Workspace; items: Array<{ id: string; tripId: string; text: string }>;
  onCancel: () => void; onSave: (ruleId: string, d: Decision, tripId: string | undefined) => void }) {
  const payments = ws.rules.filter((r) => r.schedule.type === "once");
  const [ruleId, setRuleId] = useState(payments[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const rule = payments.find((r) => r.id === ruleId);
  const [refund, setRefund] = useState(false);
  if (!payments.length) return <p className="small muted">Add a one-time payment first (Commitments), then link it here.</p>;
  return (
    <form className="grid" style={{ gap: 10, marginTop: 10 }} aria-label="Link a payment" onSubmit={(e) => {
      e.preventDefault(); if (!rule || !picked.length) return;
      onSave(rule.id, refund && rule.kind === "income" ? { kind: "refund", itemIds: picked } : { kind: "same", itemIds: picked }, items.find((i) => i.id === picked[0])?.tripId);
    }}>
      <label className="field">Payment<select value={ruleId} onChange={(e) => { setRuleId(e.target.value); setRefund(false); }}>
        {payments.map((r) => <option key={r.id} value={r.id}>{r.name ?? r.category ?? "Payment"} · {r.kind === "income" ? "+" : ""}{usd(r.amountMinor)}{when(r) ? ` · ${when(r)}` : ""}</option>)}
      </select></label>
      {rule?.kind === "income" && <label className="check"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} /> This is a refund of what I pick below</label>}
      <fieldset className="plan-places"><legend className="small muted">{rule?.kind === "income" ? "Refund of" : "Pays for (one or several)"}</legend>
        {items.filter((i) => !rule?.linkedTripId || i.tripId === rule.linkedTripId).map((i) => (
          <label key={i.id} className="check"><input type="checkbox" checked={picked.includes(i.id)} onChange={(e) => setPicked((s) => (e.target.checked ? [...s, i.id] : s.filter((x) => x !== i.id)))} /> {i.text}</label>))}
      </fieldset>
      <p className="small muted">A linked stay or flight is counted once, as this payment. Several payments (deposit and balance, instalments) can pay for the same stay.</p>
      <div className="controls">
        <button className="btn primary" type="submit" disabled={!picked.length || (rule?.kind === "income" && !refund)}>Save link</button>
        <button className="btn" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
