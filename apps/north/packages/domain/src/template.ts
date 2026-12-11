/**
 * The NORTH import template: one CSV that can carry a whole plan — accounts with opening
 * balances, transactions, recurring rules, trips (flights and stays) and past Schengen stays.
 * Designed so an assistant such as ChatGPT can produce it; every row is validated, bad rows are
 * quarantined with a reason, and ids are deterministic so re-importing adds nothing.
 */
import { parseAmount } from "./money.ts";
import { parts } from "./plaindate.ts";
import { decide, describeItem, pricedItems, reconcile, type Decision } from "./reconcile.ts";
import { cleanPayee, commitImport, fnv64, previewImport, type Candidate, type ImportPreview } from "./imports.ts";
import type { Account, AccountKind, Transaction } from "./ledger.ts";
import type { Rule, Schedule } from "./recurrence.ts";
import type { Presence, Zone } from "./schengen.ts";
import type { Trip } from "./travel.ts";

export const NORTH_TEMPLATE_COLUMNS = ["type", "date", "end_date", "description", "amount", "account", "account_kind", "category", "frequency", "trip", "zone", "optional", "reserve"] as const;
export const NORTH_TEMPLATE_HEADER = NORTH_TEMPLATE_COLUMNS.join(",");
const TYPES = ["account", "transaction", "recurring", "flight", "stay", "schengen"] as const;
const KINDS: AccountKind[] = ["checking", "cash", "card", "savings"];

export interface TemplateState { accounts: Account[]; transactions: Transaction[]; rules: Rule[]; trips: Trip[]; presence: Presence[] }
/**
 * A warning on an imported row. Reconciliation warnings name the payment (`ruleId`) and the stays
 * or flights involved (`itemIds`, shown as `related` rows), and offer the decisions that resolve them.
 */
export interface TemplateWarning {
  row: number; reason: string; kind?: "travel-cost" | "double-count" | "possible-link"; ruleId?: string;
  itemIds?: string[]; related?: number[]; actions?: Array<{ id: "same" | "both" | "cost-only"; label: string }>;
}

export interface TemplateResult {
  accounts: Account[]; openings: Transaction[]; transactions: ImportPreview; rules: Rule[]; trips: Trip[]; presence: Presence[];
  quarantined: Array<{ row: number; reason: string }>;
  /** Imported, but probably not what the owner meant (e.g. travel entered only as money). */
  warnings: TemplateWarning[];
  counts: { accounts: number; transactions: number; rules: number; recurring: number; oneTime: number; trips: number; flights: number; stays: number; presence: number; duplicates: number };
}

/** Column names compare without case, spaces, underscores or a bracketed unit: "Amount (USD)" = "amount", "End Date" = "end_date". */
const normCol = (h: string) => h.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z]/g, "");

export function isNorthTemplate(rows: string[][]): boolean {
  const h = (rows[0] ?? []).map(normCol);
  return h.includes("type") && h.includes("description") && h.includes("amount") && rows.slice(1).some((r) => TYPES.includes((r[h.indexOf("type")] ?? "").trim().toLowerCase() as never));
}

/** Everything an earlier NORTH template import created, removed so an updated file can replace it. Hand-entered records stay. */
export function pruneTemplateData<T extends TemplateState>(state: T): T {
  const fromTemplate = (id?: string) => Boolean(id?.startsWith("tpl:"));
  return {
    ...state,
    rules: state.rules.filter((r) => !fromTemplate(r.id)),
    trips: state.trips.filter((t) => !fromTemplate(t.id)),
    presence: state.presence.filter((p) => !fromTemplate(p.id)),
    transactions: state.transactions.filter((t) => !fromTemplate(t.importId)),
  };
}
export const hasTemplateData = (state: TemplateState): boolean =>
  state.rules.some((r) => r.id.startsWith("tpl:")) || state.trips.some((t) => t.id.startsWith("tpl:")) || state.transactions.some((t) => t.importId?.startsWith("tpl:"));

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x";
function isoDate(v: string, what: string): string {
  const t = v.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) throw new Error(`${what} must be YYYY-MM-DD (got "${t.slice(0, 20)}")`);
  parts(t);
  return t;
}
function money(v: string, what: string): number {
  try { return parseAmount(v.replace(/[$€£\s]/g, ""), "USD").minor; } catch { throw new Error(`${what} is not an amount (got "${v.slice(0, 20)}")`); }
}
function text(v: string, what: string): string {
  const c = cleanPayee(v);
  if (c.error) throw new Error(`${what}: ${c.error}`);
  if (!c.payee) throw new Error(`${what} is required`);
  return c.payee;
}
function schedule(freq: string, first: string): Schedule {
  const f = freq.trim().toLowerCase().replace(/_/g, " ");
  if (f === "monthly") return { type: "monthly", day: Number(first.slice(8, 10)) };
  if (f === "weekly") return { type: "every-n-days", anchor: first, interval: 7 };
  if (f === "biweekly" || f === "every 2 weeks") return { type: "every-n-days", anchor: first, interval: 14 };
  if (f === "once" || f === "") return { type: "once", date: first };
  const n = /^every (\d{1,3}) days$/.exec(f);
  if (n && Number(n[1]) >= 1) return { type: "every-n-days", anchor: first, interval: Number(n[1]) };
  throw new Error(`frequency "${freq.slice(0, 30)}" is not one of monthly, weekly, biweekly, once, every N days`);
}
const zoneOf = (v: string): Zone => { const z = v.trim().toLowerCase(); return z === "schengen" ? "schengen" : z === "non-schengen" || z === "non schengen" ? "non-schengen" : "unknown"; };
const yes = (v: string) => /^(yes|y|true|1)$/i.test(v.trim());
const TRAVEL_LIKE = /travel|lodging|flight|hotel|trip|stay|nights?|→|[A-Z]{3}\s*[–—-]\s*[A-Z]{3}/i;

/**
 * `decisions` are the owner's reconciliation choices made in the preview, keyed by payment rule id
 * (ids are deterministic, so they survive edits to other rows); they are stored on the imported rules.
 */
export function parseNorthTemplate(rows: string[][], importIdIn: string, state: TemplateState, decisions: Readonly<Record<string, Decision>> = {}): TemplateResult {
  const importId = importIdIn.startsWith("tpl:") ? importIdIn : `tpl:${importIdIn}`;   // marks everything this import creates
  const header = (rows[0] ?? []).map(normCol);
  const get = (r: string[], c: (typeof NORTH_TEMPLATE_COLUMNS)[number]) => { const i = header.indexOf(normCol(c)); return i >= 0 ? (r[i] ?? "").trim() : ""; };
  const out: TemplateResult = { accounts: [], openings: [], transactions: { ready: [], duplicates: [], quarantined: [], pairs: [], matches: [] }, rules: [], trips: [], presence: [], quarantined: [], warnings: [],
    counts: { accounts: 0, transactions: 0, rules: 0, recurring: 0, oneTime: 0, trips: 0, flights: 0, stays: 0, presence: 0, duplicates: 0 } };
  const accounts = [...state.accounts];
  const accountByName = (name: string) => accounts.find((a) => a.name.toLowerCase() === name.toLowerCase() || a.id === name);
  const trips = new Map<string, Trip>();
  const existingIds = new Set([...state.rules.map((r) => r.id), ...state.trips.flatMap((t) => [t.id, ...t.legs.map((l) => l.id), ...t.stays.map((s) => s.id)]), ...state.presence.map((p) => p.id ?? ""), ...state.transactions.map((t) => t.id)]);
  const dup = () => { out.counts.duplicates++; };
  const ordered = rows.slice(1).map((r, i) => ({ r, row: i + 2, type: get(r, "type").toLowerCase() }))
    .sort((a, b) => (a.type === "account" ? -1 : 0) - (b.type === "account" ? -1 : 0)); // accounts first, so later rows can name them
  const candidates: Candidate[] = [];
  // Travel-like cost rows are checked against their whole trip once every row is read (bug 20261207-NORTH-001).
  const ruleRow = new Map<string, number>(), itemRow = new Map<string, number>();
  const travelCosts: Array<{ row: number; name: string; ruleId: string; amountMinor: number; tripId?: string; tripName?: string; air: boolean; lodging: boolean }> = [];

  for (const { r, row, type } of ordered) {
    try {
      if (!TYPES.includes(type as never)) throw new Error(`type "${type.slice(0, 20)}" is not one of ${TYPES.join(", ")}`);
      const acct = (required: boolean) => {
        const name = get(r, "account");
        if (!name && !required) return accounts.find((a) => a.kind === "checking")?.id ?? "chk";
        const a = accountByName(name);
        if (!a) throw new Error(`unknown account "${name.slice(0, 60)}" — add an account row for it first`);
        return a.id;
      };
      if (type === "account") {
        const name = text(get(r, "description") || get(r, "account"), "account name");
        const kind = get(r, "account_kind").toLowerCase() as AccountKind;
        if (!KINDS.includes(kind)) throw new Error(`account_kind must be one of ${KINDS.join(", ")}`);
        const date = isoDate(get(r, "date"), "date");
        const balance = money(get(r, "amount") || "0", "amount");
        const reserve = get(r, "reserve") ? Math.abs(money(get(r, "reserve"), "reserve")) : undefined;
        let a = accountByName(name);
        if (a) dup();
        else {
          a = { id: `acct-${slug(name)}`, kind, currency: "USD", name, ...(reserve !== undefined ? { reserveMinor: reserve } : {}) };
          accounts.push(a); out.accounts.push(a); out.counts.accounts++;
        }
        const id = `ob-${a.id}`;
        const amountMinor = kind === "card" ? -Math.abs(balance) : balance;    // card balances are always money owed
        if (existingIds.has(id)) continue;
        out.openings.push({ id, type: "opening-balance", date, payee: "Opening balance", postings: [{ accountId: a.id, amountMinor }], status: "actual", importId });
        existingIds.add(id);
      } else if (type === "transaction") {
        const amount = money(get(r, "amount"), "amount");
        if (amount === 0) throw new Error("amount is zero");
        const p = cleanPayee(get(r, "description"));
        if (p.error) throw new Error(p.error);
        candidates.push({ date: isoDate(get(r, "date"), "date"), payee: p.payee || "Transaction", amountMinor: amount, accountId: acct(false), currency: "USD",
          type: amount < 0 ? "expense" : "income", flags: p.flags, fingerprint: "", ...(get(r, "category") ? { category: get(r, "category").toLowerCase().slice(0, 40) } : {}),
          source: { importId, row, file: "north-template.csv" } });
      } else if (type === "recurring") {
        const name = text(get(r, "description"), "description");
        const amount = money(get(r, "amount"), "amount");
        const first = isoDate(get(r, "date"), "date");
        const end = get(r, "end_date") ? isoDate(get(r, "end_date"), "end_date") : undefined;
        const sched = schedule(get(r, "frequency"), first);
        if (!get(r, "frequency")) out.warnings.push({ row, reason: `"${name.slice(0, 60)}" has no frequency, so it was imported as a one-time cost on ${first}. Add monthly, weekly, biweekly or "every N days" if it repeats.` });
        const accountId = acct(false);
        const id = `tpl:rule:${fnv64(`${name}|${amount}|${JSON.stringify(sched)}|${accountId}`)}`;
        if (existingIds.has(id)) { dup(); continue; }
        existingIds.add(id);
        const optional = yes(get(r, "optional"));
        const tripName = get(r, "trip");
        ruleRow.set(id, row);
        out.rules.push({ id, name, kind: amount < 0 ? "expense" : "income", amountMinor: Math.abs(amount), currency: "USD", accountId, schedule: sched,
          certainty: optional ? "optional" : "committed", category: get(r, "category").toLowerCase() || (amount < 0 ? "general" : "income"),
          ...(optional ? { optionalGroup: tripName ? `tpl:trip:${slug(tripName)}` : `tpl:opt:${slug(name)}` } : {}),
          ...(tripName ? { linkedTripId: `tpl:trip:${slug(tripName)}` } : {}),
          ...(sched.type !== "once" ? { effectiveFrom: first } : {}), ...(end ? { effectiveTo: end } : {}) });
        out.counts.rules++;
        if (sched.type === "once") out.counts.oneTime++; else out.counts.recurring++;
        const label = `${name} ${get(r, "category")}`;
        if (amount < 0 && TRAVEL_LIKE.test(label) && /flight|fly|air|fare|→|lodging|hotel|hostel|airbnb|stay|nights?|×|\b[A-Z]{3}\s*[–—-]\s*[A-Z]{3}\b/i.test(label))
          travelCosts.push({ row, name, ruleId: id, amountMinor: Math.abs(amount), ...(tripName ? { tripId: `tpl:trip:${slug(tripName)}`, tripName } : {}),
            air: /flight|fly|air|fare|→|\b[A-Z]{3}\s*[–—-]\s*[A-Z]{3}\b/i.test(label), lodging: /lodging|hotel|hostel|airbnb|stay|nights?/i.test(label) });
      } else if (type === "flight" || type === "stay") {
        const tripName = text(get(r, "trip") || "Trip", "trip");
        const tripId = `tpl:trip:${slug(tripName)}`;
        let trip = trips.get(tripId) ?? state.trips.find((t) => t.id === tripId);
        if (!trip) { trip = { id: tripId, name: tripName, status: "planned", optional: yes(get(r, "optional")), party: 1, currency: "USD", legs: [], stays: [] }; }
        trip = { ...trip, legs: [...trip.legs], stays: [...trip.stays] };
        const zone = zoneOf(get(r, "zone"));
        const date = isoDate(get(r, "date"), "date");
        const cost = Math.abs(money(get(r, "amount") || "0", "amount"));
        if (type === "flight") {
          const label = text(get(r, "description") || "Flight", "description");
          const id = `${tripId}:leg:${fnv64(`${date}|${label}|${cost}`)}`;
          if (existingIds.has(id)) { dup(); continue; }
          existingIds.add(id);
          itemRow.set(id, row);
          trip.legs.push({ id, date, fromZone: "unknown", toZone: zone, fareMinor: cost, pricing: "quote", label });
          out.counts.flights++;
        } else {
          const city = text(get(r, "description") || "Stay", "city");
          const out_ = isoDate(get(r, "end_date"), "end_date (check-out)");
          if (out_ < date) throw new Error("check-out is before check-in");
          const id = `${tripId}:stay:${fnv64(`${date}|${out_}|${city}`)}`;
          if (existingIds.has(id)) { dup(); continue; }
          existingIds.add(id);
          itemRow.set(id, row);
          trip.stays.push({ id, city, zone, checkIn: date, checkOut: out_, nightlyMinor: cost });
          out.counts.stays++;
        }
        trips.set(tripId, trip);
      } else if (type === "schengen") {
        const from = isoDate(get(r, "date"), "date"), to = isoDate(get(r, "end_date") || get(r, "date"), "end_date");
        if (to < from) throw new Error("end_date is before date");
        const zone = get(r, "zone") ? zoneOf(get(r, "zone")) : "schengen";
        const id = `tpl:hist:${from}:${to}:${zone}`;
        if (existingIds.has(id)) { dup(); continue; }
        existingIds.add(id);
        out.presence.push({ id, from, to, zone, status: "actual", source: "import" });
        out.counts.presence++;
      }
    } catch (e) { out.quarantined.push({ row, reason: (e as Error).message }); }
  }
  out.trips = [...trips.values()];
  // The owner's decisions from the preview are stored on the imported payments.
  out.rules = out.rules.map((r) => (decisions[r.id] ? decide(r, decisions[r.id]!) : r));
  const ruleById = new Map(out.rules.map((r) => [r.id, r]));
  // A cost row is a payment; flights and stays are the itinerary. A travel cost whose trip has no
  // itinerary is worth a word (it adds no Schengen days); one whose trip has an itinerary is fine.
  const tripById = (id: string) => trips.get(id) ?? state.trips.find((t) => t.id === id);
  for (const c of travelCosts) {
    const r = ruleById.get(c.ruleId);
    if (!r || r.relation === "cost-only" || r.covers?.length) continue;
    const trip = c.tripId ? tripById(c.tripId) : undefined;
    if (trip && (trip.legs.length || trip.stays.length)) continue;
    const q = `"${c.name.slice(0, 60)}"`;
    out.warnings.push({ row: c.row, kind: "travel-cost", ruleId: c.ruleId, actions: [{ id: "cost-only", label: "Cost only" }], reason: c.tripId
      ? `${q} names trip "${c.tripName!.slice(0, 40)}", which has no flight or stay rows. The cost is in the forecast; Schengen days come only from flight and stay rows. Add them, put the cost on another trip, or mark it Cost only.`
      : `${q} looks like travel but names no trip. The cost is in the forecast; Schengen days come only from flight and stay rows. Type its trip's name, add flight or stay rows, or mark it Cost only.` });
  }
  // Possible double counting: the shared reconciliation engine, on the workspace as it would be after approval.
  const mergedTrips = [...state.trips.filter((t) => !trips.has(t.id)), ...out.trips];
  const mergedRules = [...state.rules.filter((r) => !ruleById.has(r.id)), ...out.rules];
  const items = new Map(pricedItems(mergedTrips).map((i) => [i.id, i]));
  for (const sug of reconcile(mergedRules, mergedTrips).suggestions) {
    const mine = ruleRow.has(sug.paymentId) || sug.itemIds.some((i) => itemRow.has(i));
    if (!mine) continue;   // between records already in the workspace: shown in Workspace, not in this import
    const p = ruleById.get(sug.paymentId) ?? mergedRules.find((r) => r.id === sug.paymentId)!;
    const row = ruleRow.get(sug.paymentId) ?? itemRow.get(sug.itemIds.find((i) => itemRow.has(i))!)!;
    const related = [...new Set([...sug.itemIds.map((i) => itemRow.get(i)), ruleRow.get(sug.paymentId)].filter((x): x is number => x !== undefined && x !== row))].sort((a, b) => a - b);
    const what = sug.itemIds.map((i) => describeItem(items.get(i)!)).join("; ");
    out.warnings.push({ row, kind: sug.confidence === "high" ? "double-count" : "possible-link", ruleId: sug.paymentId, itemIds: sug.itemIds, related,
      actions: [{ id: "same", label: "Same expense (count once)" }, { id: "both", label: "Keep both" }],
      reason: `${sug.confidence === "high" ? "Likely the same expense" : "Possibly the same expense"}: "${(p.name ?? "payment").slice(0, 60)}" and the ${what}. Why: ${sug.reasons.join("; ")}${sug.against.length ? `. Against: ${sug.against.join("; ")}` : ""}. If they are the same, the forecast would count it twice.` });
  }
  out.counts.trips = out.trips.filter((t) => !state.trips.some((x) => x.id === t.id)).length;
  out.transactions = previewImport(candidates, [...state.transactions, ...out.openings], accounts);
  out.counts.transactions = out.transactions.ready.length + out.transactions.pairs.length + out.transactions.matches.length;
  out.counts.duplicates += out.transactions.duplicates.length;
  out.quarantined.push(...out.transactions.quarantined);
  out.quarantined.sort((a, b) => a.row - b.row);
  return out;
}

/** Apply an approved template preview. Pure: returns new collections, idempotent by id. */
export function applyTemplate<T extends TemplateState>(state: T, r: TemplateResult): T {
  const trips = [...state.trips];
  for (const t of r.trips) { const i = trips.findIndex((x) => x.id === t.id); if (i >= 0) trips[i] = t; else trips.push(t); }
  return {
    ...state,
    accounts: [...state.accounts, ...r.accounts],
    transactions: commitImport([...state.transactions, ...r.openings], r.transactions),
    rules: [...state.rules, ...r.rules], trips, presence: [...state.presence, ...r.presence],
  };
}
