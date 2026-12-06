/**
 * SYNTHETIC demonstration workspace. Every name, amount and date here is invented and is
 * generated relative to `today`, so no real person's records can be represented. Used for
 * the demo mode, tests and screenshots. Never replace with real data (ADR-0001).
 */
import { addDays, type Account, type CustomModule, type Rule, type Transaction, type Trip, type Presence, type PlanItem, type PlanPage } from "@north/domain";

/** What the last file import added, kept until the owner marks it reviewed (stored encrypted with the workspace). */
export interface ImportRecord { file: string; at: string; added: string[]; warnings: Array<{ row: number; reason: string }>; reviewed: boolean }

export interface Workspace {
  schemaVersion: 1;
  /** Owner-chosen name, to tell workspaces and devices apart. */
  name?: string;
  lastImport?: ImportRecord;
  demo: boolean;
  currency: string;
  accounts: Account[];
  transactions: Transaction[];
  rules: Rule[];
  trips: Trip[];
  presence: Presence[];
  modules: CustomModule[];
  /** Planning mode (ADR-0014). Absent in workspaces created before it. */
  planItems?: PlanItem[];
  planPages?: PlanPage[];
  livingPerDayMinor: number;
  updatedAt: string;
}

export function emptyWorkspace(now: string): Workspace {
  return { schemaVersion: 1, name: "My workspace", demo: false, currency: "USD", accounts: [
    { id: "chk", kind: "checking", currency: "USD", name: "Checking", reserveMinor: 0 },
    { id: "cash", kind: "cash", currency: "USD", name: "Cash" },
    { id: "card", kind: "card", currency: "USD", name: "Credit card" },
  ], transactions: [], rules: [], trips: [], presence: [], modules: [], livingPerDayMinor: 0, updatedAt: now };
}

export function demoWorkspace(today: string, now: string): Workspace {
  const d = (n: number) => addDays(today, n);
  const accounts: Account[] = [
    { id: "chk", kind: "checking", currency: "USD", name: "Demo Checking", reserveMinor: 400_000 },
    { id: "cash", kind: "cash", currency: "USD", name: "Demo Wallet" },
    { id: "card", kind: "card", currency: "USD", name: "Demo Card" },
  ];
  const transactions: Transaction[] = [
    { id: "ob-chk", type: "opening-balance", date: d(-30), postings: [{ accountId: "chk", amountMinor: 760_000 }], status: "actual" },
    { id: "ob-cash", type: "opening-balance", date: d(-30), postings: [{ accountId: "cash", amountMinor: 45_000 }], status: "actual" },
    { id: "ob-card", type: "opening-balance", date: d(-30), postings: [{ accountId: "card", amountMinor: -128_000 }], status: "actual" },
    { id: "t-groc1", type: "expense", date: d(-12), payee: "Synthetic Market", category: "groceries", postings: [{ accountId: "card", amountMinor: -8_640 }], status: "actual" },
    { id: "t-cafe", type: "expense", date: d(-5), payee: "Cafe Synthetic", category: "dining", postings: [{ accountId: "cash", amountMinor: -1_250 }], status: "actual" },
    { id: "t-pay", type: "card-payment", date: d(-3), payee: "Card payment", postings: [{ accountId: "chk", amountMinor: -50_000 }, { accountId: "card", amountMinor: 50_000 }], status: "actual" },
    { id: "t-groc2", type: "expense", date: d(-1), payee: "Synthetic Market", category: "groceries", postings: [{ accountId: "card", amountMinor: -6_420 }], status: "actual" },
  ];
  const rules: Rule[] = [
    { id: "r-salary", name: "Salary (demo)", kind: "income", amountMinor: 310_000, currency: "USD", accountId: "chk", schedule: { type: "every-n-days", anchor: d(4), interval: 14 }, certainty: "committed", category: "income" },
    { id: "r-rent", name: "Rent (demo)", kind: "expense", amountMinor: 185_000, currency: "USD", accountId: "chk", schedule: { type: "monthly", day: 1 }, certainty: "committed", category: "housing" },
    { id: "r-phone", name: "Phone plan", kind: "expense", amountMinor: 4_500, currency: "USD", accountId: "card", schedule: { type: "monthly", day: 18 }, certainty: "committed", category: "utilities" },
    { id: "r-gym", name: "Gym", kind: "expense", amountMinor: 3_900, currency: "USD", accountId: "card", schedule: { type: "monthly", day: 5 }, certainty: "committed", category: "health" },
    { id: "r-insure", name: "Insurance (quarterly)", kind: "expense", amountMinor: 42_000, currency: "USD", accountId: "chk", schedule: { type: "every-n-days", anchor: d(20), interval: 91 }, certainty: "committed", category: "insurance" },
    { id: "r-tax", name: "Estimated tax", kind: "expense", amountMinor: 620_000, currency: "USD", accountId: "chk", schedule: { type: "once", date: d(90) }, certainty: "estimate", category: "tax" },
  ];
  const trips: Trip[] = [
    { id: "trip-lisbon", name: "Synthport conference", status: "booked", optional: false, party: 1, currency: "USD",
      legs: [{ id: "lg1", date: d(26), fromZone: "non-schengen", toZone: "schengen", fareMinor: 68_000, pricing: "quote", label: "Flight NA→Synthport" },
             { id: "lg2", date: d(40), fromZone: "schengen", toZone: "non-schengen", fareMinor: 0, pricing: "quote", label: "Return (included)" }],
      stays: [{ id: "st1", city: "Synthport", zone: "schengen", checkIn: d(26), checkOut: d(40), nightlyMinor: 9_500, confirmation: "SYNBK7Q" }] },
    { id: "trip-alps", name: "Optional mountain week", status: "planned", optional: true, party: 2, currency: "USD",
      legs: [{ id: "lg3", date: d(96), fromZone: "non-schengen", toZone: "schengen", fareMinor: 41_000, pricing: "per-passenger", label: "Train to Testberg" },
             { id: "lg4", date: d(103), fromZone: "schengen", toZone: "non-schengen", fareMinor: 0, pricing: "quote", label: "Return" }],
      stays: [{ id: "st2", city: "Testberg", zone: "schengen", checkIn: d(96), checkOut: d(103), nightlyMinor: 16_000 }] },
    { id: "trip-baku", name: "Caspian visit (planning)", status: "planned", optional: false, party: 1, currency: "USD",
      legs: [{ id: "lg5", date: d(140), fromZone: "non-schengen", toZone: "non-schengen", fareMinor: 52_000, pricing: "quote", label: "Flight to Sampleabad" }],
      stays: [{ id: "st3", city: "Sampleabad", zone: "non-schengen", checkIn: d(140), checkOut: d(152), nightlyMinor: 6_000 }] },
  ];
  const presence: Presence[] = [
    { id: "hist1", from: d(-120), to: d(-96), zone: "schengen", status: "actual", source: "manual (demo)" },
  ];
  return { schemaVersion: 1, name: "Demo workspace", demo: true, currency: "USD", accounts, transactions, rules, trips, presence, modules: [], livingPerDayMinor: 7_000, updatedAt: now };
}
