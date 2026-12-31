/**
 * SYNTHETIC demonstration workspace. Every name, amount and date here is invented and is
 * generated relative to `today`, so no real person's records can be represented. Used for
 * the demo mode, tests and screenshots. Never replace with real data (ADR-0001).
 */
import { addDays, type Account, type CustomModule, type Rule, type Transaction, type Trip, type Presence, type PlanItem, type PlanPage, type Goal, type TimeWindow, type Routine, type AssistantEntry, type AssistantKeep, type IncomeStream, type EmailPlan, type SpendLimit, type DayCost, type StayReply, type CardPayment, type BorderCount, type MoneyAsk } from "@north/domain";

/** What the last file import added, kept until the owner marks it reviewed (stored encrypted with the workspace). */
export interface ImportRecord { file: string; at: string; added: string[]; warnings: Array<{ row: number; reason: string }>; reviewed: boolean }

export interface CloudLink { key: string; push?: boolean; share?: boolean; /** Set once this device syncs through NORTH's server (slice 34). */ syncId?: string; /** Slice 84: the restore-file password, kept on this device only (inside the locked vault) when the owner asks. */ emailPass?: string; /** Slice 86: scheduled emails and the ask after a window change (this device only). */ emailPlan?: EmailPlan }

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
  /** Goals: races, trips and plans with their costs and decision (slice 29). */
  goals?: Goal[];
  /** Windows mode (slice 32). */
  windows?: TimeWindow[];
  routines?: Routine[];
  /** Slice 80: the owner's type for each income (W-2, C2C, side hustle…). Each names an income rule. */
  incomeStreams?: IncomeStream[];
  /** Slice 95: the daily spending limit for plan costs. Absent until the owner sets one. */
  dayBudget?: SpendLimit;
  /** Slice 114: expenses on a day that belong to no window or plan. */
  dayCosts?: DayCost[];
  /** Slice 128: answers to "Still there?" before a Schengen stay ends ("Leaving as planned"). */
  stayReplies?: StayReply[];
  /** Slice 130: card payments planned (and later paid). */
  cardPayments?: CardPayment[];
  /** Slice 148: counts a border officer gave (for example "60 used on 1 May"); NORTH counts from them. */
  borderCounts?: BorderCount[];
  /** Slice 149: answers on Money (last card used, when a balance was set, found-income answers). */
  moneyAsk?: MoneyAsk;
  /** Slice 150: your hourly value and daily time budgets (time as currency). */
  timeMoney?: import("@north/domain").TimeMoney;
  /** This device's link to NORTH's server on Vercel (slice 33): the NORTH key, and what is switched on. */
  cloud?: CloudLink;
  /** Slice 76: notes of what the on-phone assistant did. Never in device sync; on the private server only when keep is "server". */
  assistant?: { keep: AssistantKeep; log: AssistantEntry[] };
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
  const goal = (id: string, name: string, order: number, g: Partial<Goal>): Goal => ({ id, name, order, decision: "undecided", costs: {}, inPlan: false, createdAt: now, updatedAt: now, history: [{ at: now, text: "Added" }], ...g });
  const goals: Goal[] = [
    goal("g-race", "Synthetic City 10K race", 0, { place: "Synthport", from: d(48), to: d(50), decision: "booked", inPlan: true, priority: "high", costs: { event: 12_000, flight: 30_000, hotel: 36_000, living: 21_000 } }),
    goal("g-fest", "Demo festival week", 1, { place: "Testberg", from: d(95), to: d(101), decision: "waiting", waitingFor: "tickets to go on sale", decideBy: d(40), costs: { event: 9_000, flight: 55_000, hotel: 60_000, living: 70_000 } }),
    goal("g-maybe", "Maybe: sample marathon", 2, { place: "Sampleabad", from: d(130), to: d(134), decision: "undecided", decideBy: d(60), costs: { event: 20_000, flight: 40_000, hotel: 50_000, living: 45_000 } }),
  ];
  return { schemaVersion: 1, name: "Demo workspace", demo: true, currency: "USD", accounts, transactions, rules, trips, presence, modules: [], goals, livingPerDayMinor: 7_000, updatedAt: now };
}
