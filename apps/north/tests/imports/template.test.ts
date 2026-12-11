import { describe, expect, it } from "vitest";
import {
  parseCsv, mapCsv, previewImport, commitImport, parseNorthTemplate, applyTemplate, isNorthTemplate, NORTH_TEMPLATE_HEADER,
  forecast, snapshot, remainingDays, tripRules, type Account, type Transaction, type CsvMapping,
} from "@north/domain";

const TEMPLATE = [
  NORTH_TEMPLATE_HEADER,
  "account,2027-01-01,,Everyday Checking,5000.00,,checking,,,,,,1000",
  "account,2027-01-01,,Travel Card,-800.00,,card,,,,,,",
  "transaction,2027-01-03,,Synthetic Grocer,-84.12,Travel Card,,groceries,,,,,",
  "transaction,2027-01-05,,Synthetic Employer,3100.00,Everyday Checking,,income,,,,,",
  "transaction,2027-01-06,,Synthetic Cafe,-12.50,Everyday Checking,,dining,,,,,",
  "recurring,2027-02-01,,Rent,-1500.00,Everyday Checking,,housing,monthly,,,,",
  "recurring,2027-01-15,2027-12-31,Salary,3100.00,Everyday Checking,,income,biweekly,,,,",
  "flight,2027-03-01,,Flight to Synthport,300.00,Everyday Checking,,travel,,Spring trip,schengen,no,",
  "stay,2027-03-01,2027-03-06,Synthport,80.00,Everyday Checking,,lodging,,Spring trip,schengen,no,",
  "schengen,2026-12-01,2026-12-10,Past visit,,,,,,,schengen,,",
].join("\n");

describe("NORTH template", () => {
  it("Scenario: Import a NORTH template with every record type", () => {
    const rows = parseCsv(TEMPLATE);
    expect(isNorthTemplate(rows)).toBe(true);
    const empty = { accounts: [] as Account[], transactions: [] as Transaction[], rules: [], trips: [], presence: [] };
    const r = parseNorthTemplate(rows, "tpl-1", empty);
    expect(r.quarantined).toEqual([]);
    expect(r.counts).toEqual({ accounts: 2, transactions: 3, rules: 2, recurring: 2, oneTime: 0, trips: 1, flights: 1, stays: 1, presence: 1, duplicates: 0 });
    const ws = applyTemplate(empty, r);
    const s = snapshot(ws.accounts, ws.transactions.filter((t) => t.date <= "2027-01-01"), "USD");
    expect(s.checkingMinor).toBe(500_000);
    expect(s.debtMinor).toBe(80_000);
    expect(ws.transactions.filter((t) => t.type === "opening-balance")).toHaveLength(2);
    expect(ws.accounts.find((a) => a.kind === "checking")!.reserveMinor).toBe(100_000);
    const chk = ws.accounts.find((a) => a.kind === "checking")!.id;
    const f = forecast({ accounts: ws.accounts, transactions: ws.transactions, rules: [...ws.rules, ...ws.trips.flatMap((t) => tripRules(t, chk))], currency: "USD", from: "2027-02-01", to: "2027-03-31", today: "2027-01-31", scenario: { name: "s" }, rates: [] });
    expect(f.months[0]!.recurringMinor).toBeGreaterThanOrEqual(150_000);       // rent in February
    expect(f.months[1]!.oneTimeMinor).toBe(30_000 + 5 * 8_000);               // flight + 5 nights in March
    expect(remainingDays(ws.presence, "2026-12-31")).toBe(80);               // 10 past days counted
    const again = parseNorthTemplate(rows, "tpl-2", ws);
    expect(again.counts).toMatchObject({ accounts: 0, transactions: 0, rules: 0, trips: 0, presence: 0 });
    expect(again.counts.duplicates).toBeGreaterThan(0);
    expect(JSON.stringify(applyTemplate(ws, again))).toBe(JSON.stringify(ws));
    // bad rows are quarantined with a reason, never guessed
    const bad = parseNorthTemplate(parseCsv([NORTH_TEMPLATE_HEADER, "transaction,2027-02-30,,X,-1.00,Everyday Checking,,,,,,,", "rocket,2027-01-01,,X,1,,,,,,,,", "recurring,2027-01-01,,Gym,-40,Everyday Checking,,,fortnightly-ish,,,,"].join("\n")), "tpl-3", ws);
    expect(bad.quarantined.map((q) => q.reason).join(" | ")).toMatch(/date.*\|.*type.*\|.*frequency/i);
  });
});

describe("bank CSV with account and category columns", () => {
  const accounts: Account[] = [
    { id: "chk", kind: "checking", currency: "USD", name: "Everyday Checking" },
    { id: "card", kind: "card", currency: "USD", name: "Travel Card" },
  ];
  const map: CsvMapping = { name: "multi", date: "Date", dateFormat: "YYYY-MM-DD", payee: "Description", amount: "Amount", accountId: "chk", currency: "USD", negativeIsExpense: true, accountColumn: "Account", categoryColumn: "Category", accounts };

  it("Scenario: Import one file that covers several accounts and categories", () => {
    const csv = ["Date,Description,Amount,Account,Category", "2027-01-03,Grocer,-84.12,Travel Card,groceries", "2027-01-05,Employer,3100.00,everyday checking,income", "2027-01-06,Mystery,-5.00,Old Savings,misc"].join("\n");
    const p = previewImport(mapCsv(parseCsv(csv), map, "imp"), [], accounts);
    expect(p.ready.map((c) => [c.payee, c.accountId, c.category])).toEqual([["Grocer", "card", "groceries"], ["Employer", "chk", "income"]]);
    expect(p.quarantined).toEqual([{ row: 4, reason: expect.stringMatching(/unknown account.*Old Savings/i) }]);
    const tx = commitImport([], p);
    expect(tx.map((t) => t.category)).toEqual(["groceries", "income"]);
  });

  it("Scenario: Pair a card payment across separate imports", () => {
    const checking = previewImport(mapCsv(parseCsv("Date,Description,Amount,Account\n2027-01-10,PAYMENT TO CARD,-500.00,Everyday Checking"), map, "imp-a"), [], accounts);
    const after1 = commitImport([], checking);
    expect(after1[0]!.type).toBe("expense");                                  // looks like spending until its pair arrives
    const card = previewImport(mapCsv(parseCsv("Date,Description,Amount,Account\n2027-01-12,PAYMENT THANK YOU,500.00,Travel Card"), map, "imp-b"), after1, accounts);
    expect(card.matches).toHaveLength(1);
    expect(card.ready).toHaveLength(0);
    const after2 = commitImport(after1, card);
    expect(after2).toHaveLength(1);
    expect(after2[0]).toMatchObject({ type: "card-payment", postings: [{ accountId: "chk", amountMinor: -50_000 }, { accountId: "card", amountMinor: 50_000 }] });
    const s = snapshot(accounts, after2, "USD");
    expect(s.newExpenseMinor).toBe(0);
    expect(s.newIncomeMinor).toBe(0);
    // re-importing the card file is a duplicate, not a second payment
    const again = previewImport(mapCsv(parseCsv("Date,Description,Amount,Account\n2027-01-12,PAYMENT THANK YOU,500.00,Travel Card"), map, "imp-c"), after2, accounts);
    expect(again.duplicates).toHaveLength(1);
    expect(again.matches).toHaveLength(0);
  });
});

describe("downloadable template and ChatGPT prompt", () => {
  it("the shipped example imports cleanly and the prompt names the exact header", async () => {
    const { TEMPLATE_EXAMPLE, CHATGPT_PROMPT } = await import("../../apps/web/src/template-text.ts");
    const r = parseNorthTemplate(parseCsv(TEMPLATE_EXAMPLE), "t", { accounts: [], transactions: [], rules: [], trips: [], presence: [] });
    expect(r.quarantined).toEqual([]);
    expect(r.counts).toMatchObject({ accounts: 3, transactions: 2, rules: 4, recurring: 3, oneTime: 1, trips: 1, flights: 1, stays: 1, presence: 1 });
    expect(r.warnings).toEqual([]);
    const empty: Parameters<typeof applyTemplate>[0] = { accounts: [], transactions: [], rules: [], trips: [], presence: [] };
    const ws = applyTemplate(empty, r);
    expect(snapshot(ws.accounts, ws.transactions.filter((t) => t.date <= "2026-12-01"), "USD").debtMinor).toBe(80_000);
    expect(CHATGPT_PROMPT).toContain(NORTH_TEMPLATE_HEADER);
    expect(CHATGPT_PROMPT).toMatch(/do not estimate.*invent/i);
  });
});
