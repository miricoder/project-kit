import { describe, expect, it } from "vitest";
import { checkReceipt, guessClass, learnedClasses, parseReceipt, withReceipt, type PlanItem, type Receipt } from "@north/domain";

// Synthetic only (slice 143): text as the on-phone reader returns it for a made-up receipt.
const TEXT = `DEMO MART #0412

123 SAMPLE ST

DISH SOAP 240Z 3.49
GLASS WIPES 4.99
AA BATTERIES 8PK 9.99
BANANAS 2.1LB @0.59 1.24
COUPON BANANAS -0.20
TOOTHPASTE 2.79 T
SUBTOTAL 22.30
TAX 8.25% 1.84
TOTAL 24.14
VISA ****1111 24.14
CHANGE 0.00`;

describe("slice 143: a store run from a receipt", () => {
  it("Scenario: The lines read from a receipt add up to its printed subtotal and total, or the difference is shown", () => {
    const r = parseReceipt(TEXT);
    expect(r.store).toBe("DEMO MART #0412");
    expect(r.lines).toEqual([
      { text: "DISH SOAP 240Z", priceMinor: 349 }, { text: "GLASS WIPES", priceMinor: 499 }, { text: "AA BATTERIES 8PK", priceMinor: 999 },
      { text: "BANANAS 2.1LB @0.59", priceMinor: 104 }, { text: "TOOTHPASTE", priceMinor: 279 }]);
    expect([r.subtotalMinor, r.taxMinor, r.totalMinor]).toEqual([2230, 184, 2414]);
    expect(checkReceipt(r)).toEqual({ linesMinor: 2230, against: "subtotal", expectMinor: 2230, diffMinor: 0, totalDiffMinor: 0, ok: true });
    // One price misread: the difference is shown, never hidden.
    const bad = { ...r, lines: r.lines.map((l, i) => (i === 0 ? { ...l, priceMinor: 849 } : l)) };
    expect(checkReceipt(bad)).toMatchObject({ diffMinor: 500, ok: false });
    // A total that does not match subtotal and tax.
    expect(checkReceipt({ ...r, totalMinor: 2420 })).toMatchObject({ diffMinor: 0, totalDiffMinor: -6, ok: false });
    // No subtotal: checked against the total less tax. Nothing printed: nothing to check against.
    expect(checkReceipt({ lines: r.lines, taxMinor: 184, totalMinor: 2414 })).toMatchObject({ against: "total", expectMinor: 2230, ok: true });
    expect(checkReceipt({ lines: r.lines })).toMatchObject({ ok: false, diffMinor: 0 });
    expect(checkReceipt({ lines: r.lines }).against).toBeUndefined();
  });

  it("Scenario: Each line gets a purchase class, learned from my corrections, and approving adds the lines as bought", () => {
    expect(["DISH SOAP 240Z", "BANANAS 2.1LB", "TOOTHPASTE", "AA BATTERIES 8PK", "GIFT BOX"].map((t) => guessClass(t))).toEqual(["Household", "Groceries", "Personal care", "Household", "Other"]);
    const earlier: Receipt = { id: "r0", at: "2027-03-01T10:00:00.000Z", lines: [
      { id: "a", text: "AA BATTERIES 4PK", priceMinor: 599, cls: "Electronics" }, { id: "b", text: "GIFT BOX", priceMinor: 300, cls: "Other", guessed: true }] };
    const learned = learnedClasses([earlier]);
    expect(guessClass("AA BATTERIES 8PK", learned)).toBe("Electronics");
    // A guess I did not correct is not learned from.
    expect(learned.has("GIFT")).toBe(false);

    const plan = { id: "p1", kind: "task", text: "Store run", storeRun: true, actions: [{ id: "x", text: "Milk", at: "2027-03-03T15:00:00.000Z" }], createdAt: "2027-03-03T15:00" } as unknown as PlanItem;
    const r: Receipt = { id: "r1", at: "2027-03-03T15:40:00.000Z", store: "DEMO MART", subtotalMinor: 848, taxMinor: 70, totalMinor: 918,
      lines: [{ id: "1", text: "DISH SOAP", priceMinor: 349, cls: "Household", guessed: true }, { id: "2", text: "GLASS WIPES", priceMinor: 499, cls: "Household" }] };
    const out = withReceipt(plan, r, "2027-03-03T15:41:00.000Z");
    expect(out.receipts).toEqual([r]);
    expect(out.actions!.map((a) => [a.text, a.done ?? false, a.priceMinor, a.cls])).toEqual([
      ["Milk", false, undefined, undefined], ["DISH SOAP", true, 349, "Household"], ["GLASS WIPES", true, 499, "Household"], ["Tax", true, 70, "Tax"]]);
    expect(out.costs!.map((c) => [c.text, c.amountMinor, c.status, c.kind])).toEqual([
      ["DISH SOAP", 349, "spent", "shopping"], ["GLASS WIPES", 499, "spent", "shopping"], ["Tax", 70, "spent", "shopping"]]);
    expect(out.costs!.reduce((s, c) => s + c.amountMinor, 0)).toBe(918);
  });
});
