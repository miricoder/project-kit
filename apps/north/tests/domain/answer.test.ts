import { describe, expect, it } from "vitest";
import { demoWorkspace } from "@north/test-fixtures";
import { answerLocally } from "../../apps/web/src/answer.ts";

// Owner feedback 2026-12-07: with no model connected, Ask NORTH repeated one fixed paragraph
// whatever the question. It must answer the question asked, from the data (synthetic here).
const today = "2026-12-07";
const ws = demoWorkspace(today, "2026-12-07T00:00:00Z");
const ask = (q: string) => answerLocally(ws, today, q);

describe("Ask NORTH without a model", () => {
  it("Scenario: Ask NORTH a specific question without a model", () => {
    const trip = ask("How much will the Synthport conference cost?");
    expect(trip.topic).toBe("trip");
    expect(trip.text).toMatch(/^Synthport conference \(/);
    expect(trip.text).toMatch(/Counted in the forecast: \$/);
    expect(ask("How many Schengen days do I have left?").text).toMatch(/of 90 Schengen days left/);
    const bal = ask("What is my checking balance?");
    expect(bal.topic).toBe("balances");
    expect(bal.text).toMatch(/Demo Checking: \$/);
    expect(bal.text).toMatch(/Demo Card: \$[\d,.]+ owed/);
    const groceries = ask("How much did I spend on groceries?");
    expect(groceries.topic).toBe("spending");
    expect(groceries.text).toMatch(/Actual, the last 30 days: \$[\d,.]+ across \d+ transactions?/);
    const rent = ask("How much do I pay for rent?");
    expect(rent.text).toMatch(/Rent \(demo\): \$1,850\.00 monthly, next/);
    expect(ask("What bills are due next week?").topic).toBe("bills");
    expect(ask("What is my income?").text).toMatch(/Salary \(demo\)/);
    expect(ask("Explain my forecast").text).toMatch(/bills and recurring .* daily living/);
    // Different questions, different answers: never one fixed paragraph.
    const texts = ["How much is the Synthport conference?", "Schengen days?", "checking balance", "groceries spending", "bills due", "my income"].map((q) => ask(q).text);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("Scenario: Say so when a question cannot be answered without a model", () => {
    const r = ask("Should I learn Italian this winter?");
    expect(r.topic).toBe("unknown");
    expect(r.text).toMatch(/could not match that question to your data/);
    expect(r.text).toMatch(/won't guess/);
  });
});

describe("Today's reserve sentence", () => {
  it("Scenario: Today says when checking is already below the reserve", async () => {
    const { story } = await import("../../apps/web/src/derive.ts");
    const high = { ...ws, accounts: ws.accounts.map((a) => (a.kind === "checking" ? { ...a, reserveMinor: 50_000_00 } : a)) };
    const s = story(high, today);
    expect(s.sentence).toMatch(/^Checking is \$[\d,]+ today, already below your \$50,000 reserve\.$/);
    expect(story(ws, today).sentence).not.toMatch(/already below/);
  });
});

describe("Ask NORTH about goals", () => {
  it("Scenario: Ask NORTH about a goal", () => {
    const r = ask("Have I decided on the festival?");
    expect(r.topic).toBe("goal");
    expect(r.text).toMatch(/^Demo festival week: Waiting \(waiting for tickets to go on sale\)/);
    expect(r.text).toMatch(/Not counted in the forecast/);
    expect(ask("Which goals are still undecided?").text).toMatch(/Still to decide: .*Demo festival week.*Maybe: sample marathon/);
  });
});
