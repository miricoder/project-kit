import { describe, expect, it } from "vitest";
import { parseCsv, parseNorthTemplate, applyTemplate, pruneTemplateData, isNorthTemplate, NORTH_TEMPLATE_HEADER, type Rule } from "@north/domain";

const H = NORTH_TEMPLATE_HEADER;
type S = Parameters<typeof applyTemplate>[0];
const empty = (): S => ({ accounts: [], transactions: [], rules: [], trips: [], presence: [] }) as S;
const file = (rent: string) => [H,
  "account,2027-01-01,,Checking,5000,,checking,,,,,,",
  `recurring,2027-02-01,,Rent,${rent},Checking,,housing,monthly,,,,`,
  "transaction,2027-01-03,,Grocer,-80,Checking,,groceries,,,,,",
  "stay,2027-03-01,2027-03-04,Lisbon,90,Checking,,lodging,,Spring,schengen,no,",
].join("\n");

describe("importing an updated file", () => {
  it("Scenario: Re-import an updated file without double counting", () => {
    let ws = applyTemplate(empty(), parseNorthTemplate(parseCsv(file("-1500")), "tpl:a", empty()));
    const gym: Rule = { id: "rule-gym", name: "Gym", kind: "expense", amountMinor: 4000, currency: "USD", accountId: ws.accounts[0]!.id, schedule: { type: "monthly", day: 5 }, certainty: "committed" };
    ws = { ...ws, rules: [...ws.rules, gym] };
    // without replacing, an updated amount would be a second rent rule
    const naive = applyTemplate(ws, parseNorthTemplate(parseCsv(file("-1600")), "tpl:b", ws));
    expect(naive.rules.filter((r) => r.name === "Rent")).toHaveLength(2);
    // replace: prune earlier template data, then import against what is left
    const pruned = pruneTemplateData(ws);
    const next = applyTemplate(pruned, parseNorthTemplate(parseCsv(file("-1600")), "tpl:b", pruned));
    expect(next.rules.filter((r) => r.name === "Rent").map((r) => r.amountMinor)).toEqual([160_000]);
    expect(next.rules.find((r) => r.id === "rule-gym")).toBeDefined();
    expect(next.transactions.filter((t) => t.payee === "Grocer")).toHaveLength(1);
    expect(next.trips).toHaveLength(1);
    expect(next.accounts).toHaveLength(1);
    expect(next.transactions.filter((t) => t.type === "opening-balance")).toHaveLength(1);
  });

  it("Scenario: Accept renamed and reordered template columns", () => {
    const csv = ["Description,Type,Amount (USD),Date,Notes,Account Kind,Account,Frequency,End Date",
      "Checking,account,5000,2027-01-01,primary,checking,,,",
      "Rent,recurring,-1500,2027-02-01,,,Checking,monthly,",
      "Concert,recurring,-80,2027-03-01,,,Checking,,"].join("\n");
    const rows = parseCsv(csv);
    expect(isNorthTemplate(rows)).toBe(true);
    const r = parseNorthTemplate(rows, "tpl:x", empty());
    expect(r.quarantined).toEqual([]);
    expect(r.counts).toMatchObject({ accounts: 1, recurring: 1, oneTime: 1 });
    expect(r.warnings).toContainEqual({ row: 4, reason: expect.stringMatching(/no frequency.*one-time/i) });
  });
});
