/**
 * Slice 71: upload what was spent. A bank CSV or the NORTH template (date, description, amount, window, day)
 * becomes "spent" cost lines on windows with a budget. A row names its window, or its date falls in exactly
 * one window; anything else waits for the owner to choose. Rows already uploaded are skipped.
 */
import { addCost, windowDays, type CostKind, type CostLine } from "./budget.ts";
import { cleanPayee, parseCsv } from "./imports.ts";
import { parts } from "./plaindate.ts";
import type { TimeWindow } from "./windows.ts";

export const COSTS_TEMPLATE = "date,description,amount,window,day,kind\n2027-01-04,Race ticket,190,Hyrox Glasgow,,event\n2027-01-18,Flight BER-GLA,405,Hyrox Glasgow,2027-03-10,flights\n2027-02-02,Gloves,80,Hyrox Glasgow,,other\n";

export interface CostRow {
  row: number; date: string; text: string; amount: number; kind: CostKind;
  /** The window it goes to, when known (named in the file, or the only window on that date). */
  windowId?: string; day?: string;
  /** Why it was matched, or why not. */
  how: "named" | "date" | "none" | "unknown-window";
  duplicate?: boolean; error?: string;
}

const KIND_WORDS: Array<[CostKind, RegExp]> = [
  ["flights", /\b(flight|air|airline|airways|easyjet|ryanair|lufthansa|klm|delta|united|jet2|wizz|baggage)\b/i],
  ["stay", /\b(hotel|hostel|airbnb|booking\.com|inn|lodge|apartment|motel|marriott|hilton|premier inn)\b/i],
  ["travel", /\b(bus|taxi|uber|lyft|bolt|train|rail|metro|tube|subway|ferry|parking|fuel|petrol|car hire)\b/i],
  ["event", /\b(ticket|race|entry|registration|hyrox|marathon|event|admission)\b/i],
  ["living", /\b(tesco|aldi|lidl|sainsbury|grocer|supermarket|restaurant|cafe|coffee|food|meal|dinner|lunch|breakfast|bar|pub|starbucks|mcdonald)\b/i],
];
/** A kind from the description's words; Other when nothing fits. */
export function guessKind(text: string): CostKind {
  return KIND_WORDS.find(([, re]) => re.test(text))?.[0] ?? "other";
}
const KINDS = new Set<CostKind>(["event", "flights", "stay", "living", "travel", "other"]);

/** YYYY-MM-DD, or D/M/YYYY: month-first unless the first number is over 12 or the file is day-first. */
export function readDate(s: string, dayFirst = false): string | null {
  const t = s.trim();
  let y: string | undefined, m: string | undefined, d: string | undefined;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (iso) [, y, m, d] = iso;
  else {
    const md = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(t);
    if (!md) return null;
    const [a, b] = [md[1]!, md[2]!];
    [m, d, y] = dayFirst || +a > 12 ? [b, a, md[3]] : [a, b, md[3]];
  }
  const out = `${y}-${m!.padStart(2, "0")}-${d!.padStart(2, "0")}`;
  try { parts(out); return out; } catch { return null; }
}

const col = (h: string[], ...names: string[]) => h.findIndex((x) => names.includes(x.trim().toLowerCase()));
const lastDay = (w: TimeWindow) => windowDays(w).at(-1)!;
const budgetWindows = (ws: readonly TimeWindow[]) => ws.filter((w) => w.level === "span" && w.budget?.on);
export const paidKey = (l: Pick<CostLine, "text" | "amount"> & { paidOn?: string }) => `${l.paidOn ?? ""}|${l.text.trim().toLowerCase()}|${l.amount}`;

/**
 * Read an uploaded file. Bank files that use minus for money out keep only the minus rows (money in is not a
 * cost). Each row is matched to a window by its window column, else by date.
 */
export function readCosts(text: string, windows: readonly TimeWindow[]): { rows: CostRow[]; skipped: number; error?: string } {
  let table: string[][];
  try { table = parseCsv(text); } catch (e) { return { rows: [], skipped: 0, error: (e as Error).message }; }
  const [h, ...body] = table;
  if (!h) return { rows: [], skipped: 0, error: "The file is empty." };
  const ci = { date: col(h, "date", "transaction date", "posted date", "booking date"), text: col(h, "description", "payee", "name", "merchant", "details", "memo"),
    amount: col(h, "amount", "debit", "value"), window: col(h, "window"), day: col(h, "day"), kind: col(h, "kind") };
  if (ci.date < 0 || ci.text < 0 || ci.amount < 0) return { rows: [], skipped: 0, error: "The file needs date, description and amount columns. Download the template to see the layout." };
  const nums = body.map((r) => Number((r[ci.amount] ?? "").replace(/[^0-9.\-]/g, "")));
  // A file is day-first (13/03/2027) when any of its dates starts with a number over 12.
  const dayFirst = body.some((r) => { const m = /^(\d{1,2})[/.]\d{1,2}[/.]\d{4}$/.exec((r[ci.date] ?? "").trim()); return !!m && +m[1]! > 12; });
  const minusIsOut = ci.window < 0 && nums.some((n) => n < 0);
  const wins = budgetWindows(windows);
  const seen = new Set(wins.flatMap((w) => (w.budget?.lines ?? []).filter((l) => l.source === "spent").map((l) => `${w.id}#${paidKey(l)}`)));
  let skipped = 0;
  const rows: CostRow[] = [];
  body.forEach((r, i) => {
    const n = nums[i]!;
    if (!Number.isFinite(n) || n === 0 || (minusIsOut && n > 0)) { skipped++; return; }
    const date = readDate(r[ci.date] ?? "", dayFirst);
    const p = cleanPayee(r[ci.text] ?? "");
    const base = { row: i + 2, date: date ?? "", text: p.payee.slice(0, 120), amount: Math.round(Math.abs(n) * 100) / 100 };
    const k = (r[ci.kind] ?? "").trim().toLowerCase() as CostKind;
    const kind = KINDS.has(k) ? k : guessKind(p.payee);
    if (!date) { rows.push({ ...base, kind, how: "none", error: `Row ${i + 2}: the date "${(r[ci.date] ?? "").slice(0, 20)}" is not a date.` }); return; }
    if (p.error || !p.payee) { rows.push({ ...base, kind, how: "none", error: `Row ${i + 2}: ${p.error ?? "no description"}.` }); return; }
    const named = ci.window >= 0 ? (r[ci.window] ?? "").trim() : "";
    let w: TimeWindow | undefined, how: CostRow["how"];
    if (named) { w = wins.find((x) => x.title.trim().toLowerCase() === named.toLowerCase()); how = w ? "named" : "unknown-window"; }
    else { const on = wins.filter((x) => x.start.slice(0, 10) <= date && date <= lastDay(x)); w = on.length === 1 ? on[0] : undefined; how = w ? "date" : "none"; }
    const dayCol = ci.day >= 0 ? readDate(r[ci.day] ?? "", dayFirst) : null;
    const inside = (d: string | null) => (w && d && w.start.slice(0, 10) <= d && d <= lastDay(w) ? d : undefined);
    const day = inside(dayCol) ?? inside(date);
    const row: CostRow = { ...base, kind, how, ...(w ? { windowId: w.id } : {}), ...(day ? { day } : {}) };
    if (w && seen.has(`${w.id}#${paidKey({ text: row.text, amount: row.amount, paidOn: date })}`)) row.duplicate = true;
    rows.push(row);
  });
  // The same row twice in one file is a duplicate too.
  const inFile = new Set<string>();
  for (const x of rows) { const key = `${x.windowId ?? ""}#${paidKey({ text: x.text, amount: x.amount, paidOn: x.date })}`; if (inFile.has(key) && !x.error) x.duplicate = true; inFile.add(key); }
  return { rows, skipped };
}

/** Add the chosen rows as spent lines. Rows without a window, with an error or marked duplicate are left out. */
export function addSpent(windows: readonly TimeWindow[], rows: readonly CostRow[], at: string, id: (r: CostRow) => string): { windows: TimeWindow[]; added: number } {
  let added = 0;
  const next = windows.map((w) => {
    let out = w;
    for (const r of rows) if (r.windowId === w.id && !r.error && !r.duplicate) {
      out = addCost(out, { id: id(r), kind: r.kind, text: r.text, amount: r.amount, ...(r.day ? { day: r.day } : {}), source: "spent", at, paidOn: r.date });
      added++;
    }
    return out;
  });
  return { windows: next, added };
}
