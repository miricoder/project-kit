/**
 * Slice 91 (Task 2): the city time-zone bar on a window or a plan.
 *
 * When a window or plan names a city whose clock differs from this device's, NORTH asks once:
 * use that city's time, keep mine, or it is not a place. Once in a city's time, a badge shows both
 * clocks. Everything is worked out on the device; nothing is sent anywhere.
 */
import { convertStamp, deviceZone, zoneLine, type ItemZone, type PlanItem, type TimeWindow, type ZoneSuggestion } from "@north/domain";

export const homeZone = () => deviceZone();
/** Read a stored (device clock) stamp in the item's city clock, and back. */
export const toCity = (stamp: string, tz: ItemZone | undefined) => (tz ? convertStamp(stamp, homeZone(), tz.zone) : stamp);
export const toHome = (stamp: string, tz: ItemZone | undefined) => (tz ? convertStamp(stamp, tz.zone, homeZone()) : stamp);

export function ZoneBar({ suggestion, tz, start, end, what, onUse, onNo, onClear }: {
  suggestion: ZoneSuggestion | null; tz?: ItemZone; start?: string; end?: string; what: string;
  onUse: (z: ItemZone) => void; onNo: (city: string) => void; onClear: () => void;
}) {
  if (tz) return (
    <div className="tz-badge" data-testid="tz-badge" role="status">
      <span aria-hidden="true">🌐</span>
      <span className="grow">{start ? zoneLine(tz, homeZone(), start, end) : `${tz.city} time`}<span className="small muted"> · times here are {tz.city} time</span></span>
      <button type="button" className="btn ghost" onClick={onClear}>Use my time</button>
    </div>);
  if (!suggestion) return null;
  return (
    <div className="card callout tz-offer" role="status" data-testid="tz-offer">
      <span><strong>{suggestion.text}</strong> Use {suggestion.city} time for this {what}? Times you set here will be read as {suggestion.city} time, and reminders fire at the right moment.</span>
      <span className="controls">
        <button type="button" className="btn primary" onClick={() => onUse({ city: suggestion.city, zone: suggestion.zone })}>Use {suggestion.city} time</button>
        <button type="button" className="btn" onClick={() => onNo(suggestion.city)}>Keep my time</button>
        <button type="button" className="btn ghost" onClick={() => onNo(suggestion.city)}>Not a place</button>
      </span>
    </div>);
}

/** Use a city's time for a window: the times it was given are read as that city's clock. */
export function windowInZone(w: TimeWindow, z: ItemZone): TimeWindow {
  const start = toHome(w.start, z), end = toHome(w.end, z);
  return { ...w, tz: z, start, end, ...(w.level ? {} : { date: start.slice(0, 10) }) };
}
/** Use a city's time for a plan: its reminder and planned times are read as that city's clock. */
export function planInZone(i: PlanItem, z: ItemZone): PlanItem {
  const hm = (t?: string) => (t && i.due ? toHome(`${i.due}T${t}`, z).slice(11, 16) : t);
  return { ...i, tz: z, ...(i.remindAt ? { remindAt: toHome(i.remindAt, z) } : {}), ...(i.start ? { start: hm(i.start) } : {}), ...(i.time ? { time: hm(i.time) } : {}) };
}
/** A plan's own reminder and times in its city's clock, for showing and editing. */
export function planShown(i: PlanItem, tz: ItemZone | undefined): { remindAt?: string; start?: string; time?: string } {
  const hm = (t?: string) => (t && i.due && tz ? toCity(`${i.due}T${t}`, tz).slice(11, 16) : t);
  return { remindAt: i.remindAt && tz ? toCity(i.remindAt, tz) : i.remindAt, start: hm(i.start), time: hm(i.time) };
}
