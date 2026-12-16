/**
 * Slice 72: ask Claude for prices. NORTH writes a short brief (the window's place, dates and what is already
 * planned; never balances, accounts or other windows), the owner pastes it into Claude, and Claude's reply
 * comes back as estimate lines, one per COST row. Nothing is sent by NORTH itself.
 */
import { COST_KINDS, windowDays, type CostKind, type CostLine } from "./budget.ts";
import { cleanPayee } from "./imports.ts";
import type { TimeWindow } from "./windows.ts";

const md = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const KINDS = new Set(COST_KINDS.map((k) => k.id));

/** The kinds with nothing planned yet: what to ask prices for. */
export function missingKinds(w: Pick<TimeWindow, "budget">): CostKind[] {
  const have = new Set((w.budget?.lines ?? []).filter((l) => l.source !== "spent").map((l) => l.kind));
  return (["flights", "stay", "living", "travel"] as CostKind[]).filter((k) => !have.has(k));
}

/** The brief to paste into Claude. */
export function claudeBrief(w: TimeWindow, opts: { from?: string; kinds: readonly CostKind[]; party?: number }): string {
  const days = windowDays(w), nights = Math.max(0, days.length - 1);
  const planned = (w.budget?.lines ?? []).map((l) => `${l.text} ($${l.amount}${l.source === "spent" ? ", paid" : ""})`);
  const label = (k: CostKind) => COST_KINDS.find((x) => x.id === k)!.label.toLowerCase();
  return [
    `Please look up current prices on the web for a trip and reply only in the format below.`,
    ``,
    `Trip: ${w.where?.trim() || w.title} · ${md(days[0]!)} – ${md(days.at(-1)!)} (${days.length} days, ${nights} nights)`,
    ...(opts.from?.trim() ? [`From: ${opts.from.trim().slice(0, 80)}`] : []),
    `People: ${Math.max(1, opts.party ?? 1)}`,
    `Already planned or booked: ${planned.length ? planned.join("; ") : "nothing yet"}`,
    `Need prices for: ${opts.kinds.length ? opts.kinds.map(label).join(", ") : "anything I have missed"}`,
    ``,
    `Reply with one line per cost, in US dollars, exactly like this:`,
    `COST | kind | what | amount | day | source`,
    `kind is one of: ${COST_KINDS.map((k) => k.id).join(", ")}`,
    `day is YYYY-MM-DD within the trip, or "all" for the whole trip`,
    `source is the web page the price comes from`,
    `Example: COST | flights | Return flight, economy | 420 | ${days[0]} | https://www.example.com/flights`,
  ].join("\n");
}

export interface ClaudeLine { kind: CostKind; text: string; amount: number; day?: string; source?: string }
/** Read Claude's reply: every "COST | kind | what | amount | day | source" line; anything else is ignored. */
export function readClaudeReply(text: string, w: TimeWindow): { lines: ClaudeLine[]; problems: string[] } {
  const days = new Set(windowDays(w));
  const lines: ClaudeLine[] = [], problems: string[] = [];
  for (const raw of text.slice(0, 50_000).split(/\r?\n/)) {
    const t = raw.replace(/^[\s>*\-•`]+|`+\s*$/g, "").trim();
    if (!/^cost\s*\|/i.test(t)) continue;
    const [, k, what, amt, day, src] = t.split("|").map((x) => x.trim());
    const kind = (k ?? "").toLowerCase() as CostKind;
    const n = /-|−|\(/.test(amt ?? "") ? NaN : Number((amt ?? "").replace(/[^0-9.]/g, ""));
    const p = cleanPayee(what ?? "");
    if (!KINDS.has(kind)) { problems.push(`"${t.slice(0, 60)}": unknown kind "${(k ?? "").slice(0, 20)}".`); continue; }
    if (!p.payee || p.error) { problems.push(`"${t.slice(0, 60)}": ${p.error ?? "no description"}.`); continue; }
    if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) { problems.push(`${p.payee.slice(0, 40)}: the amount "${(amt ?? "").slice(0, 20)}" is not a price.`); continue; }
    const d = (day ?? "").trim();
    const host = (() => { try { const u = new URL((src ?? "").trim()); return u.protocol === "https:" || u.protocol === "http:" ? u.hostname.replace(/^www\./, "") : undefined; } catch { return undefined; } })();
    lines.push({ kind, text: p.payee.slice(0, 120), amount: Math.round(n * 100) / 100, ...(days.has(d) ? { day: d } : {}), ...(host ? { source: host } : {}) });
  }
  if (!lines.length && !problems.length) problems.push("No COST lines found. Paste Claude's whole reply.");
  return { lines, problems };
}

/** Claude's prices as estimate lines (yellow until the budget is approved). */
export function estimateLines(found: readonly ClaudeLine[], at: string, id: () => string): CostLine[] {
  return found.map((l) => ({ id: id(), kind: l.kind, text: l.text, amount: l.amount, ...(l.day ? { day: l.day } : {}), source: "estimate" as const, at,
    note: l.source ? `Claude · ${l.source}` : "Claude" }));
}
