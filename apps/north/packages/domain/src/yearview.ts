/**
 * Slice 132 (PBI 39.2 and 39.3, deck slides 15 and 23; owner-approved 2026-12-28: "Both, past solid and ahead faded"):
 * your year, month by month. Everyday spending, bills and trips are kept apart, so a trip never looks like a bad month.
 * The past is what was spent (and the bills and plans NORTH counted); ahead is the same forecast from bills, income and
 * planned trips. One source: the Compass money story's spendItems, so every figure agrees with the rest of Money.
 */
import { diffDays, monthBounds, monthKey } from "./plaindate.ts";
import { spendItems, type MoneyInput, type SpendItem } from "./moneystory.ts";
import type { Trip } from "./travel.ts";

export type YearPart = "everyday" | "bills" | "trips";
export interface YearGroup { name: string; part: YearPart; amountMinor: number }
export interface YearMonth {
  key: string; from: string; to: string; kind: "past" | "now" | "ahead";
  everydayMinor: number; billsMinor: number; tripsMinor: number; incomeMinor: number;
  /** Every group in the month, largest first. */
  groups: YearGroup[];
  /** Before your first record: nothing is guessed for it. */
  empty?: true;
  /** The everyday or bill group that grew most since the month before. */
  biggestChange?: { name: string; deltaMinor: number };
}
export interface YearTrip { name: string; from?: string; to?: string; days?: number; totalMinor: number; perDayMinor?: number; ahead: boolean }
export interface YearView { months: YearMonth[]; past: { inMinor: number; outMinor: number; netMinor: number; tripsMinor: number }; trips: YearTrip[] }

export const partOf = (i: Pick<SpendItem, "cls">): YearPart => (i.cls === "Day-to-day" ? "everyday" : i.cls === "Trips & events" ? "trips" : "bills");

const shiftMonth = (key: string, n: number): string => {
  const y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12 + 1;
  return `${yy}-${String(mm).padStart(2, "0")}`;
};

/** The first and last day of a trip, from its flights and stays. */
export function tripSpan(t: Trip): { from: string; to: string } | null {
  const days = [...t.legs.map((l) => l.date), ...t.stays.flatMap((s) => [s.checkIn, s.checkOut])].filter(Boolean).sort();
  return days.length ? { from: days[0]!, to: days[days.length - 1]! } : null;
}

/**
 * The last `back` months up to this one, and `ahead` months after it. Optional costs are left out (never counted).
 * The past starts at your first record (the earliest real transaction): bills are not guessed back before it.
 */
/** Slice 144: the first day NORTH has a record for (the earliest real transaction), or today. Both year views start here. */
export function recordsSince(input: Pick<MoneyInput, "transactions" | "today">): string {
  return input.transactions.filter((t) => t.status !== "projected").reduce((m, t) => (t.date < m ? t.date : m), input.today);
}

export function yearView(input: MoneyInput, trips: readonly Trip[], back = 12, ahead = 6): YearView {
  const now = monthKey(input.today);
  const since = recordsSince(input);
  const months: YearMonth[] = [];
  let prev: Map<string, number> | null = null;
  const tripTotals = new Map<string, { amountMinor: number; ahead: boolean }>();
  for (let i = -(back - 1); i <= ahead; i++) {
    const key = shiftMonth(now, i);
    const [from, to] = monthBounds(key);
    const start = from < since ? since : from;
    const empty = start > to;
    const { items, incomeMinor } = empty ? { items: [], incomeMinor: 0 } : spendItems(input, start, to);
    const counted = items.filter((x) => !x.optional);
    const byGroup = new Map<string, YearGroup>();
    for (const x of counted) {
      const part = partOf(x);
      const g = byGroup.get(`${part}:${x.group}`) ?? { name: x.group, part, amountMinor: 0 };
      g.amountMinor += x.amountMinor;
      byGroup.set(`${part}:${x.group}`, g);
    }
    const groups = [...byGroup.values()].sort((a, b) => b.amountMinor - a.amountMinor);
    const sum = (p: YearPart) => groups.filter((g) => g.part === p).reduce((s, g) => s + g.amountMinor, 0);
    const kind = i < 0 ? "past" : i === 0 ? "now" : "ahead";
    const cur = new Map(groups.filter((g) => g.part !== "trips").map((g) => [g.name, g.amountMinor]));
    let biggestChange: YearMonth["biggestChange"];
    if (prev) for (const [name, v] of cur) {
      const d = v - (prev.get(name) ?? 0);
      if (d > 0 && prev.has(name) && name !== "Daily living" && (!biggestChange || d > biggestChange.deltaMinor)) biggestChange = { name, deltaMinor: d };
    }
    prev = cur;
    for (const g of groups.filter((x) => x.part === "trips")) {
      const t = tripTotals.get(g.name) ?? { amountMinor: 0, ahead: kind === "ahead" };
      t.amountMinor += g.amountMinor; if (kind !== "ahead") t.ahead = false;
      tripTotals.set(g.name, t);
    }
    months.push({ key, from, to, kind, everydayMinor: sum("everyday"), billsMinor: sum("bills"), tripsMinor: sum("trips"), incomeMinor, groups, ...(empty ? { empty: true as const } : {}), ...(biggestChange ? { biggestChange } : {}) });
  }
  const pastMonths = months.filter((m) => m.kind !== "ahead");
  const inMinor = pastMonths.reduce((s, m) => s + m.incomeMinor, 0);
  const outMinor = pastMonths.reduce((s, m) => s + m.everydayMinor + m.billsMinor + m.tripsMinor, 0);
  const tripsMinor = pastMonths.reduce((s, m) => s + m.tripsMinor, 0);
  const yearTrips: YearTrip[] = [...tripTotals].map(([name, t]) => {
    const trip = trips.find((x) => x.name === name && x.status !== "cancelled");
    const span = trip ? tripSpan(trip) : null;
    const days = span ? diffDays(span.to, span.from) + 1 : undefined;
    return { name, totalMinor: t.amountMinor, ahead: t.ahead, ...(span ? { from: span.from, to: span.to } : {}),
      ...(days ? { days, perDayMinor: Math.round(t.amountMinor / days) } : {}) };
  }).sort((a, b) => (a.from ?? "9999").localeCompare(b.from ?? "9999") || a.name.localeCompare(b.name));
  return { months, past: { inMinor, outMinor, netMinor: inMinor - outMinor, tripsMinor }, trips: yearTrips };
}

