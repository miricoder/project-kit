/**
 * Quick add (slice 41): one line becomes a plan. Everything except the words is optional:
 *
 *   "Call bank 10:30 30m !high #money tomorrow"
 *   "Gym 7-8am fri"            planned 07:00–08:00 on Friday
 *   "Pay rent by 17:00 !"       deadline 17:00, high priority
 *   "Renew passport later"     no date (Later)
 *
 * Pure: the caller passes today's date. Unrecognised words stay in the text.
 */
import { addDays } from "./plaindate.ts";
import type { Priority } from "./plan.ts";

export interface QuickPlan {
  text: string;
  /** Day (YYYY-MM-DD); null means Later (no date); undefined means the day being viewed. */
  due?: string | null;
  start?: string;        // HH:MM planned start
  time?: string;         // HH:MM planned finish / deadline
  durationMin?: number;
  priority?: Priority;
  category?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LONG = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "7", "7am", "7:30", "19:30", "7.30pm" → "HH:MM", or null. `ampm` inherits a meridiem from a range end ("7-8am"). */
function clock(s: string, ampm?: string): string | null {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i.exec(s);
  if (!m) return null;
  let h = +m[1]!; const min = m[2] ? +m[2] : 0;
  const mer = (m[3] ?? ampm ?? "").toLowerCase();
  if (min > 59 || h > 23) return null;
  if (mer) { if (h < 1 || h > 12) return null; if (mer === "pm" && h < 12) h += 12; if (mer === "am" && h === 12) h = 0; }
  else if (!m[2]) return null;   // a bare "7" is a word, not a time
  return `${pad(h)}:${pad(min)}`;
}

export function parseQuickAdd(input: string, today: string): QuickPlan {
  const out: QuickPlan = { text: "" };
  const words: string[] = [];
  const toks = input.trim().split(/\s+/).filter(Boolean);
  const weekday = new Date(`${today}T12:00`).getDay();
  for (let k = 0; k < toks.length; k++) {
    const raw = toks[k]!, t = raw.toLowerCase();
    // Priority: !high !med !low, or ! / !! for high.
    const pr = /^!(high|h|medium|med|m|low|l|!?)$/.exec(t);
    if (pr) { const v = pr[1]!; out.priority = v.startsWith("l") ? "low" : v.startsWith("m") ? "medium" : "high"; continue; }
    // Category: #money
    if (/^#[\p{L}\p{N}_-]{1,30}$/u.test(raw)) { out.category = raw.slice(1); continue; }
    // Duration: 30m, 45min, 1h, 1h30, 1.5h, 90mins
    const du = /^(\d+(?:\.\d+)?)(h|hr|hrs|hours?)(\d{1,2})?$|^(\d+)(m|min|mins|minutes?)$/.exec(t);
    if (du) { out.durationMin = du[4] ? +du[4] : Math.round(+du[1]! * 60 + (du[3] ? +du[3] : 0)); continue; }
    // Deadline: "by 17:00" / "by 5pm"
    if (t === "by" && toks[k + 1] && clock(toks[k + 1]!)) { out.time = clock(toks[k + 1]!)!; k++; continue; }
    // Range: 7-8am, 10:00-11:30, 9am-12pm
    const rg = /^([\d:.]+(?:am|pm)?)[-–]([\d:.]+(am|pm)?)$/i.exec(t);
    if (rg) {
      const end = clock(rg[2]!), start = clock(rg[1]!) ?? clock(rg[1]!, rg[3]);
      if (start && end) { out.start = start; out.time = end; continue; }
    }
    // Single time: planned start.
    const c = clock(t);
    if (c && !out.start) { out.start = c; continue; }
    // Days.
    if (t === "today" || t === "tod") { out.due = today; continue; }
    if (t === "tomorrow" || t === "tmr" || t === "tmrw") { out.due = addDays(today, 1); continue; }
    if (t === "later" || t === "someday") { out.due = null; continue; }
    const di = DAYS.indexOf(t.slice(0, 3));
    if (di >= 0 && (t.length === 3 || LONG[di]!.startsWith(t))) { out.due = addDays(today, ((di - weekday + 7) % 7) || 7); continue; }
    words.push(raw);
  }
  out.text = words.join(" ");
  if (out.start && out.durationMin && !out.time) {
    const m = +out.start.slice(0, 2) * 60 + +out.start.slice(3) + out.durationMin;
    if (m < 24 * 60) out.time = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }
  if (out.start && out.time && !out.durationMin) {
    const d = (+out.time.slice(0, 2) * 60 + +out.time.slice(3)) - (+out.start.slice(0, 2) * 60 + +out.start.slice(3));
    if (d > 0) out.durationMin = d;
  }
  return out;
}
