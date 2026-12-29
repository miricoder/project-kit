/**
 * Slice 136 (PBI 39.1, deck slide 22 "Upload your history: four screens from a file to your year"; owner-approved
 * 2026-12-28): what the NORTH template file holds, by the deck's names, and the few rows that need a look before
 * it is imported: the same bill twice in one month ("Same bill? Keep one | Both") and a stay with no country
 * ("Where was it? Pick country"). Read from the file's own rows, so an edit in the review answers it too.
 */
import type { TemplateResult } from "./template.ts";
import { whereZone } from "./windowschengen.ts";

/** Step 2, "What we found": the deck's six counts, in its order. */
export function foundCounts(c: TemplateResult["counts"]): Array<{ id: string; label: string; n: number }> {
  return [
    { id: "accounts", label: "Accounts", n: c.accounts },
    { id: "bills", label: "Bills and income", n: c.recurring },
    { id: "flights", label: "Flights", n: c.flights },
    { id: "stays", label: "Stays", n: c.stays },
    { id: "schengen", label: "Schengen stays", n: c.presence },
    { id: "lines", label: "Spending lines", n: c.transactions },
  ];
}

export type LookItem =
  | { kind: "twin"; key: string; rows: number[]; name: string; month: string; text: string }
  | { kind: "country"; key: string; row: number; city: string; date: string; text: string };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const col = (h: string) => h.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z]/g, "");
const TIMES = ["", "once", "twice"];

/**
 * Step 3, "N need a look". Rows are as shown (header = row 1). A row left out is not asked about, and a twin the
 * owner kept as both (`confirmed` has its key) is not asked again. A stay with a zone, or in a city NORTH knows, is fine.
 */
export function needALook(rows: readonly string[][], excluded: ReadonlySet<number>, confirmed: ReadonlySet<string>): LookItem[] {
  const h = (rows[0] ?? []).map(col);
  const at = (r: readonly string[], c: string) => { const i = h.indexOf(c); return i >= 0 ? (r[i] ?? "").trim() : ""; };
  const out: LookItem[] = [];
  const groups = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const row = i + 1;
    if (row === 1 || excluded.has(row)) return;
    const type = at(r, "type").toLowerCase(), date = at(r, "date");
    if ((type === "transaction" || type === "recurring") && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const name = at(r, "description");
      if (name) { const k = `${name.toLowerCase().replace(/\s+/g, " ")}|${date.slice(0, 7)}`; groups.set(k, [...(groups.get(k) ?? []), row]); }
    }
    if (type === "stay") {
      const zone = at(r, "zone").toLowerCase(), city = at(r, "description");
      if (!["schengen", "non-schengen", "non schengen"].includes(zone) && whereZone(city) === "unknown")
        out.push({ kind: "country", key: `country|${row}`, row, city: city || "Stay", date, text: "Stay with no country." });
    }
  });
  for (const [k, rs] of groups) {
    if (rs.length < 2) continue;
    const key = `twin|${rs.join(",")}`;
    if (confirmed.has(key)) continue;
    const first = rows[rs[0]! - 1]!, name = at(first, "description"), month = MONTHS[Number(k.slice(-2)) - 1]!;
    out.push({ kind: "twin", key, rows: rs, name, month, text: `"${name}" ${TIMES[rs.length] ?? `${rs.length} times`} in ${month}.` });
  }
  return out.sort((a, b) => (a.kind === "twin" ? a.rows[0]! : a.row) - (b.kind === "twin" ? b.rows[0]! : b.row));
}

/** Pick country: the row's zone becomes the country's zone; a file without a zone column gets one. */
export function setStayZone(rows: readonly string[][], row: number, zone: "schengen" | "non-schengen"): string[][] {
  const next = rows.map((r) => [...r]);
  let i = (next[0] ?? []).map(col).indexOf("zone");
  if (i < 0) { next.forEach((r, k) => r.push(k === 0 ? "zone" : "")); i = next[0]!.length - 1; }
  const r = next[row - 1]!;
  while (r.length <= i) r.push("");
  r[i] = zone;
  return next;
}
