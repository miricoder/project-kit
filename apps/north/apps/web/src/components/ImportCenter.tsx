import { useState } from "react";
import {
  applyTemplate, linkCostToTrip, keepAsCostOnly, commitImport, hasTemplateData, pruneTemplateData, exportTransactionsCsv, importLegacyV8, isNorthTemplate, mapCsv, parseCsv, parseNorthTemplate, previewImport, sniffImport,
  type CsvMapping, type ImportPreview, type LegacyPreview, type TemplateResult,
} from "@north/domain";
import { CHATGPT_PROMPT, TEMPLATE_EXAMPLE } from "../template-text.ts";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { prettyDate } from "../time.ts";

type Stage =
  | { kind: "idle" }
  | { kind: "map"; name: string; rows: string[][] }
  | { kind: "csv"; name: string; preview: ImportPreview }
  | { kind: "legacy"; name: string; preview: LegacyPreview }
  | { kind: "template"; name: string; rows: string[][]; replace: boolean; result: TemplateResult };

/** Import center: every file is previewed; nothing changes until the owner approves. */
export function ImportCenter({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [map, setMap] = useState<Partial<CsvMapping>>({ dateFormat: "MM/DD/YYYY", accountId: ws.accounts[0]?.id, negativeIsExpense: true, currency: ws.currency });

  const onFile = async (file: File | undefined) => {
    setError(null); setDone(null);
    if (!file) return;
    const bytes = new Uint8Array(file.size > 11 * 1024 * 1024 ? new ArrayBuffer(0) : await file.arrayBuffer());
    const probe = file.size > 11 * 1024 * 1024 ? { length: file.size } as unknown as Uint8Array : bytes;
    const sniff = sniffImport(probe, file.name);
    if (!sniff.ok) { setError(sniff.reason); setStage({ kind: "idle" }); return; }
    if (/\.json$/i.test(file.name)) {
      const r = importLegacyV8(bytes, { importId: crypto.randomUUID(), existing: { ruleIds: ws.rules.map((x) => x.id), fingerprints: ws.trips.map((t) => t.id) } });
      if (!r.ok) { setError(r.reason); return; }
      setStage({ kind: "legacy", name: file.name, preview: r.preview });
      return;
    }
    try {
      const rows = parseCsv(sniff.text);
      if (rows.length < 2) throw new Error("No data rows found");
      if (isNorthTemplate(rows)) {
        const replace = hasTemplateData(ws);
        setStage({ kind: "template", name: file.name, rows, replace, result: parseNorthTemplate(rows, crypto.randomUUID(), replace ? pruneTemplateData(ws) : ws) });
        return;
      }
      const h = rows[0]!.map((x) => x.toLowerCase());
      const guess = (...k: string[]) => rows[0]![h.findIndex((x) => k.some((y) => x.includes(y)))] ?? rows[0]![0]!;
      setMap((m) => ({ ...m, date: guess("date", "posted"), payee: guess("description", "payee", "merchant", "name"), amount: guess("amount", "value") }));
      setStage({ kind: "map", name: file.name, rows });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not read the file"); }
  };

  const runPreview = () => {
    if (stage.kind !== "map") return;
    try {
      const mapping = { name: "custom", ...map, accounts: ws.accounts } as CsvMapping;
      const cands = mapCsv(stage.rows, mapping, crypto.randomUUID(), stage.name);
      setStage({ kind: "csv", name: stage.name, preview: previewImport(cands, ws.transactions, ws.accounts) });
    } catch (e) { setError(e instanceof Error ? e.message : "Mapping failed"); }
  };

  return (
    <section className="card" aria-labelledby="imp-h">
      <h2 id="imp-h">Import / export</h2>
      <p className="muted small">Bank CSV (any column layout) or a legacy journey-v8 JSON export. You see a preview first; nothing is saved until you approve.</p>
      <label className="field" style={{ marginTop: 10 }}>Choose a file to import
        <input type="file" accept=".csv,.txt,.json,text/csv,application/json" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p role="alert" className="error" style={{ marginTop: 8 }}>{error}</p>}
      {done && <p role="status" className="pos" style={{ marginTop: 8 }}>{done}</p>}

      {stage.kind === "map" && (
        <form className="form-grid" style={{ marginTop: 12 }} aria-label="Map columns" onSubmit={(e) => { e.preventDefault(); runPreview(); }}>
          {(["date", "payee", "amount"] as const).map((k) => (
            <label key={k} className="field">{k[0]!.toUpperCase() + k.slice(1)} column
              <select value={map[k] ?? ""} onChange={(e) => setMap({ ...map, [k]: e.target.value })}>{stage.rows[0]!.map((c) => <option key={c}>{c}</option>)}</select></label>))}
          <label className="field">Account column (optional)
            <select value={map.accountColumn ?? ""} onChange={(e) => setMap({ ...map, accountColumn: e.target.value || undefined })}><option value="">— one account for the whole file —</option>{stage.rows[0]!.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="field">Category column (optional)
            <select value={map.categoryColumn ?? ""} onChange={(e) => setMap({ ...map, categoryColumn: e.target.value || undefined })}><option value="">— none —</option>{stage.rows[0]!.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="field">Date format<select value={map.dateFormat} onChange={(e) => setMap({ ...map, dateFormat: e.target.value as CsvMapping["dateFormat"] })}>
            <option>MM/DD/YYYY</option><option>DD/MM/YYYY</option><option>YYYY-MM-DD</option></select></label>
          <label className="field">{map.accountColumn ? "Fallback account" : "Account"}<select value={map.accountId} onChange={(e) => setMap({ ...map, accountId: e.target.value })}>{ws.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={map.negativeIsExpense} onChange={(e) => setMap({ ...map, negativeIsExpense: e.target.checked })} /> Negative amounts are spending</label>
          <button className="btn primary" type="submit">Preview {stage.rows.length - 1} rows</button>
        </form>)}

      {stage.kind === "csv" && (
        <div className="grid" style={{ marginTop: 12, gap: 10 }}>
          <p><strong>{stage.preview.ready.length}</strong> new · <strong>{stage.preview.pairs.length + stage.preview.matches.length}</strong> transfers paired · <strong>{stage.preview.duplicates.length}</strong> duplicates skipped · <strong>{stage.preview.quarantined.length}</strong> quarantined</p>
          {stage.preview.quarantined.length > 0 && <details><summary>Quarantined rows</summary><ul className="small">{stage.preview.quarantined.slice(0, 50).map((q) => <li key={q.row}>Row {q.row}: {q.reason}</li>)}</ul></details>}
          <div className="tablewrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Payee</th><th scope="col" className="n">Amount</th><th scope="col">Flags</th></tr></thead>
            <tbody>{stage.preview.ready.slice(0, 15).map((c) => <tr key={c.fingerprint}><td>{prettyDate(c.date, true)}</td><td>{c.payee}</td><td className="n">{usd(c.amountMinor)}</td><td className="small warn-t">{c.flags.join(", ")}</td></tr>)}</tbody></table></div>
          <div className="controls">
            <button className="btn primary" type="button" onClick={() => {
              const next = commitImport(ws.transactions, stage.preview);
              dispatch({ type: "set-transactions", transactions: next });
              dispatch({ type: "patch", patch: { lastImport: { file: stage.name.slice(0, 80), at: new Date().toISOString(),
                added: [plural(next.length - ws.transactions.length, "transaction")], warnings: [], reviewed: false } } });
              scrollTo({ top: 0 });
              setDone(`Imported ${next.length - ws.transactions.length} transactions from ${stage.name}.`); setStage({ kind: "idle" });
            }}>Approve import</button>
            <button className="btn" type="button" onClick={() => setStage({ kind: "idle" })}>Discard</button>
          </div>
        </div>)}

      {stage.kind === "template" && (() => { const c = stage.result.counts; return (
        <div className="grid" style={{ marginTop: 12, gap: 10 }} data-testid="template-preview">
          <p>NORTH template: <strong>{c.accounts}</strong> accounts · <strong>{c.transactions}</strong> transactions · <strong>{c.recurring}</strong> recurring · <strong>{c.oneTime}</strong> one-time costs · <strong>{c.trips}</strong> trips ({c.flights} flights, {c.stays} stays) · <strong>{c.presence}</strong> Schengen stays · <strong>{c.duplicates}</strong> already imported · <strong>{stage.result.quarantined.length}</strong> quarantined</p>
          {hasTemplateData(ws) && (
            <label className="check"><input type="checkbox" checked={stage.replace} onChange={(e) => {
              const replace = e.target.checked;
              setStage({ ...stage, replace, result: parseNorthTemplate(stage.rows, crypto.randomUUID(), replace ? pruneTemplateData(ws) : ws) });
            }} /> Replace my previous import (use when this is an updated version of your file; things you added by hand are kept)</label>)}
          {stage.result.warnings.length > 0 && (() => {
            // Trips that have an itinerary (in this file or already in the workspace), for linking a cost row.
            const withItinerary = [...stage.result.trips, ...ws.trips.filter((t) => !stage.result.trips.some((x) => x.id === t.id))].filter((t) => t.legs.length || t.stays.length);
            return (
              <details open><summary>Check before approving ({stage.result.warnings.length})</summary>
                <ul className="small import-warnings" data-testid="import-warnings">{stage.result.warnings.slice(0, 50).map((w) => (
                  <li key={`${w.row}-${w.kind ?? ""}`}><span className="warn-t">Row {w.row}: {w.reason}</span>
                    {w.kind === "travel-cost" && w.ruleId && (
                      <span className="controls" style={{ marginTop: 6 }}>
                        {withItinerary.length > 0 && <select aria-label={`Link row ${w.row} to a trip`} defaultValue="" onChange={(e) => {
                          if (e.target.value) setStage({ ...stage, result: linkCostToTrip(stage.result, w.ruleId!, e.target.value) });
                        }}>
                          <option value="" disabled>Link to a trip…</option>
                          {withItinerary.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.legs.length} flights, {t.stays.length} stays)</option>)}
                        </select>}
                        <button type="button" className="btn" onClick={() => setStage({ ...stage, result: keepAsCostOnly(stage.result, w.ruleId!) })}>Keep as cost only</button>
                      </span>)}
                  </li>))}</ul>
                <p className="small muted">These are not errors: you can approve as is. A cost row is a payment on its date; Schengen days come only from flight, stay and Schengen rows.</p>
              </details>);
          })()}
          {stage.result.quarantined.length > 0 && <details open><summary>Rows not imported</summary><ul className="small">{stage.result.quarantined.slice(0, 50).map((q) => <li key={q.row}>Row {q.row}: {q.reason}</li>)}</ul></details>}
          <div className="controls">
            <button className="btn primary" type="button" onClick={() => {
              const c = stage.result.counts;
              const added = [plural(c.accounts, "account"), plural(c.transactions, "transaction"), plural(c.recurring, "recurring item"), plural(c.oneTime, "one-time cost"),
                plural(c.trips, "trip"), plural(c.presence, "Schengen stay")].filter((x) => !x.startsWith("0 "));
              dispatch({ type: "patch", patch: { ...applyTemplate(stage.replace ? pruneTemplateData(ws) : ws, stage.result),
                lastImport: { file: stage.name.slice(0, 80), at: new Date().toISOString(), added, warnings: stage.result.warnings, reviewed: false } } });
              scrollTo({ top: 0 });
              setDone(`Imported from ${stage.name}. Check Today and Forecast.`); setStage({ kind: "idle" });
            }}>Approve import</button>
            <button className="btn" type="button" onClick={() => setStage({ kind: "idle" })}>Discard</button>
          </div>
        </div>); })()}

      {stage.kind === "legacy" && (
        <div className="grid" style={{ marginTop: 12, gap: 10 }}>
          <p><strong>{stage.preview.rules.length}</strong> commitments · <strong>{stage.preview.trips.length}</strong> trips · <strong>{stage.preview.presence.length}</strong> presence intervals · <strong>{stage.preview.duplicates}</strong> already imported</p>
          <ul className="small muted">{stage.preview.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          <div className="controls">
            <button className="btn primary" type="button" onClick={() => {
              dispatch({ type: "import-legacy", preview: stage.preview });
              setDone(`Imported ${stage.preview.rules.length} commitments and ${stage.preview.trips.length} trips.`); setStage({ kind: "idle" });
            }}>Approve import</button>
            <button className="btn" type="button" onClick={() => setStage({ kind: "idle" })}>Discard</button>
          </div>
        </div>)}

      <div className="controls" style={{ marginTop: 14 }}>
        <button className="btn" type="button" onClick={() => {
          const url = URL.createObjectURL(new Blob([TEMPLATE_EXAMPLE], { type: "text/csv" }));
          const a = document.createElement("a"); a.href = url; a.download = "north-import-template.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>Download NORTH template</button>
        <button className="btn" type="button" onClick={() => { navigator.clipboard?.writeText(CHATGPT_PROMPT).then(() => setDone("ChatGPT prompt copied."), () => setError("Could not copy; the prompt is in docs/import-template.md")); }}>Copy ChatGPT prompt</button>
        <button className="btn" type="button" onClick={() => {
          const url = URL.createObjectURL(new Blob([exportTransactionsCsv(ws.transactions)], { type: "text/csv" }));
          const a = document.createElement("a"); a.href = url; a.download = "north-transactions.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}>Export transactions (CSV)</button>
      </div>
      <p className="small muted" style={{ marginTop: 6 }}>Exports go to this device only. Text cells that start with = + − @ are written as plain text.</p>
    </section>
  );
}
