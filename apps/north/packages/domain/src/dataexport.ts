/**
 * Slice 154 (FEAT-DS-001 PBI-3): the full data set as three human-readable files.
 * Markdown is hierarchical (windows hold their plans), CSV is one table of every record with its
 * main fields and the full record as JSON, HTML is a self-contained report with counts and tables.
 * Pure: the caller passes the data with secrets already removed.
 */
type Rec = Record<string, unknown>;
type Doc = Rec;

const LABEL: Record<string, string> = {
  accounts: "Accounts", transactions: "Transactions", rules: "Bills and income", trips: "Trips", presence: "Travel days", modules: "Custom lists",
  planItems: "Plans", planPages: "Plan pages", goals: "Goals", windows: "Windows", routines: "Routines", incomeStreams: "Income streams",
  dayCosts: "Day costs", stayReplies: "Stay replies", cardPayments: "Card payments", borderCounts: "Border counts",
};
export const collectionLabel = (k: string) => LABEL[k] ?? k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());

export function collections(d: Doc): Array<{ key: string; label: string; rows: Rec[] }> {
  return Object.entries(d).filter(([, v]) => Array.isArray(v)).map(([key, v]) => ({ key, label: collectionLabel(key), rows: (v as unknown[]).filter((x): x is Rec => !!x && typeof x === "object") }));
}

/** The words that name a record, whatever its kind. */
export function titleOf(r: Rec): string {
  for (const k of ["title", "name", "text", "description", "payee", "label", "city", "country"]) if (typeof r[k] === "string" && (r[k] as string).trim()) return (r[k] as string).trim();
  return String(r.id ?? "");
}
const dateOf = (r: Rec) => String(r.date ?? r.start ?? r.from ?? r.due ?? r.createdAt ?? "").slice(0, 16);
const money = (r: Rec): string => {
  const m = r.amountMinor ?? r.costMinor ?? r.minor;
  return typeof m === "number" ? (m / 100).toFixed(2) : "";
};

const mdCell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
export function toMarkdown(d: Doc, createdAt: string, name = "My workspace"): string {
  const cs = collections(d);
  const out: string[] = [`# NORTH data export`, ``, `- Workspace: ${mdCell(name)}`, `- Exported: ${createdAt}`, `- Records: ${cs.reduce((n, c) => n + c.rows.length, 0)}`, ``, `## Contents`, ``];
  for (const c of cs) out.push(`- ${c.label}: ${c.rows.length}`);
  const items = ((d.planItems ?? []) as Rec[]);
  for (const c of cs) {
    out.push(``, `## ${c.label} (${c.rows.length})`, ``);
    if (!c.rows.length) { out.push(`_None._`); continue; }
    if (c.key === "windows") {
      for (const w of c.rows) {
        out.push(`### ${mdCell(titleOf(w))} — ${dateOf(w)}${w.end ? `–${String(w.end)}` : ""}`);
        const kids = items.filter((i) => i.windowId === w.id);
        for (const i of kids) out.push(`- [${i.status === "done" || i.done === true ? "x" : " "}] ${mdCell(titleOf(i))}${money(i) ? ` · ${money(i)}` : ""}`);
        if (!kids.length) out.push(`- _No plans_`);
        out.push(``);
      }
      continue;
    }
    out.push(`| Name | Date | Amount | Id |`, `| --- | --- | --- | --- |`);
    for (const r of c.rows) out.push(`| ${mdCell(titleOf(r))} | ${dateOf(r)} | ${money(r)} | ${mdCell(String(r.id ?? ""))} |`);
  }
  out.push(``, `---`, `Every record in full is in the CSV file (column "record"). Import any of the files into NORTH to restore this data.`);
  return out.join("\n") + "\n";
}

/** Quotes when needed; a cell a spreadsheet would run as a formula gets a leading ' (numbers stay numbers). */
const risky = (s: string) => /^[=+@\t\r]/.test(s) || (/^-/.test(s) && !/^-\d+(\.\d+)?$/.test(s));
const csvCell = (s: string) => (risky(s) ? `"'${s.replace(/"/g, '""')}"` : /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
export function toCSV(d: Doc): string {
  const rows = [["collection", "id", "name", "date", "amount", "status", "record"]];
  for (const c of collections(d)) for (const r of c.rows) rows.push([c.key, String(r.id ?? ""), titleOf(r), dateOf(r), money(r), String(r.status ?? ""), JSON.stringify(r)]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const h = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export function toHTML(d: Doc, createdAt: string, name = "My workspace"): string {
  const cs = collections(d);
  const total = cs.reduce((n, c) => n + c.rows.length, 0);
  const sections = cs.map((c) => `<section><h2 id="${h(c.key)}">${h(c.label)} <small>${c.rows.length}</small></h2>${c.rows.length ? `<table><thead><tr><th>Name</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead><tbody>${c.rows.map((r) => `<tr><td>${h(titleOf(r))}</td><td>${h(dateOf(r))}</td><td class="n">${h(money(r))}</td><td>${h(String(r.status ?? ""))}</td></tr>`).join("")}</tbody></table>` : "<p><em>None.</em></p>"}</section>`).join("\n");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NORTH data report · ${h(name)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:0 auto;max-width:960px;padding:24px;color:#1b2230}h1{margin:0}.m{color:#5b6678}table{border-collapse:collapse;width:100%;margin:8px 0 20px}th,td{border-bottom:1px solid #dde3ec;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f3f6fa}td.n{text-align:right;font-variant-numeric:tabular-nums}small{color:#5b6678;font-weight:400}nav a{margin-right:12px}</style></head>
<body><h1>NORTH data report</h1><p class="m">${h(name)} · exported ${h(createdAt)} · ${total} records</p>
<nav>${cs.map((c) => `<a href="#${h(c.key)}">${h(c.label)} (${c.rows.length})</a>`).join(" ")}</nav>
${sections}
<p class="m">Made by NORTH. Import this file into NORTH to restore the data.</p></body></html>`;
}
