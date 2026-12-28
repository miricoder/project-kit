import { describe, expect, it } from "vitest";
import { answerBill, billQuestions, billQuestionText, occurrences, repeatRule, yearlyOf, type DayCost, type Rule, type Transaction } from "@north/domain";
import { demoWorkspace } from "@north/test-fixtures";

/**
 * Slice 135 (PBI 8.3, deck slide 14 "You say once; it asks, never guesses"): Once is the default; Repeats makes a
 * bill on its real due days; three months running near the same day asks once. Synthetic numbers only.
 */
const spend = (id: string, date: string, payee: string, amountMinor: number, accountId = "chk"): Transaction =>
  ({ id, type: "expense", date, payee, status: "actual", postings: [{ accountId, amountMinor: -amountMinor }] }) as Transaction;
const cost = (id: string, day: string, text: string, amountMinor: number): DayCost =>
  ({ id, day, text, amountMinor, kind: "other", status: "spent", at: `${day}T09:00` }) as DayCost;

describe("Repeats and the gentle question (slice 135)", () => {
  it("Scenario: Once is no bill; Repeats makes a bill on its real due days from the next one", () => {
    const base = { id: "r", name: "Rent", amountMinor: 120_000, day: "2027-04-01", accountId: "chk" };
    expect(repeatRule({ ...base, repeat: "once" })).toBeNull();
    const at = (r: Rule | null) => occurrences(r!, "2027-04-01", "2027-07-31");
    expect(at(repeatRule({ ...base, repeat: "monthly" }))).toEqual(["2027-05-01", "2027-06-01", "2027-07-01"]);
    expect(at(repeatRule({ ...base, repeat: "weekly" })).slice(0, 3)).toEqual(["2027-04-08", "2027-04-15", "2027-04-22"]);
    // Every 4 weeks is not monthly: four payments by the end of July, not three, and 13 in a year.
    const four = repeatRule({ ...base, repeat: "every-4-weeks" })!;
    expect(at(four)).toEqual(["2027-04-29", "2027-05-27", "2027-06-24", "2027-07-22"]);
    expect(yearlyOf(four)).toBe(120_000 * 13);
    expect(repeatRule({ ...base, repeat: "monthly" })).toMatchObject({ kind: "expense", certainty: "committed", name: "Rent", effectiveFrom: "2027-04-02", schedule: { type: "monthly", day: 1 } });
  });

  it("Scenario: A yearly bill lands once a year, and 29 February falls on the 28th in other years", () => {
    const r = repeatRule({ id: "y", name: "Insurance", amountMinor: 50_000, day: "2028-02-29", repeat: "yearly", accountId: "chk" })!;
    expect(r.schedule).toEqual({ type: "yearly", month: 2, day: 29 });
    expect(occurrences(r, "2028-01-01", "2031-12-31")).toEqual(["2029-02-28", "2030-02-28", "2031-02-28"]);
    expect(yearlyOf(r)).toBe(50_000);
  });

  it("Scenario: The same thing, about the same amount, near the same day, three months running asks once", () => {
    const transactions = [
      spend("p1", "2027-01-20", "PHONE CO 0120", 4_500), spend("p2", "2027-02-19", "Phone co", 4_400), spend("p3", "2027-03-21", "Phone Co.", 4_650),
      // Lunch: many a month, never a bill.
      spend("l1", "2027-02-03", "Lunch", 1_200), spend("l2", "2027-02-10", "Lunch", 1_300), spend("l3", "2027-03-03", "Lunch", 1_200), spend("l4", "2027-04-02", "Lunch", 1_100),
      // Gym: a month missed.
      spend("g1", "2026-12-05", "Gym", 3_000), spend("g2", "2027-02-05", "Gym", 3_000), spend("g3", "2027-03-05", "Gym", 3_000),
      // Taxi: amounts too far apart.
      spend("t1", "2027-01-10", "Taxi", 1_000), spend("t2", "2027-02-10", "Taxi", 2_500), spend("t3", "2027-03-10", "Taxi", 1_000),
    ];
    const dayCosts = [cost("d1", "2027-02-01", "Mobile data", 2_000), cost("d2", "2027-03-02", "Mobile data", 2_000), cost("d3", "2027-04-01", "Mobile data", 2_000)];
    const qs = billQuestions({ transactions, dayCosts, rules: [], today: "2027-04-10" });
    expect(qs.map(billQuestionText)).toEqual([
      "Mobile data, about $20, near the 1st, 3 months running. Make it a monthly bill?",
      "Phone Co., about $45, near the 20th, 3 months running. Make it a monthly bill?",
    ]);
    // Monthly bill: a bill from the day after the last one seen. Not a bill: never asked again, counts nothing.
    const phone = qs[1]!;
    const bill = answerBill(phone, "bill", "chk");
    expect(bill).toMatchObject({ kind: "expense", amountMinor: 4_500, schedule: { type: "monthly", day: 20 }, effectiveFrom: "2027-03-22", certainty: "committed" });
    expect(occurrences(bill, "2027-04-01", "2027-05-31")).toEqual(["2027-04-20", "2027-05-20"]);
    const not = answerBill(qs[0]!, "not", "chk");
    expect(occurrences(not, "2027-04-01", "2027-12-31")).toEqual([]);
    expect(billQuestions({ transactions, dayCosts, rules: [bill, not], today: "2027-04-10" })).toEqual([]);
    // Too old: the last one was in January.
    expect(billQuestions({ transactions: transactions.slice(0, 3), rules: [], today: "2027-06-01" })).toEqual([]);
  });

  it("Scenario: The demo has no line that looks like a new bill", () => {
    const ws = demoWorkspace("2027-04-01", "2027-04-01T09:00:00.000Z");
    expect(billQuestions({ transactions: ws.transactions, dayCosts: ws.dayCosts ?? [], rules: ws.rules, today: "2027-04-01" })).toEqual([]);
  });
});
