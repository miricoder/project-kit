/**
 * Reconciliation of payments with trip stays and flights (bug 20261207-NORTH-002, ADR-0016).
 *
 * One shared result drives the forecast, Today, trip views and the importer, so no screen keeps
 * its own duplicate rules. Two records are never called duplicates because they share a trip:
 * a payment is compared with each priced stay or flight of its trip (and with all of them together,
 * for a ticket covering several legs) on purpose, city or route, amount and date. The comparison
 * gives a confidence and the reasons, both for and against. The owner's decisions are stored on the
 * payment (Rule.covers / distinctFrom / relation) and always win.
 *
 * Money only: nothing here creates, moves or removes travel days. Schengen uses flights and stays.
 */
import type { Rule } from "./recurrence.ts";
import { nights, type Trip } from "./travel.ts";
import { epochDay } from "./plaindate.ts";
import type { Transaction } from "./ledger.ts";

export type Purpose = "lodging" | "fare" | "other";
const LODGING = /lodging|hotel|hostel|airbnb|apartment|accommodation|room|\bstay\b|nights?\b|b&b|guesthouse|rent(al)? in/i;
const FARE = /air|fare|flight|fly|ticket|\bwizz|ryanair|→|->|\b[A-Z]{3}\s*[–—-]\s*[A-Z]{3}\b/i;
/** What a payment is for, from its name and category. A payment for anything else is never matched to a stay or flight. */
export function purposeOf(text: string): Purpose {
  if (LODGING.test(text)) return "lodging";
  if (FARE.test(text)) return "fare";
  return "other";
}

export interface TripItem { id: string; tripId: string; tripName: string; kind: "lodging" | "fare"; amountMinor: number; from: string; to: string; place: string; label: string }
/** Stays and flights that carry their own price (a zero-price itinerary row has nothing to double-count). */
export function pricedItems(trips: readonly Trip[]): TripItem[] {
  const out: TripItem[] = [];
  for (const t of trips) {
    if (t.status === "cancelled") continue;
    for (const s of t.stays) {
      const n = nights(s), amt = n * s.nightlyMinor;
      if (amt > 0) out.push({ id: s.id, tripId: t.id, tripName: t.name, kind: "lodging", amountMinor: amt, from: s.checkIn, to: s.checkOut, place: s.city, label: `${s.city}, ${n} night${n === 1 ? "" : "s"}` });
    }
    for (const l of t.legs) {
      const amt = l.pricing === "per-passenger" ? l.fareMinor * t.party : l.fareMinor;
      if (amt > 0) out.push({ id: l.id, tripId: t.id, tripName: t.name, kind: "fare", amountMinor: amt, from: l.date, to: l.date, place: l.label ?? "", label: l.label ?? "Flight" });
    }
  }
  return out;
}

export type Confidence = "high" | "medium";
export interface Suggestion {
  /** Stable for a payment and its items, so a decision can be keyed to it. */
  id: string; paymentId: string; itemIds: string[]; tripId: string; confidence: Confidence;
  /** Why they look like the same expense, and why they might not be. */
  reasons: string[]; against: string[];
}
export interface Reconciliation {
  /** Stay/flight id → the payments that pay for it. Its own price is not counted again. */
  paidBy: Map<string, string[]>;
  /** Stay/flight id → refunds of it. */
  refunds: Map<string, string[]>;
  /** Possible duplicates the owner has not decided about, strongest first. Low confidence is never listed. */
  suggestions: Suggestion[];
}

const usd = (m: number) => "$" + (m / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const words = (t: string) => new Set(t.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length >= 3));
const PLACE_STOP = new Set(["and", "the", "for", "from", "to", "city", "home", "flight", "stay", "nights", "night", "hotel", "trip"]);
/** Place words of an item: a stay's city; a flight's route words (and any 3-letter airport codes). */
function placeWords(i: TripItem): Set<string> {
  const w = new Set([...words(i.place)].filter((x) => !PLACE_STOP.has(x)));
  for (const code of i.place.match(/\b[A-Z]{3}\b/g) ?? []) w.add(code.toLowerCase());
  return w;
}
function paymentDate(r: Rule): string | undefined {
  const s = r.schedule as { type: string; date?: string; anchor?: string };
  return s.date ?? s.anchor ?? r.effectiveFrom;
}

/** Score a payment against one item or a group of items of its trip. */
function compare(p: Rule, text: string, targets: TripItem[], others: TripItem[]): { score: number; reasons: string[]; against: string[] } {
  const reasons: string[] = [], against: string[] = [];
  let score = 0;
  const pw = words(text);
  for (const code of text.match(/\b[A-Z]{3}\b/g) ?? []) pw.add(code.toLowerCase());
  // Place: the payment names this city or route…
  const hit = targets.flatMap((t) => [...placeWords(t)].filter((w) => pw.has(w)));
  if (hit.length) { score += 3; reasons.push(`names the same ${targets[0]!.kind === "lodging" ? "city" : "route"} (${[...new Set(hit)].slice(0, 3).join(", ")})`); }
  // …or another stay/flight of the same trip, which points away from these.
  const elsewhere = others.flatMap((o) => [...placeWords(o)].filter((w) => pw.has(w) && !targets.some((t) => placeWords(t).has(w))));
  if (elsewhere.length && !hit.length) { score -= 5; against.push(`names ${[...new Set(elsewhere)].slice(0, 2).join(", ")}, a different ${targets[0]!.kind === "lodging" ? "stay" : "flight"} of the trip`); }
  // Amount.
  const total = targets.reduce((n, t) => n + t.amountMinor, 0);
  const ratio = p.amountMinor / total;
  if (Math.abs(1 - ratio) <= 0.05) { score += 3; reasons.push(`same amount (${usd(p.amountMinor)} and ${usd(total)})`); }
  else if (Math.abs(1 - ratio) <= 0.25) { score += 1; reasons.push(`similar amount (${usd(p.amountMinor)} and ${usd(total)})`); }
  else if (ratio < 0.5 || ratio > 2) { score -= 2; against.push(`different amounts (${usd(p.amountMinor)} and ${usd(total)})`); }
  // Date: a payment dated within the stay or on the flight day is more likely the same thing.
  const d = paymentDate(p);
  if (d) {
    const lo = Math.min(...targets.map((t) => epochDay(t.from))) - 3, hi = Math.max(...targets.map((t) => epochDay(t.to)));
    const e = epochDay(d);
    if (e >= lo && e <= hi) { score += 1; reasons.push("dated during the stay or travel"); }
  }
  return { score, reasons, against };
}

export function reconcile(rules: readonly Rule[], trips: readonly Trip[]): Reconciliation {
  const items = pricedItems(trips);
  const paidBy = new Map<string, string[]>(), refunds = new Map<string, string[]>();
  for (const r of rules) {
    if (r.status === "paused" || !r.covers?.length) continue;
    const target = r.kind === "income" && r.relation === "refund" ? refunds : r.kind === "expense" && r.relation !== "refund" ? paidBy : null;
    if (!target) continue;
    for (const id of r.covers) target.set(id, [...(target.get(id) ?? []), r.id]);
  }
  const suggestions: Suggestion[] = [];
  for (const p of rules) {
    // Only unresolved expense payments linked to a trip are compared; a decision ends the question.
    if (p.kind !== "expense" || p.status === "paused" || !p.linkedTripId || p.covers?.length || p.relation === "cost-only" || p.relation === "refund") continue;
    const text = `${p.name ?? ""} ${p.category ?? ""}`;
    const purpose = purposeOf(text);
    if (purpose === "other") continue;   // an event fee, baggage, insurance… is never a stay or a flight
    const pool = items.filter((i) => i.tripId === p.linkedTripId && i.kind === purpose && !paidBy.has(i.id) && !p.distinctFrom?.includes(i.id));
    if (!pool.length) continue;
    const candidates = pool.map((i) => [i]);
    if (pool.length > 1) candidates.push(pool);  // one payment for several legs or stays
    let best: { t: TripItem[]; score: number; reasons: string[]; against: string[] } | null = null;
    for (const t of candidates) {
      const others = items.filter((i) => i.tripId === p.linkedTripId && i.kind === purpose && !t.includes(i));
      const c = compare(p, text, t, others);
      if (!best || c.score > best.score || (c.score === best.score && t.length < best.t.length)) best = { t, ...c };
    }
    if (!best || best.score < 3) continue;   // low confidence: related at most, never an alarm
    const itemIds = best.t.map((i) => i.id).sort();
    suggestions.push({ id: `${p.id}|${itemIds.join(",")}`, paymentId: p.id, itemIds, tripId: p.linkedTripId, confidence: best.score >= 5 ? "high" : "medium", reasons: best.reasons, against: best.against });
  }
  suggestions.sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === "high" ? -1 : 1));
  return { paidBy, refunds, suggestions };
}

/**
 * Slice 144: a stay already paid by real payments. A priced stay whose city is named by lodging payments
 * (expenses paid from 60 days before check-in to check-out, each used once) that add up to the stay's price,
 * to the cent or within 1%, is the same money: the payments count and the stay's own price does not.
 * Only an exact total links them, so two different costs are never merged by a guess.
 */
export function stayPaidByTransactions(trips: readonly Trip[], txns: readonly Transaction[]): Map<string, string[]> {
  const out = new Map<string, string[]>(), used = new Set<string>();
  const pays = txns.filter((t) => t.type === "expense" && t.status !== "projected")
    .map((t) => ({ t, amt: -t.postings.reduce((n, p) => n + p.amountMinor, 0), text: `${t.payee ?? ""} ${t.category ?? ""}`.toLowerCase() }))
    .filter((x) => x.amt > 0 && purposeOf(x.text) === "lodging");
  const items = pricedItems(trips).filter((i) => i.kind === "lodging").sort((a, b) => a.from.localeCompare(b.from));
  for (const i of items) {
    const city = i.place.trim().toLowerCase();
    if (city.length < 3) continue;
    const start = epochDay(i.from) - 60, end = epochDay(i.to);
    const pool = pays.filter((x) => !used.has(x.t.id) && x.text.includes(city) && epochDay(x.t.date) >= start && epochDay(x.t.date) <= end).slice(0, 10);
    const tol = Math.max(1, Math.round(i.amountMinor / 100));
    let best: typeof pool | null = null;
    for (let m = 1; m < 1 << pool.length; m++) {
      const pick = pool.filter((_, k) => m & (1 << k));
      if (Math.abs(pick.reduce((n, x) => n + x.amt, 0) - i.amountMinor) <= tol && (!best || pick.length < best.length)) best = pick;
    }
    if (best) { for (const x of best) used.add(x.t.id); out.set(i.id, best.map((x) => x.t.id)); }
  }
  return out;
}

/** Plain description of a stay or flight for explanations. */
export function describeItem(i: TripItem): string {
  return i.kind === "lodging" ? `stay in ${i.label} (${i.from} to ${i.to}, ${usd(i.amountMinor)})` : `flight ${i.label} (${i.from}, ${usd(i.amountMinor)})`;
}

/** Owner decisions, applied to a payment. Returns a new rule; other rules are untouched. */
export type Decision = { kind: "same"; itemIds: string[] } | { kind: "both"; itemIds: string[] } | { kind: "cost-only" } | { kind: "refund"; itemIds: string[] } | { kind: "unlink" };
export function decide(r: Rule, d: Decision): Rule {
  const { covers: _c, relation: _r, ...rest } = r;
  if (d.kind === "same") return { ...rest, ...(r.distinctFrom ? { distinctFrom: r.distinctFrom.filter((x) => !d.itemIds.includes(x)) } : {}), relation: "payment", covers: [...new Set([...(r.covers ?? []), ...d.itemIds])] };
  if (d.kind === "both") return { ...r, distinctFrom: [...new Set([...(r.distinctFrom ?? []), ...d.itemIds])] };
  if (d.kind === "cost-only") return { ...rest, relation: "cost-only" };
  if (d.kind === "refund") return { ...rest, relation: "refund", covers: [...new Set(d.itemIds)] };
  return { ...rest, ...(r.distinctFrom ? { distinctFrom: [] } : {}) };
}

/**
 * A trip's cost counted once, from the same reconciliation: stays and flights not paid by a linked
 * payment, plus one-time payments linked to the trip, minus refunds linked to it.
 */
export function tripSpend(trip: Trip, rules: readonly Rule[], rec: Reconciliation): { totalMinor: number; itemsMinor: number; paymentsMinor: number; refundsMinor: number } {
  if (trip.status === "cancelled") return { totalMinor: 0, itemsMinor: 0, paymentsMinor: 0, refundsMinor: 0 };
  const own = pricedItems([trip]).filter((i) => !rec.paidBy.has(i.id)).reduce((n, i) => n + i.amountMinor, 0);
  const linked = rules.filter((r) => r.linkedTripId === trip.id && r.status !== "paused" && r.schedule.type === "once");
  const paymentsMinor = linked.filter((r) => r.kind === "expense").reduce((n, r) => n + r.amountMinor, 0);
  const refundsMinor = linked.filter((r) => r.kind === "income").reduce((n, r) => n + r.amountMinor, 0);
  return { totalMinor: own + paymentsMinor - refundsMinor, itemsMinor: own, paymentsMinor, refundsMinor };
}
