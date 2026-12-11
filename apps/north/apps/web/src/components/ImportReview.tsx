import { useMemo, useState } from "react";
import { rowSummary, type RowState, type RowStatus } from "@north/domain";
import { Modal } from "./ui.tsx";

/**
 * Review and correct an import before approving it. Works on the file's own rows and columns,
 * whatever they are: every change is re-checked by the same validation as a fresh import.
 */
const LABEL: Record<RowState, string> = { ready: "Ready", warning: "Check", rejected: "Not imported", duplicate: "Already imported", "left-out": "Left out" };
type Filter = "attention" | "all" | "rejected" | "warning" | "left-out";
const PAGE = 30;

export function ImportReview({ header, rows, statuses, edited, choices, check, onSave, onToggle, onAdd, onConfirm, onAction, onDownload, onUndoAll }: {
  header: string[]; rows: string[][]; statuses: Map<number, RowStatus>; edited: ReadonlySet<number>;
  /** Suggested values per column (lower-case column name); free text is always allowed. */
  choices: Record<string, string[]>;
  /** Live re-check of one row with draft cells (nothing is saved). */
  check: (row: number, cells: string[]) => RowStatus | undefined;
  onSave: (row: number, cells: string[]) => void; onToggle: (row: number) => void; onAdd: () => number;
  onConfirm: (row: number, reason: string) => void; onDownload: () => void; onUndoAll: () => void;
  /** A decision offered by a warning (e.g. "Same expense", "Keep both"); the file is checked again. */
  onAction: (row: number, reason: string, action: string) => void;
}) {
  const counts = useMemo(() => {
    const c: Record<RowState, number> = { ready: 0, warning: 0, rejected: 0, duplicate: 0, "left-out": 0 };
    for (const s of statuses.values()) c[s.state]++;
    return c;
  }, [statuses]);
  const attention = counts.warning + counts.rejected;
  const [filter, setFilter] = useState<Filter>(attention ? "attention" : "all");
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<number | null>(null);
  const list = [...statuses.entries()].filter(([, s]) =>
    filter === "all" ? true : filter === "attention" ? s.state === "warning" || s.state === "rejected" : s.state === filter);

  return (
    <section className="import-review" aria-labelledby="rev-h" data-testid="import-review">
      <h3 id="rev-h" style={{ fontSize: 15 }}>Review rows</h3>
      <p className="small muted" data-testid="import-review-counts">
        {counts.ready} ready · {counts.warning} to check · {counts.rejected} not imported · {counts.duplicate} already imported · {counts["left-out"]} left out{edited.size ? ` · ${edited.size} edited` : ""}
      </p>
      <p className="small muted">Fix anything here before approving: edit any field, leave a row out, or add a missing row. Every change is checked again right away. Your original file is not changed.</p>
      <div className="plan-focus" role="group" aria-label="Show rows">
        {([["attention", `Needs attention (${attention})`], ["all", "All"], ["rejected", "Not imported"], ["warning", "To check"], ["left-out", "Left out"]] as const).map(([k, l]) => (
          <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => { setFilter(k); setShown(PAGE); }}>{l}</button>))}
      </div>
      {list.length === 0 && <p className="small muted">{filter === "attention" ? "Nothing needs attention. You can approve the import." : "No rows here."}</p>}
      <ul className="import-rows">
        {list.slice(0, shown).map(([row, s]) => (
          <li key={row} className={`import-row s-${s.state}`} data-testid="import-row" data-row={row} data-state={s.state}>
            <div className="import-row-head">
              <span className={`badge st-${s.state}`}>{LABEL[s.state]}</span>
              <strong>Row {row}</strong>{edited.has(row) && <span className="small muted"> · edited</span>}
            </div>
            <div className="import-row-text">{rowSummary(header, rows[row - 1] ?? [])}</div>
            {s.reasons.map((r, i) => {
              const note = s.notes?.find((n) => n.reason === r);
              return (
                <div key={i} className={`small ${s.state === "rejected" ? "error" : "warn-t"}`}>{r}
                  {note?.related?.length ? (
                    <ul className="import-related" aria-label={`Rows related to row ${row}`} data-testid="import-related">
                      {note.related.map((n) => <li key={n}><strong>Row {n}</strong> · {rowSummary(header, rows[n - 1] ?? [])}</li>)}
                    </ul>) : null}
                  {note?.actions?.length ? (
                    <span className="controls" style={{ marginTop: 6 }}>
                      {note.actions.map((a) => <button key={a.id} type="button" className="btn" onClick={() => onAction(row, r, a.id)}>{a.label}</button>)}
                    </span>) : null}
                  {s.state === "warning" && !r.startsWith("Already imported") && !note?.actions?.length && <> <button type="button" className="linkish" onClick={() => onConfirm(row, r)}>Looks right</button></>}
                </div>);
            })}
            <div className="controls">
              <button type="button" className="btn" onClick={() => setEditing(row)} aria-label={`Edit row ${row}`}>Edit</button>
              <button type="button" className="btn ghost" onClick={() => onToggle(row)} aria-label={`${s.state === "left-out" ? "Include" : "Leave out"} row ${row}`}>{s.state === "left-out" ? "Include" : "Leave out"}</button>
            </div>
          </li>))}
      </ul>
      {list.length > shown && <button type="button" className="btn ghost" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>}
      <div className="controls" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={() => setEditing(onAdd())}>Add a row</button>
        <button type="button" className="btn" onClick={onDownload}>Download corrected file</button>
        {edited.size > 0 && <button type="button" className="btn ghost" onClick={onUndoAll}>Undo all changes</button>}
      </div>
      {editing !== null && (
        <RowEditor key={editing} row={editing} header={header} cells={rows[editing - 1] ?? []} choices={choices} check={check}
          onClose={() => setEditing(null)} onSave={(cells) => { onSave(editing, cells); setEditing(null); }} />)}
    </section>
  );
}

function RowEditor({ row, header, cells, choices, check, onClose, onSave }: {
  row: number; header: string[]; cells: string[]; choices: Record<string, string[]>;
  check: (row: number, cells: string[]) => RowStatus | undefined; onClose: () => void; onSave: (cells: string[]) => void;
}) {
  const [draft, setDraft] = useState(() => header.map((_, i) => cells[i] ?? ""));
  const live = check(row, draft);
  return (
    <Modal open onClose={onClose} title={`Edit row ${row}`}>
      <form className="grid" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); onSave(draft); }}>
        <div className={`small import-live ${live?.state ?? ""}`} role="status" data-testid="import-row-live">
          {!live ? "" : live.state === "ready" ? "✓ This row will be imported." : live.state === "duplicate" ? "Already imported earlier; it will be skipped."
            : <>{live.state === "rejected" ? "Not imported yet:" : "Imported, but check:"}<ul>{live.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
        </div>
        <div className="grid g2" style={{ gap: 10 }}>
          {header.map((h, i) => {
            const key = h.trim().toLowerCase(); const opts = choices[key] ?? [];
            const id = `imp-col-${i}`;
            return (
              <label key={i} className="field">{h || `Column ${i + 1}`}
                <input value={draft[i]} list={opts.length ? `${id}-list` : undefined} autoComplete="off"
                  onChange={(e) => setDraft((d) => d.map((v, j) => (j === i ? e.target.value : v)))} />
                {opts.length > 0 && <datalist id={`${id}-list`}>{opts.map((o) => <option key={o} value={o} />)}</datalist>}
              </label>);
          })}
        </div>
        <div className="controls import-edit-actions">
          <button className="btn primary" type="submit">Save row</button>
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
