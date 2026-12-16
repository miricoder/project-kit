import { spanDayOf, spanLastDay, spanTimes, statusOf, windowPlans, type PlanItem, type TimeWindow } from "@north/domain";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const md = (d: string) => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
const wd = (d: string) => WD[new Date(`${d}T12:00:00Z`).getUTCDay()]!;

/** "Mar 10 09:00 – Mar 15 18:00", or "Mar 10 – Mar 15" for whole days (slice 64). */
export function spanRange(w: TimeWindow): string {
  const t = spanTimes(w), last = spanLastDay(w);
  return t ? `${md(w.start.slice(0, 10))} ${t.start} – ${md(last)} ${t.end === "00:00" ? "24:00" : t.end}` : `${md(w.start.slice(0, 10))} – ${md(last)}`;
}

/**
 * A window over several days, shown on each day it covers (slice 64): which day of it this is, its name,
 * its range and plans done, and a strip of its days when it is a week or shorter. Tapping it opens it.
 */
export function SpanBanner({ w, date, items, onOpen }: { w: TimeWindow; date: string; items: PlanItem[]; onOpen: () => void }) {
  const d = spanDayOf(w, date), plans = windowPlans(w, items), done = plans.filter((i) => statusOf(i) === "done").length;
  const first = w.start.slice(0, 10);
  const days = d.of <= 7 ? Array.from({ length: d.of }, (_, k) => { const x = new Date(`${first}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); }) : [];
  return (
    <button type="button" className="span-banner" data-testid="span-banner" onClick={onOpen}
      aria-label={`${w.title}, day ${d.n} of ${d.of}, ${spanRange(w)}. Open window`}>
      <span className="span-tag">Day {d.n} of {d.of}</span>
      <b className="span-title">{w.title}</b>
      <span className="small muted">{spanRange(w)}{plans.length ? ` · ${done} of ${plans.length} plan${plans.length === 1 ? "" : "s"} done` : ""}</span>
      {days.length > 0 && <span className="span-days" aria-hidden="true">{days.map((x) => <span key={x} className={x === date ? "on" : ""}>{wd(x)}</span>)}</span>}
    </button>
  );
}
