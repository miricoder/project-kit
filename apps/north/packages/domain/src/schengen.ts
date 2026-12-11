import { addDays, eachDay, epochDay, fromEpochDay } from "./plaindate.ts";

/** Rolling 90/180 short-stay rule (Reg. (EU) 2016/399 art. 6). Planning aid only. */
export const RULE_VERSION = "schengen-90-180@2016/399";
export const LIMIT = 90;
export const WINDOW = 180;
export const DISCLAIMER = "Planning aid, not legal advice. Verify with the official EU short-stay calculator.";

export type Zone = "schengen" | "non-schengen" | "unknown";
export interface Presence { from: string; to: string; zone: Zone; status: "actual" | "proposed"; source?: string; id?: string }
export interface Flag { kind: "unknown-eligibility" | "overlap" | "over-limit" | "inverted-range"; from: string; to: string; detail: string }

/** Distinct Schengen presence days (entry and exit days both count). */
export function presenceSet(presence: readonly Presence[]): Set<number> {
  const s = new Set<number>();
  for (const p of presence) {
    if (p.zone !== "schengen" || p.from > p.to) continue;
    for (let z = epochDay(p.from), e = epochDay(p.to); z <= e; z++) s.add(z);
  }
  return s;
}

export function usedOn(days: Set<number>, date: string): number {
  const d = epochDay(date);
  let n = 0;
  for (let z = d - (WINDOW - 1); z <= d; z++) if (days.has(z)) n++;
  return n;
}

/** Days still available when evaluated on `date` (window ending that day). */
export const remainingDays = (presence: readonly Presence[], date: string): number =>
  Math.max(0, LIMIT - usedOn(presenceSet(presence), date));

/** Longest continuous stay starting on `entry` that never exceeds 90 in any 180-day window. */
export function maxStay(presence: readonly Presence[], entry: string): number {
  const days = presenceSet(presence);
  let k = 0;
  while (k < LIMIT) {
    const day = epochDay(entry) + k;
    days.add(day);
    if (usedOn(days, fromEpochDay(day)) > LIMIT) break;
    k++;
  }
  return k;
}

export function earliestEntry(presence: readonly Presence[], from: string, stayDays: number, horizonDays = 400): string | null {
  for (let i = 0; i <= horizonDays; i++) { const d = addDays(from, i); if (maxStay(presence, d) >= stayDays) return d; }
  return null;
}

export interface SchengenReport {
  ruleVersion: string; presenceDays: number; unknownDays: number;
  perDay: Array<{ date: string; used: number; remaining: number }>; flags: Flag[]; disclaimer: string;
}

export function schengen(presence: readonly Presence[], range: { from: string; to: string }): SchengenReport {
  const flags: Flag[] = [];
  const valid = presence.filter((p) => {
    if (p.from > p.to) { flags.push({ kind: "inverted-range", from: p.from, to: p.to, detail: "exit before entry" }); return false; }
    return true;
  });
  const unknown = new Set<number>();
  for (const p of valid.filter((x) => x.zone === "unknown")) {
    flags.push({ kind: "unknown-eligibility", from: p.from, to: p.to, detail: "zone not known; not counted — confirm and recalculate" });
    for (const d of eachDay(p.from, p.to)) unknown.add(epochDay(d));
  }
  const sch = valid.filter((x) => x.zone === "schengen").sort((a, b) => (a.from < b.from ? -1 : 1));
  // Legs and stays of one trip share dates by design; only overlaps between sources are suspicious.
  for (let i = 1; i < sch.length; i++) if (sch[i]!.from <= sch[i - 1]!.to && (sch[i]!.source === undefined || sch[i]!.source !== sch[i - 1]!.source))
    flags.push({ kind: "overlap", from: sch[i]!.from, to: sch[i - 1]!.to, detail: "overlapping stays counted once" });
  const days = presenceSet(valid);
  const perDay = eachDay(range.from, range.to).filter((d) => days.has(epochDay(d))).map((date) => {
    const used = usedOn(days, date);
    if (used > LIMIT) flags.push({ kind: "over-limit", from: date, to: date, detail: `${used} days in window` });
    return { date, used, remaining: Math.max(0, LIMIT - used) };
  });
  return { ruleVersion: RULE_VERSION, presenceDays: days.size, unknownDays: unknown.size, perDay, flags, disclaimer: DISCLAIMER };
}
