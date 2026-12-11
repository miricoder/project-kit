/**
 * Adapter for the legacy "journey-v8" planner export (spec §11): a accounts, r rows, rate
 * profiles, trips, hist presence, blocks overrides. Field names follow the spec's description;
 * ASSUMED until checked locally against the owner's real export, which never enters the repo.
 * Legacy month indices 0..7 map to Dec 2026 .. Jul 2027. Output is a preview: nothing is
 * applied until the owner approves, and linked lodging is not recomputed until reconciliation.
 */
import { monthBounds } from "./plaindate.ts";
import { sniffImport } from "./imports.ts";
import type { Rule } from "./recurrence.ts";
import type { Presence } from "./schengen.ts";
import type { Trip } from "./travel.ts";

export const V8_BASE_MONTH = { year: 2026, month: 12 };
export interface LegacyPreview {
  opening: { checkingMinor: number; cashMinor: number; debtMinor: number };
  rules: Rule[]; trips: Trip[]; presence: Presence[];
  rates: Array<{ location: string; perDayMinor: number; sampleDays: number; estimated: boolean }>;
  scenarios: Array<{ name: string; dailyLivingMinor: number }>;
  notes: string[]; fingerprints: string[]; duplicates: number;
}
export type LegacyResult = { ok: true; preview: LegacyPreview } | { ok: false; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const cents = (v: unknown, what: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1e9) throw new Error(`${what}: not a valid amount`);
  return Math.round(v * 100);
};
const str = (v: unknown, what: string, max = 120): string => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new Error(`${what}: not valid text`);
  return v.replace(/[\u0000-\u001f<>]/g, " ").trim();
};
const date = (v: unknown, what: string): string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${what}: not a date`);
  return v;
};
function monthKeyFor(index: unknown): string {
  if (!Number.isInteger(index) || (index as number) < 0 || (index as number) > 7) throw new Error(`month index ${String(index)} outside 0..7`);
  const m0 = V8_BASE_MONTH.month - 1 + (index as number);
  return `${V8_BASE_MONTH.year + Math.floor(m0 / 12)}-${String((m0 % 12) + 1).padStart(2, "0")}`;
}
const arr = (v: unknown, what: string): unknown[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 5000) throw new Error(`${what}: expected a list`);
  return v;
};

export function importLegacyV8(bytes: Uint8Array, ctx: { importId: string; existing: { ruleIds: string[]; fingerprints: string[] } }): LegacyResult {
  const sniff = sniffImport(bytes, "legacy.json");
  if (!sniff.ok) return sniff;
  let doc: unknown;
  try { doc = JSON.parse(sniff.text); } catch { return { ok: false, reason: "Not valid JSON" }; }
  if (!isObj(doc) || doc.format !== "journey-v8") return { ok: false, reason: "Not a journey-v8 export" };
  const seen = new Set([...ctx.existing.ruleIds, ...ctx.existing.fingerprints]);
  let duplicates = 0;
  try {
    const a = isObj(doc.a) ? doc.a : {};
    const opening = { checkingMinor: cents(a.checking ?? 0, "checking"), cashMinor: cents(a.cash ?? 0, "cash"), debtMinor: cents(a.debt ?? 0, "debt") };
    const rules: Rule[] = [];
    for (const [i, raw] of arr(doc.r, "rows").entries()) {
      if (!isObj(raw)) throw new Error(`row ${i + 1}: not an object`);
      const id = `v8:rule:${str(raw.id, `row ${i + 1} id`, 60)}`;
      if (seen.has(id)) { duplicates++; continue; }
      const from = monthKeyFor(raw.from), to = monthKeyFor(raw.to ?? raw.from);
      const recurring = raw.rec === true;
      rules.push({
        id, name: str(raw.n, `row ${i + 1} name`), kind: "expense", amountMinor: cents(raw.amt, `row ${i + 1}`), currency: "USD", accountId: "chk",
        schedule: recurring ? { type: "monthly", day: 1 } : { type: "once", date: monthBounds(from)[0] },
        ...(recurring ? { effectiveFrom: monthBounds(from)[0], effectiveTo: monthBounds(to)[1] } : {}),
        certainty: "estimate", category: typeof raw.cat === "string" ? str(raw.cat, "category", 40) : "general",
        ...(raw.off === true ? { status: "paused" as const } : {}),
      });
    }
    const trips: Trip[] = [];
    for (const [i, raw] of arr(doc.trips, "trips").entries()) {
      if (!isObj(raw)) throw new Error(`trip ${i + 1}: not an object`);
      const id = `v8:trip:${str(raw.id, `trip ${i + 1} id`, 60)}`;
      if (seen.has(id)) { duplicates++; continue; }
      trips.push({
        id, name: str(raw.name, `trip ${i + 1} name`), status: "planned", optional: raw.optional === true, party: Number.isInteger(raw.party) ? (raw.party as number) : 1, currency: "USD",
        legs: arr(raw.legs, "legs").map((l, j) => { if (!isObj(l)) throw new Error("leg"); return { id: `${id}:leg:${j}`, date: date(l.d, "leg date"), fromZone: "unknown" as const, toZone: "unknown" as const, fareMinor: cents(l.fare ?? 0, "fare"), pricing: "quote" as const, label: `${str(l.from, "from", 40)}→${str(l.to, "to", 40)}` }; }),
        stays: arr(raw.stays, "stays").map((st, j) => { if (!isObj(st)) throw new Error("stay"); return { id: `${id}:stay:${j}`, city: str(st.city, "city", 60), zone: "unknown" as const, checkIn: date(st.in, "check-in"), checkOut: date(st.out, "check-out"), nightlyMinor: cents(st.night ?? 0, "nightly") }; }),
      });
    }
    const presence: Presence[] = arr(doc.hist, "hist").map((h, i) => {
      if (!isObj(h)) throw new Error(`hist ${i + 1}: not an object`);
      const zone = h.zone === "schengen" ? "schengen" : h.zone === "non-schengen" ? "non-schengen" : "unknown";
      const from = date(h.from, "hist from"), to = date(h.to, "hist to");
      return { id: `v8:hist:${from}:${to}:${String(h.zone)}`, from, to, zone, status: "actual", source: zone === "unknown" ? `v8 ${String(h.zone).slice(0, 20)} day (not counted until confirmed)` : "v8 history" };
    });
    const rates = arr(doc.rate, "rate").map((r) => { if (!isObj(r)) throw new Error("rate"); return { location: str(r.city, "rate city", 60), perDayMinor: cents(r.day, "rate"), sampleDays: Number.isInteger(r.n) ? (r.n as number) : 0, estimated: r.est !== false }; });
    const blocks = isObj(doc.blocks) && isObj(doc.blocks.scenario) ? doc.blocks.scenario : {};
    const scenarios = Object.entries(blocks).map(([name, v]) => ({ name: str(name, "scenario", 40), dailyLivingMinor: cents(isObj(v) ? v.living : undefined, `scenario ${name}`) }));
    return { ok: true, preview: {
      opening, rules, trips, presence, rates, scenarios, duplicates,
      fingerprints: [...rules.map((r) => r.id), ...trips.map((t) => t.id)],
      notes: [
        "Opening card debt is a liability, not a recurring charge.",
        "Linked lodging from stay dates is recomputed only after you approve the reconciliation; differences from V8 totals are reported, not hidden.",
        "Trip zones are unknown until you classify them; transit days are kept separate and not counted.",
        "Historical rates are V8 estimates, not independently audited.",
      ],
    } };
  } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : "Invalid journey-v8 export" }; }
}
