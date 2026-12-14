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
import { addDays, daysInMonth } from "./plaindate.ts";
import { mondayOf, type Priority, type Repeat } from "./plan.ts";

export interface QuickPlan {
  text: string;
  /** Day (YYYY-MM-DD); null means Later (no date); undefined means the day being viewed. */
  due?: string | null;
  start?: string;        // HH:MM planned start
  time?: string;         // HH:MM planned finish / deadline
  durationMin?: number;
  priority?: Priority;
  category?: string;
  /** "every day", "every weekday", "every week", "every month", "every mon" (slice 42). */
  repeat?: Repeat;
}

const pad = (n: number) => String(n).padStart(2, "0");
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LONG = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "dec", "december", "sept" → 1..12, or 0. */
function month(t: string): number {
  if (t.length < 3) return 0;
  const i = MONTHS.findIndex((m) => m.startsWith(t.replace(/\.$/, "")) || (t === "sept" && m === "september"));
  return i + 1;
}
/** A day number "20", "20th", "1st," → 1..31, or 0. */
function dayNum(t: string): number {
  const m = /^(\d{1,2})(?:st|nd|rd|th)?,?$/.exec(t);
  return m && +m[1]! >= 1 && +m[1]! <= 31 ? +m[1]! : 0;
}
/** A date in the given month and day: this year, or next year once it has passed. Null when the day does not exist. */
function dateOf(today: string, mo: number, d: number, y?: number): string | null {
  const ty = +today.slice(0, 4);
  let year = y ?? ty;
  if (d > daysInMonth(year, mo)) return null;
  let iso = `${year}-${pad(mo)}-${pad(d)}`;
  if (y === undefined && iso < today) { year++; if (d > daysInMonth(year, mo)) return null; iso = `${year}-${pad(mo)}-${pad(d)}`; }
  return iso;
}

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

/** A plan can be long: at least 1,200 characters (owner request 2026-12-13). */
export const PLAN_MAX = 2000;

export function parseQuickAdd(input: string, today: string): QuickPlan {
  const out: QuickPlan = { text: "" };
  const words: string[] = [];
  // Line breaks are kept (a plan can be a long note); other whitespace collapses to one space.
  const toks = input.trim().replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").split(/ |(\n)/).filter(Boolean);
  const weekday = new Date(`${today}T12:00`).getDay();
  for (let k = 0; k < toks.length; k++) {
    const raw = toks[k]!, t = raw.toLowerCase();
    if (raw === "\n") { words.push(raw); continue; }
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
    // Explicit dates (slice 42): 2027-01-05, 12/20, 12/20/2027, dec 20, 20 dec, december 20th.
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { const [y, mo, d] = t.split("-").map(Number); const iso = mo! >= 1 && mo! <= 12 ? dateOf(today, mo!, d!, y) : null; if (iso) { out.due = iso; continue; } }
    const sl = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(t);
    if (sl && +sl[1]! >= 1 && +sl[1]! <= 12) { const iso = dateOf(today, +sl[1]!, +sl[2]!, sl[3] ? (sl[3].length === 2 ? 2000 + +sl[3] : +sl[3]) : undefined); if (iso) { out.due = iso; continue; } }
    const mo = month(t);
    if (mo && toks[k + 1] && dayNum(toks[k + 1]!.toLowerCase())) { const iso = dateOf(today, mo, dayNum(toks[k + 1]!.toLowerCase())); if (iso) { out.due = iso; k++; continue; } }
    if (dayNum(t) && toks[k + 1] && month(toks[k + 1]!.toLowerCase())) { const iso = dateOf(today, month(toks[k + 1]!.toLowerCase()), dayNum(t)); if (iso) { out.due = iso; k++; continue; } }
    // Repeats: every day / weekday / week / month / mon.
    if (t === "every" && toks[k + 1]) {
      const nx = toks[k + 1]!.toLowerCase(), wd = DAYS.indexOf(nx.slice(0, 3));
      const rep: Repeat | null = nx === "day" ? "daily" : nx === "weekday" || nx === "weekdays" ? "weekdays" : nx === "week" ? "weekly" : nx === "month" ? "monthly"
        : wd >= 0 && (nx.length === 3 || LONG[wd]!.startsWith(nx)) ? "weekly" : null;
      if (rep) { out.repeat = rep; if (wd >= 0 && rep === "weekly" && nx !== "week") out.due = addDays(today, (wd - weekday + 7) % 7); k++; continue; }
    }
    // "next week" (Monday of next week) and "next monday".
    if (t === "next" && toks[k + 1]?.toLowerCase() === "week") { out.due = addDays(mondayOf(today), 7); k++; continue; }
    if (t === "next" && toks[k + 1]) { const nx = toks[k + 1]!.toLowerCase(), wd = DAYS.indexOf(nx.slice(0, 3)); if (wd >= 0 && (nx.length === 3 || LONG[wd]!.startsWith(nx))) { out.due = addDays(today, ((wd - weekday + 7) % 7) || 7); k++; continue; } }
    // Days.
    if (t === "today" || t === "tod") { out.due = today; continue; }
    if (t === "tomorrow" || t === "tmr" || t === "tmrw") { out.due = addDays(today, 1); continue; }
    if (t === "later" || t === "someday") { out.due = null; continue; }
    const di = DAYS.indexOf(t.slice(0, 3));
    if (di >= 0 && (t.length === 3 || LONG[di]!.startsWith(t))) { out.due = addDays(today, ((di - weekday + 7) % 7) || 7); continue; }
    words.push(raw);
  }
  out.text = words.join(" ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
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
