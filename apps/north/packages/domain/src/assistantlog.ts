/**
 * Slice 76: what the on-phone assistant did, kept by the owner's choice on this phone only or also on their
 * private server (MongoDB). A note of each job — never the bank rows or the reply text themselves.
 * A .md copy holds a readable table plus a JSON block that brings the entries back exactly.
 */

export type AssistantKeep = "phone" | "server";
export interface AssistantEntry {
  id: string; at: string; job: "sort" | "reply";
  /** Rows or reply asked about, suggestions the model made that NORTH kept, and what was in the end used. */
  asked: number; suggested: number;
  /** Where it happened: a window title or "Upload costs". */
  where: string; model: string;
}
const ID = /^[A-Za-z0-9:_.-]{1,80}$/, AT = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
const int = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 10_000;
const str = (s: unknown, max: number) => typeof s === "string" && s.length <= max;
const KEYS = "asked,at,id,job,model,suggested,where";
/** One entry exactly as NORTH writes it, or null. */
function entryOf(x: unknown): AssistantEntry | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const e = x as Record<string, unknown>;
  if (Object.keys(e).sort().join(",") !== KEYS) return null;
  if (!str(e.id, 80) || !ID.test(e.id as string) || !str(e.at, 40) || !AT.test(e.at as string) || (e.job !== "sort" && e.job !== "reply")) return null;
  if (!int(e.asked) || !int(e.suggested) || !str(e.where, 120) || !str(e.model, 80)) return null;
  return { id: e.id as string, at: e.at as string, job: e.job, asked: e.asked as number, suggested: e.suggested as number, where: clean(e.where as string), model: clean(e.model as string) };
}
const MAX = 100;
const clean = (s: string) => s.replace(/[\u0000-\u001f|<>`]/g, " ").trim().slice(0, 120);

export function logEntry(log: readonly AssistantEntry[] | undefined, e: AssistantEntry): AssistantEntry[] {
  return [...(log ?? []), { ...e, where: clean(e.where) }].slice(-MAX);
}

const FENCE = "north-assistant-log";
export function logMarkdown(log: readonly AssistantEntry[], now: string): string {
  const rows = log.map((e) => `| ${e.at.slice(0, 16).replace("T", " ")} | ${e.job === "sort" ? "Sorted costs" : "Read a reply"} | ${clean(e.where)} | ${e.asked} | ${e.suggested} |`);
  return [
    "# NORTH · on-phone assistant log", "",
    `Saved ${now.slice(0, 16).replace("T", " ")} UTC · ${log.length} entr${log.length === 1 ? "y" : "ies"}. Notes of what the assistant did; no bank rows or reply text.`, "",
    "| When (UTC) | Job | Where | Asked | Suggested |", "|---|---|---|---|---|", ...rows, "",
    "To bring these back: NORTH → Workspace → On-phone assistant → Bring back from .md.", "",
    "```" + FENCE, JSON.stringify({ version: 1, entries: log }), "```", "",
  ].join("\n");
}

/** Read a .md copy back. Only the JSON block counts; each entry is checked, and ids already kept are skipped. */
export function readLogMarkdown(text: string, have: readonly AssistantEntry[] | undefined): { entries: AssistantEntry[]; added: number; error?: string } {
  const m = text.match(new RegExp("```" + FENCE + "\\s*\\n([\\s\\S]*?)\\n```"));
  if (!m) return { entries: [...(have ?? [])], added: 0, error: "This is not a NORTH assistant log (.md saved from NORTH)." };
  let data: unknown;
  try { data = JSON.parse(m[1]!); } catch { return { entries: [...(have ?? [])], added: 0, error: "The log in this file is damaged." }; }
  const d = data as { version?: unknown; entries?: unknown };
  const list = d && d.version === 1 && Array.isArray(d.entries) && d.entries.length <= MAX ? d.entries.map(entryOf) : null;
  if (!list || list.some((e) => !e)) return { entries: [...(have ?? [])], added: 0, error: "The log in this file is damaged." };
  const ids = new Set((have ?? []).map((e) => e.id));
  const fresh = (list as AssistantEntry[]).filter((e) => !ids.has(e.id));
  const entries = [...(have ?? []), ...fresh].sort((a, b) => a.at.localeCompare(b.at)).slice(-MAX);
  return { entries, added: fresh.length };
}
