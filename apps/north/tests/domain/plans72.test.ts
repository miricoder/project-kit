import { describe, expect, it } from "vitest";
import { addCost, approveBudget, budgetRows, claudeBrief, costLine, estimateLines, missingKinds, readClaudeReply, spanWindow, type TimeWindow } from "@north/domain";

const at = "2027-03-03T10:00:00.000Z";
const trip: TimeWindow = addCost({ ...spanWindow("span", "2027-03-10", "2027-03-15", "Hyrox Glasgow", "trip", at), where: "Glasgow, United Kingdom", budget: { on: true, lines: [] } },
  costLine("t", at, "Race ticket", 190, "event", undefined, "spent")!);
const REPLY = `Here are prices I found:
COST | flights | Return flight BER-GLA, economy | $420 | 2027-03-10 | https://www.easyjet.com/en/
- COST | stay | Hotel near SEC, 5 nights | 900 | all | https://www.booking.com/x
COST | living | Food, 6 days | 450 | whole | notes
COST | travel | Airport bus and taxis | 120 | 2027-03-11 | javascript:alert(1)
COST | spaceship | Rocket | 5 | all | x
COST | other | <img src=x onerror=alert(1)> | 10 | all | x
COST | other | Gloves | free | all | x`;

describe("Ask Claude for prices (slice 72)", () => {
  it("Scenario: Ask Claude with a brief that shares only the trip", () => {
    expect(missingKinds(trip)).toEqual(["flights", "stay", "living", "travel"]);
    const b = claudeBrief(trip, { from: "Berlin", kinds: ["flights", "stay"], party: 1 });
    expect(b).toContain("Trip: Glasgow, United Kingdom · Mar 10, 2027 – Mar 15, 2027 (6 days, 5 nights)");
    expect(b).toContain("From: Berlin");
    expect(b).toContain("Already planned or booked: Race ticket ($190, paid)");
    expect(b).toContain("Need prices for: flights, stay");
    expect(b).toContain("COST | kind | what | amount | day | source");
    expect(b).not.toMatch(/balance|account|checking|\bdebt\b/i);
  });

  it("Scenario: Claude's reply lands as estimates until approved", () => {
    const r = readClaudeReply(REPLY, trip);
    expect(r.lines).toEqual([
      { kind: "flights", text: "Return flight BER-GLA, economy", amount: 420, day: "2027-03-10", source: "easyjet.com" },
      { kind: "stay", text: "Hotel near SEC, 5 nights", amount: 900, source: "booking.com" },
      { kind: "living", text: "Food, 6 days", amount: 450 },
      { kind: "travel", text: "Airport bus and taxis", amount: 120, day: "2027-03-11" }]);
    expect(r.problems).toHaveLength(3);   // unknown kind, markup, an amount that is not a price
    let w = trip; let n = 0;
    for (const l of estimateLines(r.lines, at, () => `e${++n}`)) w = addCost(w, l);
    expect(budgetRows(w).estimates).toBe(4);
    expect(w.budget!.lines.find((l) => l.kind === "flights")!.note).toBe("Claude · easyjet.com");
    expect(budgetRows(w).total).toEqual({ plan: 1890, spent: 190, left: 1890 });
    expect(budgetRows(approveBudget(w, at)).estimates).toBe(0);
    expect(readClaudeReply("Sorry, I can't browse.", trip).problems).toEqual(["No COST lines found. Paste Claude's whole reply."]);
  });
});
