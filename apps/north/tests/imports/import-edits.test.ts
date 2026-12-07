/** Editing an import before approving it: any row, any column, re-checked by the import's own validation. Synthetic data only. */
import { describe, expect, it } from "vitest";
import {
  parseCsv, revalidateTemplate, revalidateCsv, rowStatuses, duplicateRows, toCsv, workingRows, rowSummary, applyTemplate,
  journeyPresence, remainingDays, NORTH_TEMPLATE_HEADER, type CsvMapping,
} from "@north/domain";

const empty = () => ({ accounts: [], transactions: [], rules: [], trips: [], presence: [] }) as Parameters<typeof applyTemplate>[0];
const file = () => parseCsv([NORTH_TEMPLATE_HEADER,
  "account,2027-01-01,,Checking,5000,,checking,,,,,,",                                  // row 2
  "recurring,2027-31-02,,Rent,-1500,Checking,,housing,monthly,,,,",                      // row 3: impossible date
  "flight,2027-06-01,,Home → Delta City,,,,,,Synthetic Summer,schengen,no,",             // row 4
  "flight,2027-06-10,,Delta City → Home,,,,,,Synthetic Summer,non-schengen,no,",         // row 5
  "transaction,2027-01-05,,Synthetic grocer,-42.10,Checking,,food,,,,,",                 // row 6
].join("\n"));
const set = (rows: string[][], row: number, col: string, v: string) => {
  const j = rows[0]!.indexOf(col); return rows.map((r, i) => (i === row - 1 ? r.map((c, k) => (k === j ? v : c)) : r));
};
const statuses = (rows: string[][], excluded = new Set<number>(), confirmed = new Set<string>()) => {
  const r = revalidateTemplate(rows, excluded, "t", empty());
  return { r, s: rowStatuses({ rowCount: rows.length, excluded, quarantined: r.quarantined, warnings: r.warnings, duplicateRows: duplicateRows(r.transactions), confirmed }) };
};

describe("editing an import before approving it", () => {
  it("Scenario: Edit a row during import and see it re-checked", () => {
    const rows = file();
    const before = statuses(rows);
    expect(before.s.get(3)).toMatchObject({ state: "rejected" });
    expect(before.s.get(3)!.reasons[0]).toMatch(/date/i);
    expect([2, 4, 5, 6].map((n) => before.s.get(n)!.state)).toEqual(["ready", "ready", "ready", "ready"]);
    // Fix the date: the row is now imported, by the same validation as a fresh file.
    const fixed = statuses(set(rows, 3, "date", "2027-02-01"));
    expect(fixed.s.get(3)).toEqual({ state: "ready", reasons: [] });
    expect(fixed.r.counts.recurring).toBe(1);
    // Change a flight's zone and the Schengen days follow.
    const days = (rs: string[][]) => 90 - remainingDays(journeyPresence(applyTemplate(empty(), revalidateTemplate(rs, new Set(), "t", empty())).trips), "2027-06-30");
    expect(days(rows)).toBe(10);
    expect(days(set(rows, 4, "zone", "non-schengen"))).toBe(0);
  });

  it("Scenario: Leave a row out of an import", () => {
    const rows = file();
    const { r, s } = statuses(rows, new Set([6]));
    expect(s.get(6)!.state).toBe("left-out");
    expect(r.counts.transactions).toBe(0);
    // Row numbers stay as the owner sees them even with a row left out above another.
    const later = statuses(rows, new Set([2, 4]));
    expect(later.s.get(3)!.state).toBe("rejected");
    expect(later.r.quarantined.map((q) => q.row)).toContain(3);
  });

  it("Scenario: Add a missing row during import", () => {
    const rows = [...file(), ["schengen", "2027-03-01", "2027-03-05", "", "", "", "", "", "", "", "schengen", "", ""]];
    const { r, s } = statuses(rows);
    expect(s.get(7)!.state).toBe("ready");
    expect(r.counts.presence).toBe(1);
    // A half-filled new row says what is missing.
    const half = statuses([...file(), ["stay", "2027-06-02", "", "Delta City", "", "", "", "", "", "Synthetic Summer", "schengen", "", ""]]);
    expect(half.s.get(7)!.state).toBe("rejected");
    expect(half.s.get(7)!.reasons[0]).toMatch(/end_date/);
  });

  it("Scenario: Confirm a warning without changing the row", () => {
    const rows = [...file(), ["recurring", "2027-02-10", "", "AAA-BBB flight", "-300", "Checking", "", "airfare", "once", "", "", "", ""]];
    const before = statuses(rows);
    expect(before.s.get(7)!.state).toBe("warning");
    const reason = before.s.get(7)!.reasons[0]!;
    expect(statuses(rows, new Set(), new Set([`7|${reason}`])).s.get(7)).toEqual({ state: "ready", reasons: [] });
  });

  it("Scenario: Download the corrected file and re-import it", () => {
    const rows = set(file(), 3, "date", "2027-02-01");
    const csv = toCsv(workingRows(rows, new Set([6])).rows);
    const again = parseCsv(csv);
    expect(again).toHaveLength(5);
    expect(again[2]![1]).toBe("2027-02-01");
    // Commas, quotes and new lines survive the round trip.
    expect(parseCsv(toCsv([["a", "b"], ['Say "hi", then', "two\nlines"]]))[1]).toEqual(['Say "hi", then', "two\nlines"]);
    // Re-importing the corrected file after approving adds nothing twice.
    const ws = applyTemplate(empty(), revalidateTemplate(again, new Set(), "t1", empty()));
    const second = revalidateTemplate(again, new Set(), "t2", ws);
    expect(second.rules).toEqual([]);
    expect(second.counts.flights).toBe(0);
    expect(second.counts.duplicates).toBeGreaterThan(0);
    expect(second.transactions.ready).toEqual([]);
  });

  it("Scenario: Fix a bank CSV row before importing", () => {
    // Any column layout: a bank export with its own headers.
    const rows = parseCsv(["Posted,Merchant,Value", "01/05/2027,Synthetic cafe,-4.50", "13/45/2027,Synthetic shop,-20.00", "01/07/2027,Synthetic salary,2500"].join("\n"));
    const map = { name: "custom", date: "Posted", payee: "Merchant", amount: "Value", dateFormat: "MM/DD/YYYY", accountId: "chk", negativeIsExpense: true, currency: "USD", accounts: [] } as unknown as CsvMapping;
    const accts = [{ id: "chk", kind: "checking" as const, currency: "USD", name: "Checking" }];
    map.accounts = accts;
    const p1 = revalidateCsv(rows, new Set(), map, "b", "bank.csv", [], accts);
    expect(p1.quarantined.map((q) => q.row)).toEqual([3]);
    const fixed = rows.map((r, i) => (i === 2 ? ["01/06/2027", r[1]!, r[2]!] : r));
    const p2 = revalidateCsv(fixed, new Set(), map, "b", "bank.csv", [], accts);
    expect(p2.quarantined).toEqual([]);
    expect(p2.ready.map((c) => c.source.row)).toEqual([2, 3, 4]);
    // Leaving the salary row out keeps the others' row numbers.
    const p3 = revalidateCsv(fixed, new Set([2]), map, "b", "bank.csv", [], accts);
    expect(p3.ready.map((c) => c.source.row)).toEqual([3, 4]);
    expect(rowSummary(rows[0]!, rows[1]!)).toBe("01/05/2027 · Synthetic cafe · -4.50");
  });
});
