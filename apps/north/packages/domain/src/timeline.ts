/**
 * Plan timeline (slice 38): one board seen across a day, a week, a month or a year.
 * Pure projection of the existing plans: nothing is stored, so nothing old can break.
 */
import { addDays, daysInMonth, parts } from "./plaindate.ts";
import { mondayOf, sortPlans, type PlanItem } from "./plan.ts";

export type TimelineScale = "day" | "week" | "month" | "year";
export const SCALES: Array<{ id: TimelineScale; label: string }> = [
  { id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }, { id: "year", label: "Year" },
];

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** First and last day the scale shows around `anchor`. */
export function timelineRange(scale: TimelineScale, anchor: string): { from: string; to: string } {
  const [y, m] = parts(anchor);
  if (scale === "day") return { from: anchor, to: anchor };
  if (scale === "week") { const from = mondayOf(anchor); return { from, to: addDays(from, 6) }; }
  if (scale === "month") return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(daysInMonth(y, m))}` };
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

/** Move the anchor one step back (-1) or forward (+1). Month and year steps keep the day inside the month. */
export function shiftAnchor(scale: TimelineScale, anchor: string, dir: -1 | 1): string {
  if (scale === "day") return addDays(anchor, dir);
  if (scale === "week") return addDays(anchor, 7 * dir);
  const [y, m, d] = parts(anchor);
  if (scale === "year") return `${y + dir}-${pad(m)}-${pad(Math.min(d, daysInMonth(y + dir, m)))}`;
  const mm = m + dir, ny = mm < 1 ? y - 1 : mm > 12 ? y + 1 : y, nm = ((mm + 11) % 12) + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(d, daysInMonth(ny, nm)))}`;
}

export function timelineLabel(scale: TimelineScale, anchor: string): string {
  const [y, m, d] = parts(anchor);
  if (scale === "year") return String(y);
  if (scale === "month") return `${MONTHS[m - 1]} ${y}`;
  if (scale === "week") { const r = timelineRange("week", anchor), [, fm, fd] = parts(r.from), [, tm, td] = parts(r.to); return `${MONTHS[fm - 1]!.slice(0, 3)} ${fd} – ${fm === tm ? "" : MONTHS[tm - 1]!.slice(0, 3) + " "}${td}`; }
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export interface TimelineBucket { key: string; label: string; from: string; to: string; items: PlanItem[] }

/** Plans in view, grouped: by day for day/week/month, by month for year. Undated plans are returned apart. */
export function timelineBuckets(items: readonly PlanItem[], scale: TimelineScale, anchor: string): { buckets: TimelineBucket[]; undated: PlanItem[] } {
  const { from, to } = timelineRange(scale, anchor);
  const live = items.filter((i) => !i.dropped);
  const undated = sortPlans(live.filter((i) => !i.due));
  const buckets: TimelineBucket[] = [];
  if (scale === "year") {
    const y = from.slice(0, 4);
    for (let m = 1; m <= 12; m++) {
      const r = timelineRange("month", `${y}-${pad(m)}-01`);
      buckets.push({ key: `${y}-${pad(m)}`, label: MONTHS[m - 1]!, ...r, items: sortByDay(live.filter((i) => i.due && i.due >= r.from && i.due <= r.to)) });
    }
  } else {
    for (let d = from; d <= to; d = addDays(d, 1)) buckets.push({ key: d, label: d, from: d, to: d, items: sortPlans(live.filter((i) => i.due === d)) });
  }
  return { buckets, undated };
}

function sortByDay(list: PlanItem[]): PlanItem[] {
  return [...list].sort((a, b) => a.due!.localeCompare(b.due!) || (a.time ?? "99").localeCompare(b.time ?? "99"));
}
