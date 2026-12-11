/**
 * Editing an import before it is approved (owner feedback on bug 20261207-NORTH-001).
 *
 * Nothing here knows about row types, columns or warnings. The owner edits the raw rows of the
 * file (any columns), leaves rows out, or adds rows; after every change the SAME validation that
 * runs on a fresh file (`parseNorthTemplate`, or `mapCsv` + `previewImport`) runs again on the
 * edited rows. Row numbers always refer to the rows as the owner sees them (header is row 1).
 */
import { mapCsv, previewImport, type ImportPreview, type Candidate, type CsvMapping } from "./imports.ts";
import { parseNorthTemplate, type TemplateResult, type TemplateState } from "./template.ts";
import type { Decision } from "./reconcile.ts";
import type { Account, Transaction } from "./ledger.ts";

/** The rows to validate: header plus every row not left out, and the shown row number of each. */
export function workingRows(rows: readonly string[][], excluded: ReadonlySet<number>): { rows: string[][]; rowNo: number[] } {
  const out: string[][] = [rows[0] ?? []];
  const rowNo: number[] = [];
  rows.forEach((r, i) => { if (i > 0 && !excluded.has(i + 1)) { out.push([...r]); rowNo.push(i + 1); } });
  return { rows: out, rowNo };
}

/** Validation numbers rows by position (first data row = 2); map them back to the shown row numbers. */
export function shownRow(row: number, rowNo: readonly number[]): number {
  return rowNo[row - 2] ?? row;
}
export function remapRows<T extends { row: number }>(list: readonly T[], rowNo: readonly number[]): T[] {
  return list.map((x) => ({ ...x, row: shownRow(x.row, rowNo) }));
}
const remapCandidate = (c: Candidate, rowNo: readonly number[]): Candidate => ({ ...c, source: { ...c.source, row: shownRow(c.source.row, rowNo) } });
export function remapPreview(p: ImportPreview, rowNo: readonly number[]): ImportPreview {
  return {
    ready: p.ready.map((c) => remapCandidate(c, rowNo)),
    duplicates: p.duplicates.map((c) => remapCandidate(c, rowNo)),
    quarantined: remapRows(p.quarantined, rowNo),
    pairs: p.pairs.map((x) => ({ ...x, out: remapCandidate(x.out, rowNo), in: remapCandidate(x.in, rowNo) })),
    matches: p.matches.map((x) => ({ ...x, candidate: remapCandidate(x.candidate, rowNo) })),
  };
}

export type RowState = "ready" | "warning" | "rejected" | "duplicate" | "left-out";
export interface RowNote { reason: string; actions?: Array<{ id: string; label: string }>; related?: number[] }
export interface RowStatus { state: RowState; reasons: string[]; notes?: RowNote[] }

/**
 * One status per row from any validation result: rejected rows, warnings, rows already imported.
 * `confirmed` holds warnings the owner looked at and accepted ("row|reason").
 */
export function rowStatuses(input: {
  rowCount: number; excluded: ReadonlySet<number>;
  quarantined: ReadonlyArray<{ row: number; reason: string }>;
  warnings?: ReadonlyArray<{ row: number; reason: string; actions?: Array<{ id: string; label: string }>; related?: number[] }>;
  duplicateRows?: readonly number[];
  confirmed?: ReadonlySet<string>;
}): Map<number, RowStatus> {
  const out = new Map<number, RowStatus>();
  for (let row = 2; row <= input.rowCount; row++) out.set(row, { state: input.excluded.has(row) ? "left-out" : "ready", reasons: [] });
  const add = (row: number, state: RowState, reason?: string) => {
    const s = out.get(row); if (!s || s.state === "left-out") return;
    const rank: Record<RowState, number> = { "left-out": 4, rejected: 3, warning: 2, duplicate: 1, ready: 0 };
    if (rank[state] > rank[s.state]) s.state = state;
    if (reason) s.reasons.push(reason);
  };
  for (const q of input.quarantined) add(q.row, "rejected", q.reason);
  for (const w of input.warnings ?? []) if (!input.confirmed?.has(`${w.row}|${w.reason}`)) {
    add(w.row, "warning", w.reason);
    const s = out.get(w.row);
    if (s && s.state !== "left-out" && (w.actions || w.related)) s.notes = [...(s.notes ?? []), { reason: w.reason, ...(w.actions ? { actions: w.actions } : {}), ...(w.related ? { related: w.related } : {}) }];
  }
  for (const r of input.duplicateRows ?? []) add(r, "duplicate", "Already imported earlier; it will be skipped.");
  return out;
}

/** CSV text for the corrected file (RFC 4180 quoting), so the fixed version can be kept and reused. */
export function toCsv(rows: readonly string[][]): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** A one-line description of a row for the review list, from whichever columns the file has. */
export function rowSummary(header: readonly string[], row: readonly string[]): string {
  const h = header.map((x) => x.trim().toLowerCase());
  const pick = ["type", "date", "description", "payee", "name", "merchant", "amount", "trip"];
  const idx = pick.map((p) => h.indexOf(p)).filter((i) => i >= 0);
  const cells = (idx.length >= 2 ? idx.map((i) => row[i] ?? "") : [...row]).map((c) => c.trim()).filter(Boolean);
  return cells.slice(0, 5).join(" · ") || "(empty row)";
}

/** Re-check a NORTH template file after edits: the same parser as a fresh import, row numbers as shown. */
export function revalidateTemplate(rows: readonly string[][], excluded: ReadonlySet<number>, importId: string, state: TemplateState,
  decisions: Readonly<Record<string, Decision>> = {}): TemplateResult {
  const w = workingRows(rows, excluded);
  const r = parseNorthTemplate(w.rows, importId, state, decisions);
  return { ...r, warnings: remapRows(r.warnings, w.rowNo).map((x) => (x.related ? { ...x, related: x.related.map((n) => shownRow(n, w.rowNo)) } : x)), quarantined: remapRows(r.quarantined, w.rowNo), transactions: remapPreview(r.transactions, w.rowNo) };
}

/** Re-check a bank CSV after edits: the same column mapping and duplicate checks as a fresh import. */
export function revalidateCsv(rows: readonly string[][], excluded: ReadonlySet<number>, mapping: CsvMapping, importId: string, file: string,
  existing: readonly Transaction[], accounts: readonly Account[]): ImportPreview {
  const w = workingRows(rows, excluded);
  return remapPreview(previewImport(mapCsv(w.rows, mapping, importId, file), existing, accounts), w.rowNo);
}

/** Rows of a preview that were already imported earlier (skipped as duplicates). */
export const duplicateRows = (p: ImportPreview): number[] => p.duplicates.map((c) => c.source.row);
/** Warnings a bank CSV row carries (e.g. text that looked like markup or instructions was cleaned). */
export const flagWarnings = (p: ImportPreview): Array<{ row: number; reason: string }> =>
  p.ready.filter((c) => c.flags.length).map((c) => ({ row: c.source.row, reason: `Check this row: ${c.flags.join(", ")}.` }));
