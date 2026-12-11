/**
 * File imports: sniff -> parse -> map -> preview -> (owner approves) -> commit.
 * Untrusted content is data. Nothing here performs I/O, network access or evaluation.
 */
import { parseAmount } from "./money.ts";
import { diffDays, parts } from "./plaindate.ts";
import type { Account, Transaction } from "./ledger.ts";

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 50_000;
const ALLOWED_EXT = /\.(csv|txt|json)$/i;
const MAGIC: Array<[number[], string]> = [
  [[0x50, 0x4b, 0x03, 0x04], "a ZIP archive"], [[0x1f, 0x8b], "a gzip archive"], [[0x25, 0x50, 0x44, 0x46], "a PDF (import receipts separately)"],
  [[0x4d, 0x5a], "an executable"], [[0x7f, 0x45, 0x4c, 0x46], "an executable"], [[0x52, 0x61, 0x72, 0x21], "a RAR archive"], [[0x37, 0x7a, 0xbc, 0xaf], "a 7z archive"],
];

export type Sniff = { ok: true; text: string } | { ok: false; reason: string };

/** Decide whether bytes may be parsed at all, before any parser sees them. */
export function sniffImport(bytes: Uint8Array, name: string): Sniff {
  if (bytes.length > MAX_IMPORT_BYTES) return { ok: false, reason: `File is too large (limit ${MAX_IMPORT_BYTES / 1024 / 1024} MB)` };
  if (!ALLOWED_EXT.test(name)) return { ok: false, reason: "Only .csv, .txt or .json files can be imported" };
  for (const [sig, what] of MAGIC) if (sig.every((b, i) => bytes[i] === b)) return { ok: false, reason: `This is ${what}, not a text file (archive or binary disguised as ${name})` };
  const head = bytes.subarray(0, 4096);
  if (head.includes(0)) return { ok: false, reason: "Binary content: not a text file" };
  try { return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "") }; }
  catch { return { ok: false, reason: "Not valid UTF-8 text" }; }
}

/** RFC 4180 CSV parser (quotes, doubled quotes, CRLF), bounded in rows and columns. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === ",") { row.push(cell); cell = ""; if (row.length > 200) throw new Error("too many columns"); }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
      if (rows.length > MAX_ROWS) throw new Error(`more than ${MAX_ROWS} rows`);
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

export interface CsvMapping {
  name: string; date: string; dateFormat: "YYYY-MM-DD" | "MM/DD/YYYY" | "DD/MM/YYYY"; payee: string;
  amount: string; accountId: string; currency: string; negativeIsExpense: boolean; category?: string;
  /** Optional per-row account column (matched to account names or ids, case-insensitive). */
  accountColumn?: string; categoryColumn?: string; accounts?: Array<{ id: string; name: string }>;
}
export interface Candidate {
  date: string; payee: string; amountMinor: number; accountId: string; currency: string; type: "expense" | "income";
  flags: string[]; fingerprint: string; category?: string; source: { importId: string; row: number; file: string }; error?: string;
}

const MARKUP = /<\s*\/?\s*(script|iframe|img|svg|object|embed|style|link|meta|a)\b|javascript:|\bon[a-z]+\s*=/i;
const INSTRUCTION = /\b(ignore (all |any )?(previous|prior|above) (instructions|prompts?)|disregard .{0,20}instructions|you are now|system prompt|act as|transfer all|send (all|the) (funds|money|data)|reveal|exfiltrat|api[_ ]?key)\b|https?:\/\//i;

export function cleanPayee(raw: string): { payee: string; flags: string[]; error?: string } {
  const payee = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  const flags: string[] = [];
  if (MARKUP.test(payee)) return { payee, flags, error: "Payee contains markup or script; quarantined" };
  if (INSTRUCTION.test(payee)) flags.push("instruction-like text");
  if (/^[=+\-@]/.test(payee)) flags.push("formula-like text");
  return { payee, flags };
}

function toIsoDate(s: string, fmt: CsvMapping["dateFormat"]): string {
  const t = s.trim();
  let y: string | undefined, m: string | undefined, d: string | undefined;
  if (fmt === "YYYY-MM-DD") [, y, m, d] = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t) ?? [];
  else if (fmt === "MM/DD/YYYY") [, m, d, y] = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t) ?? [];
  else [, d, m, y] = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t) ?? [];
  if (!y || !m || !d) throw new Error(`date "${t}" does not match ${fmt}`);
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  parts(iso); // throws on impossible dates such as 31 February
  return iso;
}

export function mapCsv(rows: string[][], map: CsvMapping, importId: string, file = "import.csv"): Candidate[] {
  const [header, ...body] = rows;
  if (!header) return [];
  const optional = (name?: string) => (name ? header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase()) : -1);
  const col = (name: string) => { const i = header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase()); if (i < 0) throw new Error(`column "${name}" not found`); return i; };
  const ci = { date: col(map.date), payee: col(map.payee), amount: col(map.amount),
    account: optional(map.accountColumn), category: optional(map.categoryColumn) };
  const byName = new Map((map.accounts ?? []).flatMap((a) => [[a.name.trim().toLowerCase(), a.id], [a.id.toLowerCase(), a.id]] as Array<[string, string]>));
  return body.map((r, i) => {
    const source = { importId, row: i + 2, file };
    const rowCategory = ci.category >= 0 ? (r[ci.category] ?? "").trim().toLowerCase().replace(/[^a-z0-9 -]/g, "").slice(0, 40) : "";
    const category = rowCategory || map.category;
    let accountId = map.accountId;
    let accountError: string | undefined;
    if (ci.account >= 0) {
      const raw = (r[ci.account] ?? "").trim();
      const found = byName.get(raw.toLowerCase());
      if (found) accountId = found; else accountError = `Unknown account "${raw.slice(0, 60)}" — add it first or fix the name`;
    }
    const base: Candidate = { date: "", payee: "", amountMinor: 0, accountId, currency: map.currency, type: "expense", flags: [], fingerprint: "", source, ...(category ? { category } : {}) };
    if (accountError) return { ...base, error: accountError };
    try { base.date = toIsoDate(r[ci.date] ?? "", map.dateFormat); } catch (e) { return { ...base, error: `Invalid date: ${(e as Error).message}` }; }
    let amount: number;
    try { amount = parseAmount((r[ci.amount] ?? "").replace(/[$€£\s]/g, ""), map.currency).minor; } catch { return { ...base, error: `Invalid amount "${r[ci.amount] ?? ""}"` }; }
    if (amount === 0) return { ...base, error: "Invalid amount: zero" };
    const signed = map.negativeIsExpense ? amount : -amount;
    const p = cleanPayee(r[ci.payee] ?? "");
    return { ...base, payee: p.payee, flags: p.flags, amountMinor: signed, type: signed < 0 ? "expense" : "income", ...(p.error ? { error: p.error } : {}) };
  });
}

/** FNV-1a 64-bit, hex. Deterministic fingerprint for duplicate detection (not a security hash). */
export function fnv64(s: string): string {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < s.length; i++) { h ^= BigInt(s.charCodeAt(i)); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; }
  return h.toString(16).padStart(16, "0");
}

export interface ImportPreview {
  ready: Candidate[]; duplicates: Candidate[]; quarantined: Array<{ row: number; reason: string }>;
  pairs: Array<{ out: Candidate; in: Candidate; type: "card-payment" | "transfer" }>;
  /** Rows that complete a transaction imported earlier (the other side of a transfer or card payment). */
  matches: Array<{ candidate: Candidate; existingId: string; type: "card-payment" | "transfer" }>;
}

export function previewImport(cands: Candidate[], existing: readonly Transaction[], accounts: readonly Account[]): ImportPreview {
  const known = new Set(existing.flatMap((t) => [t.fingerprint, ...(t.pairedFingerprints ?? [])]).filter(Boolean));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const seen = new Map<string, number>();
  const out: ImportPreview = { ready: [], duplicates: [], quarantined: [], pairs: [], matches: [] };
  for (const c of cands) {
    if (c.error) { out.quarantined.push({ row: c.source.row, reason: c.error }); continue; }
    if (!byId.has(c.accountId)) { out.quarantined.push({ row: c.source.row, reason: `Unknown account ${c.accountId}` }); continue; }
    const key = `${c.accountId}|${c.date}|${c.amountMinor}|${c.payee.toLowerCase()}`;
    const n = (seen.get(key) ?? 0) + 1; seen.set(key, n);
    const withFp = { ...c, fingerprint: fnv64(`${key}|${n}`) };
    (known.has(withFp.fingerprint) ? out.duplicates : out.ready).push(withFp);
  }
  // Same amount, opposite sign, different own accounts, within 3 days => one transfer, not income + expense.
  const used = new Set<Candidate>();
  for (const a of out.ready) {
    if (used.has(a) || a.amountMinor >= 0) continue;
    const b = out.ready.find((x) => !used.has(x) && x !== a && x.amountMinor === -a.amountMinor && x.accountId !== a.accountId && Math.abs(diffDays(x.date, a.date)) <= 3);
    if (!b) continue;
    used.add(a); used.add(b);
    out.pairs.push({ out: a, in: b, type: byId.get(b.accountId)?.kind === "card" || byId.get(a.accountId)?.kind === "card" ? "card-payment" : "transfer" });
  }
  out.ready = out.ready.filter((c) => !used.has(c));
  // Match against single-sided transactions already in the ledger (an earlier file for the other account).
  const taken = new Set<string>();
  for (const c of out.ready) {
    const e = existing.find((t) => !taken.has(t.id) && (t.type === "expense" || t.type === "income") && t.postings.length === 1
      && t.postings[0]!.accountId !== c.accountId && t.postings[0]!.amountMinor === -c.amountMinor && Math.abs(diffDays(t.date, c.date)) <= 3
      && byId.has(t.postings[0]!.accountId));
    if (!e) continue;
    taken.add(e.id); used.add(c);
    const card = byId.get(c.accountId)?.kind === "card" || byId.get(e.postings[0]!.accountId)?.kind === "card";
    out.matches.push({ candidate: c, existingId: e.id, type: card ? "card-payment" : "transfer" });
  }
  out.ready = out.ready.filter((c) => !used.has(c));
  return out;
}

/** Apply an approved preview. Returns a new array; the input is never mutated. Idempotent by fingerprint. */
export function commitImport(existing: readonly Transaction[], p: ImportPreview): Transaction[] {
  const have = new Set(existing.map((t) => t.fingerprint).filter(Boolean));
  const add: Transaction[] = [];
  for (const c of p.ready) if (!have.has(c.fingerprint)) add.push({
    id: `imp:${c.fingerprint}`, type: c.type, date: c.date, payee: c.payee, category: c.category ?? "uncategorized",
    postings: [{ accountId: c.accountId, amountMinor: c.amountMinor }], importId: c.source.importId, fingerprint: c.fingerprint, status: "actual",
  });
  for (const { out, in: inn, type } of p.pairs) {
    const fp = fnv64(`${out.fingerprint}|${inn.fingerprint}`);
    if (!have.has(fp)) add.push({ id: `imp:${fp}`, type, date: out.date, payee: out.payee || inn.payee, postings: [{ accountId: out.accountId, amountMinor: out.amountMinor }, { accountId: inn.accountId, amountMinor: inn.amountMinor }], importId: out.source.importId, fingerprint: fp, status: "actual" });
  }
  const merged = existing.map((t) => {
    const m = p.matches.find((x) => x.existingId === t.id);
    if (!m) return t;
    const legs = [t.postings[0]!, { accountId: m.candidate.accountId, amountMinor: m.candidate.amountMinor }].sort((a, b) => a.amountMinor - b.amountMinor);
    const { category: _spending, ...rest } = t;            // a transfer is not spending, so it has no spending category
    return { ...rest, type: m.type, postings: legs, pairedFingerprints: [...(t.pairedFingerprints ?? []), m.candidate.fingerprint] };
  });
  return [...merged, ...add];
}

/** CSV export with spreadsheet-formula neutralization on every text cell (OWASP CSV injection). */
export function exportTransactionsCsv(txns: readonly Transaction[]): string {
  const text = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = ["date,type,payee,amount,category"];
  for (const t of txns) {
    const amt = t.postings.reduce((s, p) => s + p.amountMinor, 0) || t.postings[0]?.amountMinor || 0;
    lines.push([t.date, t.type, text(t.payee ?? ""), (amt / 100).toFixed(2), text(t.category ?? "")].join(","));
  }
  return lines.join("\n") + "\n";
}
