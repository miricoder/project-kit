import { scrollPageTop } from "../shell.ts";
import { useMemo, useState } from "react";
import {
  applyTemplate, commitImport, hasTemplateData, pruneTemplateData, exportTransactionsCsv, importLegacyV8, isNorthTemplate, parseCsv, sniffImport,
  revalidateTemplate, revalidateCsv, rowStatuses, duplicateRows, flagWarnings, toCsv, workingRows,
  type CsvMapping, type ImportPreview, type LegacyPreview, type TemplateResult, type RowStatus, type Decision,
  COUNTRY_ZONES, NORTH_TEMPLATE_COLUMNS, foundCounts, needALook, setStayZone, yearView,
} from "@north/domain";
import { Tip } from "./Tip.tsx";
import { pastLabel } from "./YourYear.tsx";
import { moneyInput } from "../derive.ts";
import { usd0 } from "../fmt.ts";
import { CHATGPT_PROMPT, TEMPLATE_EXAMPLE } from "../template-text.ts";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
import type { Workspace } from "@north/test-fixtures";
import { useStore } from "../store.tsx";
import { usd } from "../fmt.ts";
import { ImportReview } from "./ImportReview.tsx";
import { localStamp, presenceImpact } from "@north/domain";
import { allPresence } from "../derive.ts";

/** The owner's corrections to an import, kept until it is approved or discarded. Row numbers as shown (header = 1). */
interface Edits { original: string[][]; rows: string[][]; excluded: number[]; confirmed: string[]; edited: number[]; importId: string;
  /** Reconciliation decisions made in the preview, by payment id; stored on the imported payments. */
  decisions: Record<string, Decision> }
const newEdits = (rows: string[][]): Edits => ({ original: rows, rows: rows.map((r) => [...r]), excluded: [], confirmed: [], edited: [], importId: crypto.randomUUID(), decisions: {} });
const TEMPLATE_CHOICES: Record<string, string[]> = {
  type: ["account", "transaction", "recurring", "flight", "stay", "schengen"], frequency: ["once", "monthly", "weekly", "biweekly", "every 30 days"],
  zone: ["schengen", "non-schengen"], optional: ["yes", "no"], account_kind: ["checking", "cash", "card", "savings"],
};

type Stage =
  | { kind: "idle" }
  | { kind: "map"; name: string; rows: string[][] }
  | ({ kind: "csv"; name: string; mapping: CsvMapping } & Edits)
  | { kind: "legacy"; name: string; preview: LegacyPreview }
  | ({ kind: "template"; name: string; replace: boolean } & Edits);

type Checked = { kind: "template"; result: TemplateResult; statuses: Map<number, RowStatus> } | { kind: "csv"; preview: ImportPreview; statuses: Map<number, RowStatus> };
/** Run the import's own validation on the (edited) rows. Same code as a fresh file, so any row or column works. */
function runChecks(stage: Stage, ws: Workspace, rows?: string[][]): Checked | null {
  if (stage.kind !== "template" && stage.kind !== "csv") return null;
  const r = rows ?? stage.rows;
  const excluded = new Set(stage.excluded), confirmed = new Set(stage.confirmed);
  if (stage.kind === "template") {
    const result = revalidateTemplate(r, excluded, stage.importId, stage.replace ? pruneTemplateData(ws) : ws, stage.decisions);
    return { kind: "template", result, statuses: rowStatuses({ rowCount: r.length, excluded, quarantined: result.quarantined, warnings: result.warnings, duplicateRows: duplicateRows(result.transactions), confirmed }) };
  }
  const preview = revalidateCsv(r, excluded, stage.mapping, stage.importId, stage.name, ws.transactions, ws.accounts);
  return { kind: "csv", preview, statuses: rowStatuses({ rowCount: r.length, excluded, quarantined: preview.quarantined, warnings: flagWarnings(preview), duplicateRows: duplicateRows(preview), confirmed }) };
}

/** Import center: every file is previewed; nothing changes until the owner approves. */
// Slice 129: one tap puts everything back as it was before the last template import, until anything else changes.
// Kept for this session only (in memory), so it is still there after switching tabs.
type Kept = Pick<Workspace, "accounts" | "transactions" | "rules" | "trips" | "presence" | "lastImport">;
interface LastImport { before: Kept; after: Kept; msg: string }
let lastImport: LastImport | null = null;

export function ImportCenter({ ws }: { ws: Workspace }) {
  const { dispatch } = useStore();
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [undoImp, setUndoImpState] = useState<LastImport | null>(lastImport);
  const setUndoImp = (u: LastImport | null) => { lastImport = u; setUndoImpState(u); };
  const keep = (w: Kept): Kept => ({ accounts: w.accounts, transactions: w.transactions, rules: w.rules, trips: w.trips, presence: w.presence, lastImport: w.lastImport });
  const canUndo = undoImp && (["accounts", "transactions", "rules", "trips", "presence"] as const).every((k) => ws[k] === undoImp.after[k]);
  const [done, setDone] = useState<string | null>(canUndo ? undoImp.msg : null);
  // Slice 136: after a NORTH template import, step 4 shows the year it made (deck slide 22).
  const [yearReady, setYearReady] = useState<boolean>(!!canUndo);
  const [picking, setPicking] = useState<number | null>(null);
  const [drag, setDrag] = useState(false);
  const [map, setMap] = useState<Partial<CsvMapping>>({ dateFormat: "MM/DD/YYYY", accountId: ws.accounts[0]?.id, negativeIsExpense: true, currency: ws.currency });

  const onFile = async (file: File | undefined) => {
    setError(null); setDone(null); setYearReady(false); setPicking(null);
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
        setStage({ kind: "template", name: file.name, replace, ...newEdits(rows) });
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
      const next: Stage = { kind: "csv", name: stage.name, mapping, ...newEdits(stage.rows) };
      runChecks(next, ws);   // a mapping that names a missing column fails here, before the review opens
      setStage(next);
    } catch (e) { setError(e instanceof Error ? e.message : "Mapping failed"); }
  };

  const checked = useMemo(() => runChecks(stage, ws), [stage, ws]);
  // Generic row editing: works on the file's own rows, whatever the columns.
  const review = (stage.kind === "template" || stage.kind === "csv") && checked ? (() => {
    const st = stage;
    const header = st.rows[0] ?? [];
    const upd = (patch: Partial<Edits>) => setStage({ ...st, ...patch } as Stage);
    const choices: Record<string, string[]> = {};
    header.forEach((h, i) => {
      const key = h.trim().toLowerCase();
      const seen = [...new Set(st.rows.slice(1).map((r) => (r[i] ?? "").trim()).filter((v) => v && v.length <= 40))].slice(0, 25);
      choices[key] = [...new Set([...(st.kind === "template" ? TEMPLATE_CHOICES[key] ?? [] : []), ...seen,
        ...(key === "account" ? ws.accounts.map((a) => a.name) : []), ...(key === "trip" ? ws.trips.map((t) => t.name) : [])])];
    });
    return (
      <ImportReview header={header} rows={st.rows} statuses={checked.statuses} edited={new Set(st.edited)} choices={choices}
        check={(row, cells) => runChecks(stage, ws, st.rows.map((r, i) => (i === row - 1 ? cells : r)))?.statuses.get(row)}
        onSave={(row, cells) => {
          const rows = st.rows.map((r, i) => (i === row - 1 ? [...cells] : r));
          const same = JSON.stringify(cells) === JSON.stringify(st.original[row - 1] ?? null);
          upd({ rows, edited: same ? st.edited.filter((x) => x !== row) : [...new Set([...st.edited, row])] });
        }}
        onToggle={(row) => upd({ excluded: st.excluded.includes(row) ? st.excluded.filter((x) => x !== row) : [...st.excluded, row] })}
        onAdd={() => { const rows = [...st.rows, header.map(() => "")]; upd({ rows, edited: [...st.edited, rows.length] }); return rows.length; }}
        onConfirm={(row, reason) => upd({ confirmed: [...st.confirmed, `${row}|${reason}`] })}
        onAction={(row, reason, action) => {
          const w = checked.kind === "template" ? checked.result.warnings.find((x) => x.row === row && x.reason === reason) : undefined;
          if (!w?.ruleId) return;
          const d: Decision = action === "same" ? { kind: "same", itemIds: w.itemIds ?? [] } : action === "both" ? { kind: "both", itemIds: w.itemIds ?? [] } : { kind: "cost-only" };
          upd({ decisions: { ...st.decisions, [w.ruleId]: d } });
        }}
        onUndoAll={() => upd({ rows: st.original.map((r) => [...r]), excluded: [], confirmed: [], edited: [], decisions: {} })}
        onDownload={() => {
          const csv = toCsv(workingRows(st.rows, new Set(st.excluded)).rows);
          const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
          const a = document.createElement("a"); a.href = url; a.download = `${st.name.replace(/\.[a-z]+$/i, "")}-corrected.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }} />
    );
  })() : null;

  const today = localStamp(new Date()).slice(0, 10);
  const year = useMemo(() => {
    if (!yearReady) return null;
    const v = yearView(moneyInput(ws, today), ws.trips);
    const past = v.months.filter((m) => m.kind !== "ahead");
    if (!past.some((m) => m.everydayMinor + m.billsMinor + m.tripsMinor + m.incomeMinor > 0)) return null;
    return { label: pastLabel(past), net: v.past.netMinor, trips: v.trips.filter((t) => !t.ahead).length };
  }, [yearReady, ws, today]);
  const tpl = stage.kind === "template" && checked?.kind === "template" ? { st: stage, result: checked.result } : null;
  const looks = tpl ? needALook(tpl.st.rows, new Set(tpl.st.excluded), new Set(tpl.st.confirmed)) : [];
  const at = tpl ? 2 : year && stage.kind === "idle" ? 4 : 1;
  const stepState = (n: number) => (n === at || (at === 2 && n === 3) ? "now" : n < at ? "done" : "later");
  const phone = (() => { try { return matchMedia("(max-width: 720px)").matches; } catch { return false; } })();
  const updTpl = (patch: Partial<Edits>) => { if (tpl) setStage({ ...tpl.st, ...patch }); };

  return (
    <section className="card" aria-labelledby="imp-h">
      <h2 id="imp-h">Import / export</h2>
      <p className="muted small">Bank CSV (any column layout) or a legacy journey-v8 JSON export. You see a preview first; nothing is saved until you approve.</p>
      {/* Slice 136 (PBI 39.1, deck slide 22): four steps from a file to your year; side by side on a computer. */}
      <ol className="upsteps" data-testid="upload-steps" aria-label="Upload your history">
        <li className="upstep" data-testid="upload-step-1" data-state={stepState(1)}>
          <span className="upstep-k">Step 1</span>
          <h3>Pick a file</h3>
          <label className={`drop${drag ? " over" : ""}`} data-testid="upload-drop"
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void onFile(e.dataTransfer.files?.[0]); }}>
            <span className="drop-t">Tap to choose a CSV</span>
            <span className="drop-s">or drop it here</span>
            <input type="file" aria-label="Choose a file to import" accept=".csv,.txt,.json,text/csv,application/json" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <p className="small muted">Stays encrypted on this {phone ? "phone" : "computer"}. Template <Tip id="upload-template">The NORTH template&apos;s columns: {NORTH_TEMPLATE_COLUMNS.join(", ")}. One row per account, transaction, recurring bill or income, flight, stay or Schengen stay. &quot;Download NORTH template&quot; below has an example of each.</Tip> shows the columns.</p>
        </li>
        <li className="upstep" data-testid="upload-step-2" data-state={stepState(2)}>
          <span className="upstep-k">Step 2</span>
          <h3>What we found</h3>
          {tpl && <>
            <ul className="found" data-testid="upload-found">
              {foundCounts(tpl.result.counts).map((c) => <li key={c.id} data-id={c.id}><span>{c.label}</span><b className="num">{c.n}</b></li>)}
            </ul>
            {tpl.st.replace && <p className="small muted">A new file of the same kind replaces the last import; what you typed by hand stays.</p>}
          </>}
        </li>
        <li className="upstep" data-testid="upload-step-3" data-state={stepState(3)}>
          <span className="upstep-k">Step 3</span>
          <h3 data-testid="upload-look-h">{tpl ? (looks.length ? `${looks.length} need${looks.length === 1 ? "s" : ""} a look` : "Nothing needs a look.") : "Need a look"}</h3>
          {tpl && looks.length > 0 && <ul className="looks" data-testid="upload-looks">
            {looks.map((l) => l.kind === "twin" ? (
              <li key={l.key} data-testid="upload-look" data-kind="twin">
                <p>{l.text}<br /><b>Same bill?</b></p>
                <div className="look-acts">
                  <button type="button" className="btn" onClick={() => updTpl({ excluded: [...new Set([...tpl.st.excluded, ...l.rows.slice(1)])] })}>Keep one</button>
                  <button type="button" className="btn" onClick={() => updTpl({ confirmed: [...tpl.st.confirmed, l.key] })}>Both</button>
                </div>
              </li>) : (
              <li key={l.key} data-testid="upload-look" data-kind="country">
                <p>{l.text}<br /><span className="small muted">{l.city}{l.date ? ` · ${l.date}` : ""}</span><br /><b>Where was it?</b></p>
                {picking === l.row
                  ? <label className="field">Country
                    <select data-testid="upload-country" defaultValue="" onChange={(e) => {
                      const c = COUNTRY_ZONES.find((x) => x.name === e.target.value); if (!c) return;
                      updTpl({ rows: setStayZone(tpl.st.rows, l.row, c.zone as "schengen" | "non-schengen"), edited: [...new Set([...tpl.st.edited, l.row])] }); setPicking(null);
                    }}><option value="" disabled>Pick one</option>{COUNTRY_ZONES.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
                  : <div className="look-acts"><button type="button" className="btn" onClick={() => setPicking(l.row)}>Pick country</button></div>}
              </li>))}
          </ul>}
        </li>
        <li className="upstep" data-testid="upload-step-4" data-state={stepState(4)}>
          <span className="upstep-k">Step 4</span>
          <h3>Your year is ready</h3>
          {at === 4 && year && <div data-testid="upload-year">
            <p className="yr-ready"><span>{year.label}</span> <b className={`num ${year.net >= 0 ? "pos" : "neg"}`}>{usd0(year.net, true)}</b></p>
            <p className="small muted">{year.trips} trip{year.trips === 1 ? "" : "s"} kept apart</p>
            <div className="look-acts">
              <button type="button" className="btn primary" data-testid="upload-open-year" onClick={() => document.querySelector('[data-testid="your-year"]')?.scrollIntoView({ block: "start", behavior: "smooth" })}>Open my year</button>
              {canUndo && <button type="button" className="btn" data-testid="import-undo" onClick={() => {
                dispatch({ type: "patch", patch: undoImp!.before }); setUndoImp(null); setYearReady(false); setDone("Import undone: your data is back as it was.");
              }}>Undo import</button>}
            </div>
          </div>}
        </li>
      </ol>
      {error && <p role="alert" className="error" style={{ marginTop: 8 }}>{error}</p>}
      {done && <p role="status" className="pos" style={{ marginTop: 8 }} data-testid="import-done">{done}{canUndo && !(at === 4 && year) && <> <button type="button" className="btn ghost" data-testid="import-undo" onClick={() => {
        dispatch({ type: "patch", patch: undoImp!.before }); setUndoImp(null); setYearReady(false); setDone("Import undone: your data is back as it was.");
      }}>Undo</button></>}</p>}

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

      {stage.kind === "csv" && checked?.kind === "csv" && (() => { const p = checked.preview; return (
        <div className="grid" style={{ marginTop: 12, gap: 10 }} data-testid="csv-preview">
          <p><strong>{p.ready.length}</strong> new · <strong>{p.pairs.length + p.matches.length}</strong> transfers paired · <strong>{p.duplicates.length}</strong> duplicates skipped · <strong>{p.quarantined.length}</strong> quarantined</p>
          {review}
          <div className="controls">
            <button className="btn primary" type="button" onClick={() => {
              const next = commitImport(ws.transactions, p);
              dispatch({ type: "set-transactions", transactions: next });
              dispatch({ type: "patch", patch: { lastImport: { file: stage.name.slice(0, 80), at: new Date().toISOString(),
                added: [plural(next.length - ws.transactions.length, "transaction")], warnings: [], reviewed: false } } });
              scrollPageTop();
              setDone(`Imported ${next.length - ws.transactions.length} transactions from ${stage.name}.`); setStage({ kind: "idle" });
            }}>Approve import</button>
            <button className="btn" type="button" onClick={() => setStage({ kind: "idle" })}>Discard</button>
          </div>
        </div>); })()}

      {stage.kind === "template" && checked?.kind === "template" && (() => { const result = checked.result; const c = result.counts; return (
        <div className="grid" style={{ marginTop: 12, gap: 10 }} data-testid="template-preview">
          {(() => {   // slice 129: what the past travel in this file does to your Schengen days
            const today = localStamp(new Date()).slice(0, 10), base = stage.replace ? pruneTemplateData(ws) : ws;
            const im = presenceImpact(allPresence(ws), allPresence(applyTemplate(base, result)), today);
            return im.usedBefore !== im.usedAfter || im.addedDays > 0 ? <p className="small" data-testid="template-schengen">Schengen: {im.addedDays} day{im.addedDays === 1 ? "" : "s"} in the area added · today {Math.max(0, 90 - im.usedBefore)} → <strong>{Math.max(0, 90 - im.usedAfter)}</strong> days left of 90</p> : null;
          })()}
          <p>NORTH template: <strong>{c.accounts}</strong> accounts · <strong>{c.transactions}</strong> transactions · <strong>{c.recurring}</strong> recurring · <strong>{c.oneTime}</strong> one-time costs · <strong>{c.trips}</strong> trips ({c.flights} flights, {c.stays} stays) · <strong>{c.presence}</strong> Schengen stays · <strong>{c.duplicates}</strong> already imported · <strong>{result.quarantined.length}</strong> quarantined</p>
          {hasTemplateData(ws) && (
            <label className="check"><input type="checkbox" checked={stage.replace} onChange={(e) => setStage({ ...stage, replace: e.target.checked })} /> Replace my previous import (use when this is an updated version of your file; things you added by hand are kept)</label>)}
          {review}
          <div className="controls">
            <button className="btn primary" type="button" onClick={() => {
              const added = [plural(c.accounts, "account"), plural(c.transactions, "transaction"), plural(c.recurring, "recurring item"), plural(c.oneTime, "one-time cost"),
                plural(c.trips, "trip"), plural(c.presence, "Schengen stay")].filter((x) => !x.startsWith("0 "));
              const confirmed = new Set(stage.confirmed);
              const next = { ...applyTemplate(stage.replace ? pruneTemplateData(ws) : ws, result),
                lastImport: { file: stage.name.slice(0, 80), at: new Date().toISOString(), added, warnings: result.warnings.filter((w) => !confirmed.has(`${w.row}|${w.reason}`)), reviewed: false } };
              const msg = `Imported from ${stage.name}. Check Today and Forecast.`;
              setUndoImp({ before: keep(ws), after: keep(next), msg });
              dispatch({ type: "patch", patch: next });
              scrollPageTop();
              setDone(msg); setStage({ kind: "idle" }); setYearReady(true);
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
