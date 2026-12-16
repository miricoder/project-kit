import { describe, expect, it } from "vitest";
import { addSpent, budgetRows, COSTS_TEMPLATE, guessKind, readCosts, readDate, spanWindow, type TimeWindow } from "@north/domain";

const at = "2027-03-03T10:00:00.000Z";
const trip: TimeWindow = { ...spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "trip", at), budget: { on: true, lines: [] } };
const other: TimeWindow = { ...spanWindow("span", "2027-06-04", "2027-06-20", "Barcelona", "bcn", at), budget: { on: true, lines: [] } };
const nobudget: TimeWindow = spanWindow("span", "2027-03-01", "2027-03-31", "March focus", "mar", at);
let n = 0;
const id = () => `c${++n}`;

describe("Upload costs and the template (slice 71)", () => {
  it("Scenario: Upload the template and bank costs to their windows", () => {
    const t = readCosts(COSTS_TEMPLATE, [trip, other]);
    expect(t.rows.map((r) => [r.text, r.amount, r.kind, r.windowId, r.day, r.how])).toEqual([
      ["Race ticket", 190, "event", "trip", undefined, "named"],
      ["Flight BER-GLA", 405, "flights", "trip", "2027-03-10", "named"],
      ["Gloves", 80, "other", "trip", undefined, "named"]]);
    const added = addSpent([trip, other], t.rows, at, id);
    expect(added.added).toBe(3);
    expect(budgetRows(added.windows[0]!).total).toEqual({ plan: 0, spent: 675, left: 0 });
    // A bank file: minus is money out, money in is skipped; the date finds the window, words find the kind.
    const bank = "Date,Description,Amount\n12/03/2027,TESCO GLASGOW,-18.40\n13/03/2027,FIRST BUS,-6\n01/03/2027,Salary,2500\n";   // day-first: 13/03
    const b = readCosts(bank, [trip, other, nobudget]);
    expect(b.skipped).toBe(1);
    expect(b.rows.map((r) => [r.text, r.amount, r.kind, r.windowId, r.day])).toEqual([
      ["TESCO GLASGOW", 18.4, "living", "trip", "2027-03-12"], ["FIRST BUS", 6, "travel", "trip", "2027-03-13"]]);
    expect([readDate("2027-03-12"), readDate("13/03/2027"), readDate("03/12/2027"), readDate("03/12/2027", true), readDate("02/30/2027"), readDate("soon")]).toEqual(["2027-03-12", "2027-03-13", "2027-03-12", "2027-12-03", null, null]);
    expect([guessKind("easyJet BER-GLA"), guessKind("Premier Inn Glasgow"), guessKind("Decathlon")]).toEqual(["flights", "stay", "other"]);
  });

  it("Scenario: Costs with no window wait, and duplicates are skipped", () => {
    const file = "date,description,amount\n2027-03-12,TESCO GLASGOW,-18.40\n2027-03-12,TESCO GLASGOW,-18.40\n2027-02-20,AMZN Mktp,-35\n2027-02-21,<script>x</script>,-5\nnot a date,Cafe,-3\n";
    const r = readCosts(file, [trip]);
    expect(r.rows.map((x) => [x.text, x.windowId ?? null, !!x.duplicate, !!x.error])).toEqual([
      ["TESCO GLASGOW", "trip", false, false], ["TESCO GLASGOW", "trip", true, false], ["AMZN Mktp", null, false, false],
      ["<script>x</script>", null, false, true], ["Cafe", null, false, true]]);
    const first = addSpent([trip], r.rows, at, id);
    expect(first.added).toBe(1);   // the second Tesco, the row with no window and the bad rows are left out
    const again = readCosts(file, first.windows);
    expect(again.rows[0]!.duplicate).toBe(true);   // already added last time
    expect(readCosts("a,b\n1,2\n", [trip]).error).toMatch(/date, description and amount/);
  });
});
