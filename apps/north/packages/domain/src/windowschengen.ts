/**
 * Slice 74: Schengen days for a window. Its "Where" says the country (the owner can correct it); with the
 * other stays NORTH knows (trips, presence, other windows) the 90-in-180 rule gives the days free on its
 * first day, what it uses, and what is left after it. A planning aid, not legal advice.
 */
import { windowDays } from "./budget.ts";
import { addDays, diffDays } from "./plaindate.ts";
import { DISCLAIMER, LIMIT, presenceSet, usedOn, WINDOW, type Presence, type Zone } from "./schengen.ts";
import type { TimeWindow } from "./windows.ts";

const SCHENGEN = ["austria", "belgium", "bulgaria", "croatia", "czechia", "czech republic", "denmark", "estonia", "finland", "france", "germany", "greece",
  "hungary", "iceland", "italy", "latvia", "liechtenstein", "lithuania", "luxembourg", "malta", "netherlands", "the netherlands", "norway", "poland",
  "portugal", "romania", "slovakia", "slovenia", "spain", "sweden", "switzerland"];
const OUTSIDE = ["united kingdom", "uk", "england", "scotland", "wales", "northern ireland", "ireland", "cyprus", "united states", "usa", "us", "canada",
  "mexico", "turkey", "türkiye", "albania", "serbia", "montenegro", "bosnia and herzegovina", "north macedonia", "ukraine", "moldova", "georgia",
  "morocco", "egypt", "united arab emirates", "uae", "japan", "china", "india", "australia", "new zealand", "brazil", "south africa", "thailand", "singapore"];
/** Slice 136: the countries a stay can be given, by name (no short forms), with the zone each is in. */
export const COUNTRY_ZONES: ReadonlyArray<{ name: string; zone: Zone }> = [
  ...SCHENGEN.filter((c) => !["czech republic", "the netherlands"].includes(c)).map((c) => ({ name: c, zone: "schengen" as Zone })),
  ...OUTSIDE.filter((c) => !["uk", "england", "scotland", "wales", "northern ireland", "usa", "us", "türkiye", "uae"].includes(c)).map((c) => ({ name: c, zone: "non-schengen" as Zone })),
].map((c) => ({ ...c, name: c.name.replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/ And /g, " and ") })).sort((a, b) => a.name.localeCompare(b.name));
/** Schengen cities people often write without a country. */
const CITIES: Record<string, Zone> = { berlin: "schengen", paris: "schengen", barcelona: "schengen", madrid: "schengen", rome: "schengen", amsterdam: "schengen",
  vienna: "schengen", lisbon: "schengen", prague: "schengen", munich: "schengen", milan: "schengen", copenhagen: "schengen", stockholm: "schengen",
  london: "non-schengen", glasgow: "non-schengen", edinburgh: "non-schengen", manchester: "non-schengen", dublin: "non-schengen", "new york": "non-schengen" };

/** The zone a window's "Where" names: its last comma part as a country, else a known city; unknown otherwise. */
export function whereZone(where: string | undefined): Zone {
  const parts = (where ?? "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return "unknown";
  const country = parts.at(-1)!;
  if (SCHENGEN.includes(country)) return "schengen";
  if (OUTSIDE.includes(country)) return "non-schengen";
  return CITIES[parts[0]!] ?? "unknown";
}
export const windowZone = (w: Pick<TimeWindow, "where" | "zone">): Zone => w.zone ?? whereZone(w.where);

/** Each several-day window with a place, as a stay. */
export function windowPresence(windows: readonly TimeWindow[], today: string): Presence[] {
  return windows.filter((w) => w.level === "span" && (w.where?.trim() || w.zone)).map((w) => {
    const d = windowDays(w);
    return { from: d[0]!, to: d.at(-1)!, zone: windowZone(w), status: d[0]! <= today ? "actual" as const : "proposed" as const, source: `window:${w.id}` };
  });
}

export interface WindowSchengen {
  zone: Zone; first: string; last: string; days: number;
  /** Days free on the first day, before this window. */
  freeOnFirst: number;
  /** Days this window counts. */
  uses: number;
  /** Days left on its last day, with it. */
  leftAfter: number;
  /** First day it goes over 90, if it does. */
  overOn?: string;
  /** Schengen stays in the 180 days up to its last day: days counted in that window. */
  around: Array<{ from: string; to: string; days: number; source?: string }>;
  disclaimer: string;
}

export function windowSchengen(w: TimeWindow, others: readonly Presence[]): WindowSchengen {
  const d = windowDays(w), first = d[0]!, last = d.at(-1)!, zone = windowZone(w);
  const rest = others.filter((p) => p.source !== `window:${w.id}`);
  const before = presenceSet(rest);
  const freeOnFirst = Math.max(0, LIMIT - usedOn(before, addDays(first, -1)));
  const mine: Presence = { from: first, to: last, zone, status: "proposed", source: `window:${w.id}` };
  const all = presenceSet([...rest, mine]);
  let overOn: string | undefined;
  if (zone === "schengen") for (const day of d) if (usedOn(all, day) > LIMIT) { overOn = day; break; }
  const from = addDays(last, -(WINDOW - 1));
  const around = [...rest, ...(zone === "schengen" ? [mine] : [])].filter((p) => p.zone === "schengen" && p.to >= from && p.from <= last)
    .map((p) => { const a = p.from < from ? from : p.from, b = p.to > last ? last : p.to; return { from: p.from, to: p.to, days: diffDays(b, a) + 1, ...(p.source ? { source: p.source } : {}) }; })
    .sort((a, b) => a.from.localeCompare(b.from));
  return { zone, first, last, days: d.length, freeOnFirst, uses: zone === "schengen" ? d.length : 0, leftAfter: Math.max(0, LIMIT - usedOn(all, last)), ...(overOn ? { overOn } : {}), around, disclaimer: DISCLAIMER };
}
