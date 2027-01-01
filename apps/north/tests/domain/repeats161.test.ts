import { describe, expect, it } from "vitest";
import { billAccountId, repeatRule } from "@north/domain";

/** Slice 161: a repeating plan cost becomes a bill paid from the right account, named with who it is paid to. */
describe("repeating plan costs (slice 161)", () => {
  const accounts = [{ id: "chk", kind: "checking" }, { id: "visa", kind: "credit" }];
  it("pays a credit card bill from the card, and debit, cash or none from checking", () => {
    expect(billAccountId("visa", accounts)).toBe("visa");
    expect(billAccountId("chk:debit", accounts)).toBe("chk");
    expect(billAccountId("cash", accounts)).toBe("chk");
    expect(billAccountId(undefined, accounts)).toBe("chk");
    expect(billAccountId("gone", accounts)).toBe("chk");
  });
  it("names the bill with who it is paid to and starts from the next due day", () => {
    const r = repeatRule({ id: "r1", name: "Rent", amountMinor: 191872, day: "2027-01-01", repeat: "monthly", accountId: "chk", payTo: "Landlord" })!;
    expect(r.name).toBe("Rent → Landlord");
    expect(r.category).toBe("Rent");
    expect(r.schedule).toEqual({ type: "monthly", day: 1 });
    expect(r.effectiveFrom).toBe("2027-01-02");
    expect(repeatRule({ id: "r2", name: "Rent", amountMinor: 1, day: "2027-01-01", repeat: "once", accountId: "chk" })).toBeNull();
  });
});
