import { describe, expect, it } from "vitest";
import { acceptFind, addDays, balanceRecord, cadenceFromDates, cardMoves, editIncome, findIncome, guessType, incomeRows, netWorth, occurrences, payerKey, perUnit, scheduleFor, worthAhead, yearlyOf, type Account, type DayCost, type PlanItem, type Rule, type Transaction } from "@north/domain";

// SYNTHETIC data only: invented payers, amounts and accounts.
const today = "2027-06-20";
const pay = (id: string, date: string, minor: number, payee: string, accountId = "chk"): Transaction =>
  ({ id, type: "income", date, payee, status: "actual", postings: [{ accountId, amountMinor: minor }] });
const rule = (id: string, amountMinor: number, schedule: Rule["schedule"], extra: Partial<Rule> = {}): Rule =>
  ({ id, kind: "income", amountMinor, currency: "USD", accountId: "chk", schedule, certainty: "committed", ...extra });
const biweekly = (from: string, n: number, minor: number, payee: string) => Array.from({ length: n }, (_, i) => pay(`p${payee}${i}`, addDays(from, 14 * i), minor, payee));

describe("Slice 149: Money home (PBI 54)", () => {
  it("Scenario: Twice a month pays on both days", () => {
    const s = { type: "monthly" as const, day: 1, day2: 15 };
    expect(occurrences(rule("t", 1, s), "2027-01-01", "2027-02-28")).toEqual(["2027-01-01", "2027-01-15", "2027-02-01", "2027-02-15"]);
    expect(yearlyOf(rule("r", 100_000, s))).toBe(2_400_000);
    expect(occurrences(rule("t", 1, { type: "monthly", day: 15, day2: 31 }), "2027-02-01", "2027-02-28")).toEqual(["2027-02-15", "2027-02-28"]);
  });

  it("Scenario: NORTH reads how often pays come and guesses their kind", () => {
    expect(cadenceFromDates(["2027-01-01", "2027-01-08", "2027-01-15"])).toBe("week");
    expect(cadenceFromDates(["2027-01-01", "2027-01-15", "2027-01-29"])).toBe("2 weeks");
    expect(cadenceFromDates(["2027-01-01", "2027-01-15", "2027-02-01", "2027-02-15"])).toBe("twice a month");
    expect(cadenceFromDates(["2027-01-03", "2027-02-03", "2027-03-03"])).toBe("month");
    expect(cadenceFromDates(["2027-01-03", "2027-01-20", "2027-03-03"])).toBeNull();
    expect(cadenceFromDates(["2027-01-03", "2027-02-03"])).toBeNull();
  });

  it("Scenario: NORTH reads how often pays come and guesses their kind (the kind)", () => {
    expect(guessType("NORTHWIND PAYROLL DIR DEP", "2 weeks", [])).toBe("W-2");
    expect(guessType("BLUEBIRD LLC ACH", "month", ["2027-01-10"])).toBe("1099");
    expect(guessType("Zelle from Tenant", "month", ["2027-01-01", "2027-02-02"])).toBe("Rental");
    expect(guessType("Mystery", "month", ["2027-01-10"])).toBe("Other");
    expect(payerKey("NORTHWIND PAYROLL DIR DEP 06/12 #4411")).toBe(payerKey("Northwind Payroll DIR DEP 05/29 #4410"));
  });

  it("Scenario: A new income is found and asked once", () => {
    const txns = biweekly("2027-04-02", 6, 260_000, "NORTHWIND PAYROLL DIR DEP");
    const finds = findIncome({ transactions: txns, rules: [], streams: [], today });
    expect(finds).toHaveLength(1);
    const f = finds[0]!;
    expect(f.kind).toBe("new");
    expect(f.type).toBe("W-2");
    expect(f.rule!.schedule).toEqual({ type: "every-n-days", anchor: "2027-06-11", interval: 14 });
    expect(f.rule!.amountMinor).toBe(260_000);
    const after = acceptFind(f, { rules: [], streams: [], currency: "USD", today });
    expect(after.rules).toHaveLength(1);
    expect(after.streams[0]).toMatchObject({ ruleId: f.rule!.id, type: "W-2" });
    expect(findIncome({ transactions: txns, rules: after.rules, streams: after.streams, today })).toEqual([]);
    expect(findIncome({ transactions: txns, rules: [], streams: [], answered: [f.key], today })).toEqual([]);
  });

  it("needs 3 steady pays; ignores refunds, projected and future records", () => {
    const two = biweekly("2027-05-14", 2, 100_000, "ACME LLC");
    expect(findIncome({ transactions: two, rules: [], streams: [], today })).toEqual([]);
    const wild = [pay("a", "2027-03-01", 10_000, "Gig"), pay("b", "2027-04-01", 90_000, "Gig"), pay("c", "2027-05-01", 40_000, "Gig")];
    expect(findIncome({ transactions: wild, rules: [], streams: [], today })).toEqual([]);
    const future = biweekly("2027-06-25", 4, 100_000, "Later Co");
    expect(findIncome({ transactions: future, rules: [], streams: [], today })).toEqual([]);
  });

  it("Scenario: A raise and a stop are found on a known income", () => {
    const r = rule("inc:a", 120_000, { type: "monthly", day: 10 }, { name: "Bluebird consulting" });
    const raised = [pay("1", "2027-02-10", 120_000, "BLUEBIRD LLC"), pay("2", "2027-03-10", 120_000, "BLUEBIRD LLC"), pay("3", "2027-04-10", 135_000, "BLUEBIRD LLC"), pay("4", "2027-05-10", 135_000, "BLUEBIRD LLC")];
    const [change] = findIncome({ transactions: raised, rules: [r], streams: [], today: "2027-05-20" });
    expect(change).toMatchObject({ kind: "change", ruleId: "inc:a", payMinor: 135_000 });
    const after = acceptFind(change!, { rules: [r], streams: [], currency: "USD", today });
    expect(after.rules[0]!.amountMinor).toBe(135_000);
    const quiet = raised.slice(0, 2);
    const [stop] = findIncome({ transactions: quiet, rules: [r], streams: [], today: "2027-06-01" });
    expect(stop).toMatchObject({ kind: "stop", ruleId: "inc:a", date: "2027-03-10" });
    expect(acceptFind(stop!, { rules: [r], streams: [], currency: "USD", today }).rules[0]!.effectiveTo).toBe("2027-03-10");
  });

  it("Scenario: Rates from hour to year", () => {
    expect(perUnit(6_760_000, "year")).toBe(6_760_000);
    expect(perUnit(6_760_000, "quarter")).toBe(1_690_000);
    expect(Math.round(perUnit(6_760_000, "month"))).toBe(563_333);
    expect(perUnit(6_760_000, "week")).toBe(130_000);
    expect(Math.round(perUnit(6_760_000, "day"))).toBe(18_521);
    expect(perUnit(6_760_000, "hour")).toBe(3_250);
    expect(perUnit(6_760_000, "hour", 20)).toBe(6_500);
    const job = rule("inc:job", 260_000, { type: "every-n-days", anchor: "2027-01-01", interval: 14 }, { name: "Day job" });
    const old = rule("inc:old", 50_000, { type: "monthly", day: 1 }, { name: "Old gig", effectiveTo: "2027-01-31" });
    const soon = rule("inc:soon", 50_000, { type: "monthly", day: 1 }, { name: "New gig", effectiveFrom: "2027-09-01" });
    const { rows, runningYearMinor } = incomeRows([job, old, soon], [{ id: "s", ruleId: "inc:job", type: "W-2" }], { hours: { "inc:job": 37.5 } }, today);
    expect(rows.map((x) => x.state)).toEqual(["running", "not yet", "stopped"]);
    expect(rows[0]).toMatchObject({ type: "W-2", cadence: "2 weeks", yearMinor: 6_760_000, hoursPerWeek: 37.5 });
    expect(runningYearMinor).toBe(6_760_000);
  });

  it("Scenario: An income's pay, rhythm, kind, start and stop change and nothing else", () => {
    const job = rule("inc:job", 260_000, { type: "every-n-days", anchor: "2027-01-01", interval: 14 }, { name: "Day job" });
    const other = rule("inc:x", 1, { type: "monthly", day: 1 });
    const out = editIncome({ rules: [job, other], streams: [], ruleId: "inc:job", today, patch: { payMinor: 300_000, cadence: "twice a month", type: "W-2", end: "2027-12-31" } });
    expect(out.rules[1]).toBe(other);
    expect(out.rules[0]).toMatchObject({ amountMinor: 300_000, schedule: { type: "monthly", day: 1, day2: 16 }, effectiveTo: "2027-12-31" });
    expect(out.streams).toEqual([{ id: "stream-inc:job", ruleId: "inc:job", type: "W-2" }]);
    expect(() => editIncome({ rules: [job], streams: [], ruleId: "inc:job", today, patch: { start: "2027-08-01", end: "2027-07-01" } })).toThrow(/before the start/);
    expect(() => editIncome({ rules: [job], streams: [], ruleId: "inc:job", today, patch: { payMinor: 0 } })).toThrow(/above zero/);
    const restarted = editIncome({ rules: [{ ...job, effectiveTo: "2027-02-01" }], streams: [], ruleId: "inc:job", today, patch: { end: null } });
    expect(restarted.rules[0]!.effectiveTo).toBeUndefined();
    expect(scheduleFor("month", "2027-03-28")).toEqual({ type: "monthly", day: 28 });
  });

  it("Scenario: Card expenses move balances after they were set", () => {
    const accounts: Account[] = [
      { id: "chk", kind: "checking", currency: "USD", name: "Checking", card: { debitName: "Visa debit" } },
      { id: "sav", kind: "savings", currency: "USD", name: "Savings" },
      { id: "cc", kind: "card", currency: "USD", name: "Blue card" },
    ];
    const bal = { chk: 300_000, sav: 600_000, cc: -100_000 };
    expect(netWorth(accounts, bal, "USD")).toMatchObject({ worthMinor: 800_000, owedMinor: 100_000, parts: [{ id: "chk" }, { id: "sav" }, { id: "owed", minor: 100_000 }] });
    const cost = (id: string, day: string, amountMinor: number, cardId?: string, status: "spent" | "planned" = "spent"): DayCost =>
      ({ id, text: id, amountMinor, kind: "other", status, at: `${day}T12:00:00.000Z`, day, ...(cardId ? { cardId } : {}) });
    const item = { id: "day", costs: [cost("a", "2027-06-19", 5_000, "cc"), cost("b", "2027-06-21", 2_000, "chk:debit"), cost("c", "2027-06-21", 900, "cash"), cost("d", "2027-06-21", 700, "cc", "planned"), cost("e", "2027-06-21", 300)] } as unknown as PlanItem;
    const moves = cardMoves({ items: [item], asOf: { chk: "2027-06-20", cc: "2027-06-18" }, accounts });
    expect(moves).toEqual({ cc: -5_000, chk: -2_000 });
    expect(cardMoves({ items: [item], asOf: {}, balanceAt: { cc: "2027-06-19T13:00" }, accounts })).toEqual({ chk: -2_000 });
    expect(balanceRecord(accounts[2]!, 40_000, today)).toMatchObject({ id: "bal-cc-2027-06-20", type: "opening-balance", postings: [{ accountId: "cc", amountMinor: -40_000 }] });
    expect(balanceRecord(accounts[0]!, 40_000, today).id.startsWith("ob-")).toBe(false);
  });

  it("Scenario: Net worth ahead", () => {
    const line = worthAhead(1_000_000, 600_000, 400_000, { addMinor: 50_000, cutMinor: 0, goal: { minor: 300_000, inMonths: 6 } });
    expect(line).toHaveLength(13);
    expect(line[0]).toBe(1_000_000);
    expect(line[5]).toBe(1_000_000 + 250_000 * 5);
    expect(line[6]).toBe(1_000_000 + 250_000 * 6 - 300_000);
    expect(line[12]).toBe(1_000_000 + 250_000 * 12 - 300_000);
  });
});
