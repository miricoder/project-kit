/**
 * Slice 143 (PBI 45, owner 2026-12-29): a store run filled from a photo of its receipt. The photo is read on the phone
 * (no network, no AI service); this file turns the text read into lines with prices, checks that the lines add up to
 * the receipt's own printed subtotal and total (any difference is shown, never hidden), and guesses each line's
 * purchase class, learning from the owner's corrections on earlier receipts.
 */
import type { ActionItem } from "./actions.ts";
import { withPurchases } from "./purchases.ts";

/** The starter purchase classes (PBI 45.4). */
export const RECEIPT_CLASSES = ["Groceries", "Household", "Personal care", "Health", "Electronics", "Clothing", "Other"] as const;
export const RECEIPT_LINES_MAX = 60;

export interface ReceiptLine {
  id: string; text: string; priceMinor: number; cls: string;
  /** The class was guessed by NORTH, not set by the owner. Only owner-set classes are learned from. */
  guessed?: true;
}
/** A receipt as approved: kept on its store run (plan or window) as history and for later training (PBI 45.6). */
export interface Receipt {
  id: string; at: string; store?: string; lines: ReceiptLine[];
  subtotalMinor?: number; taxMinor?: number; totalMinor?: number;
  /** The text read from the photo, as read (the photo itself is not kept). */
  text?: string;
}
export interface ReadReceipt { store?: string; lines: Array<{ text: string; priceMinor: number }>; subtotalMinor?: number; taxMinor?: number; totalMinor?: number }

const PRICE = /(-)?\$?\s?(\d{1,5})[.,](\d{2})\s?(-)?\s*[A-Z]{0,2}\s*$/;
const SUBTOTAL = /\bSUB\s*-?\s*TOTAL\b/i;
const TAX = /\b(TAX|VAT|GST|HST)\b/i;
const TOTAL = /\b(TOTAL|BALANCE\s+DUE|AMOUNT\s+DUE)\b/i;
const PAYMENT = /\b(CASH|CHANGE|VISA|MASTERCARD|MASTER\s?CARD|AMEX|DISCOVER|DEBIT|CREDIT|TENDER(ED)?|PAYMENT|APPROVED|AUTH|CARD\s?#|ACCOUNT|BALANCE)\b/i;
const DISCOUNT = /\b(COUPON|DISCOUNT|SAVINGS|SAVED|PROMO|OFF)\b/i;

const minor = (m: RegExpMatchArray) => (Number(m[2]) * 100 + Number(m[3])) * (m[1] || m[4] ? -1 : 1);
const cleanText = (s: string) => s.replace(/[|_~`]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 120);

/** The text read from a receipt photo, as lines with prices plus the subtotal, tax and total it prints. */
export function parseReceipt(text: string): ReadReceipt {
  const out: ReadReceipt = { lines: [] };
  let ended = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = cleanText(raw);
    if (!line) continue;
    const m = line.match(PRICE);
    if (!m) { if (!out.store && !out.lines.length && /[A-Za-z]{3}/.test(line)) out.store = line.slice(0, 60); continue; }
    const label = cleanText(line.slice(0, m.index));
    const amount = minor(m);
    if (SUBTOTAL.test(label)) { out.subtotalMinor = Math.abs(amount); ended = true; continue; }
    if (TAX.test(label)) { out.taxMinor = (out.taxMinor ?? 0) + Math.abs(amount); ended = true; continue; }
    if (TOTAL.test(label)) { if (out.totalMinor === undefined) out.totalMinor = Math.abs(amount); ended = true; continue; }
    if (ended || PAYMENT.test(label)) continue;
    // A discount or coupon line takes its money off the line above it.
    if (amount < 0 || DISCOUNT.test(label)) {
      const prev = out.lines[out.lines.length - 1];
      if (prev) prev.priceMinor = Math.max(0, prev.priceMinor - Math.abs(amount));
      continue;
    }
    if (!/[A-Za-z]{2}/.test(label) || amount === 0) continue;
    if (out.lines.length < RECEIPT_LINES_MAX) out.lines.push({ text: label, priceMinor: amount });
  }
  return out;
}

export interface ReceiptCheck {
  linesMinor: number;
  /** What the lines are checked against: the printed subtotal, or the total less tax. Missing: nothing to check. */
  against?: "subtotal" | "total";
  expectMinor?: number;
  /** Lines less what the receipt prints: below zero, money is missing from the lines. */
  diffMinor: number;
  /** Subtotal plus tax less the printed total, when all three are known. */
  totalDiffMinor?: number;
  ok: boolean;
}
/** PBI 45.3: the lines must add up to the receipt's printed subtotal (or total less tax), and subtotal plus tax to the total. */
export function checkReceipt(r: Pick<ReadReceipt, "subtotalMinor" | "taxMinor" | "totalMinor"> & { lines: ReadonlyArray<{ priceMinor: number }> }): ReceiptCheck {
  const linesMinor = r.lines.reduce((s, l) => s + (Number.isFinite(l.priceMinor) ? l.priceMinor : 0), 0);
  const tax = r.taxMinor ?? 0;
  const expect = r.subtotalMinor ?? (r.totalMinor !== undefined ? r.totalMinor - tax : undefined);
  const against = r.subtotalMinor !== undefined ? "subtotal" as const : r.totalMinor !== undefined ? "total" as const : undefined;
  const diffMinor = expect === undefined ? 0 : linesMinor - expect;
  const totalDiffMinor = r.subtotalMinor !== undefined && r.totalMinor !== undefined ? r.subtotalMinor + tax - r.totalMinor : undefined;
  return { linesMinor, ...(against ? { against, expectMinor: expect } : {}), diffMinor, ...(totalDiffMinor !== undefined ? { totalDiffMinor } : {}),
    ok: against !== undefined && diffMinor === 0 && (totalDiffMinor ?? 0) === 0 };
}

const STARTER: Record<string, readonly string[]> = {
  Groceries: ["BANANA", "BANANAS", "APPLE", "APPLES", "MILK", "BREAD", "EGG", "EGGS", "CHEESE", "BUTTER", "YOGURT", "CHICKEN", "BEEF", "RICE", "PASTA", "CEREAL", "COFFEE", "TEA", "JUICE", "WATER", "SODA", "FRUIT", "VEG", "TOMATO", "ONION", "POTATO", "LETTUCE", "SNACK", "CHIPS", "CANDY", "CHOCOLATE", "FISH", "SALMON", "AVOCADO", "BERRIES", "GRAPES", "ORANGE", "LEMON", "OIL", "SUGAR", "FLOUR", "SAUCE", "SOUP"],
  Household: ["SOAP", "DISH", "DETERGENT", "LAUNDRY", "PAPER", "TOWEL", "TOWELS", "TISSUE", "TOILET", "TRASH", "BAGS", "WIPES", "CLEANER", "BLEACH", "SPONGE", "FOIL", "WRAP", "BATTERY", "BATTERIES", "BULB", "CANDLE", "GLASS", "SPRAY"],
  "Personal care": ["TOOTHPASTE", "TOOTHBRUSH", "SHAMPOO", "CONDITIONER", "DEODORANT", "LOTION", "RAZOR", "FLOSS", "MOUTHWASH", "BODY", "FACE", "COSMETIC", "MAKEUP", "HAIR", "SUNSCREEN"],
  Health: ["VITAMIN", "VITAMINS", "IBUPROFEN", "ACETAMINOPHEN", "ASPIRIN", "BANDAGE", "BANDAGES", "ALLERGY", "COUGH", "COLD", "MEDICINE", "PHARMACY", "RX"],
  Electronics: ["CHARGER", "CABLE", "USB", "HDMI", "HEADPHONES", "EARBUDS", "ADAPTER", "MOUSE", "KEYBOARD", "SPEAKER", "PHONE"],
  Clothing: ["SHIRT", "TEE", "SOCKS", "PANTS", "JEANS", "DRESS", "JACKET", "SHOES", "HAT", "UNDERWEAR", "SWEATER", "HOODIE"],
};
const WORD_CLASS = new Map(Object.entries(STARTER).flatMap(([cls, words]) => words.map((w) => [w, cls] as const)));
const words = (text: string) => text.toUpperCase().match(/[A-Z]{3,}/g) ?? [];

/** Words of lines whose class the owner set, mapped to that class (the newest receipt wins). */
export function learnedClasses(receipts: ReadonlyArray<Pick<Receipt, "at" | "lines">>): Map<string, string> {
  const learned = new Map<string, string>();
  for (const r of [...receipts].sort((a, b) => a.at.localeCompare(b.at)))
    for (const l of r.lines) if (!l.guessed) for (const w of words(l.text)) learned.set(w, l.cls);
  return learned;
}
/** A line's class: the owner's own past choice for one of its words first, then the starter words, else Other. */
export function guessClass(text: string, learned: ReadonlyMap<string, string> = new Map()): string {
  const ws = words(text);
  for (const w of ws) { const c = learned.get(w); if (c) return c; }
  for (const w of ws) { const c = WORD_CLASS.get(w); if (c) return c; }
  return "Other";
}

/** The receipt's lines as bought store-run items (each priced, ticked bought at approval), plus its tax. */
export function receiptItems(r: Receipt, nowISO: string): ActionItem[] {
  const items: ActionItem[] = r.lines.filter((l) => l.priceMinor > 0)
    .map((l) => ({ id: `rc-${r.id}-${l.id}`, text: l.text.slice(0, 300), done: true, at: nowISO, doneAt: nowISO, priceMinor: l.priceMinor, cls: l.cls, receiptId: r.id }));
  if (r.taxMinor && r.taxMinor > 0) items.push({ id: `rc-${r.id}-tax`, text: "Tax", done: true, at: nowISO, doneAt: nowISO, priceMinor: r.taxMinor, cls: "Tax", receiptId: r.id });
  return items;
}

/** A store run with an approved receipt: the receipt kept, its lines added as bought items, its costs in step. */
export function withReceipt<T extends { actions?: ActionItem[]; costs?: import("./plancosts.ts").PlanCost[]; storeRun?: boolean; receipts?: Receipt[] }>(owner: T, r: Receipt, nowISO: string): T {
  const kept = { ...owner, receipts: [...(owner.receipts ?? []), r] };
  return withPurchases(kept, [...(owner.actions ?? []), ...receiptItems(r, nowISO)], true, nowISO);
}
