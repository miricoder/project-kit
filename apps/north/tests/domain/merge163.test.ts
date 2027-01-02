import { describe, expect, it } from "vitest";
import { kindGroups, mergeAccounts, samePairs, type Account } from "@north/domain";

/** Slice 163: two accounts of a kind add up, and combining one into the other moves everything that points at it. */
const A = (id: string, kind: Account["kind"], name: string): Account => ({ id, kind, currency: "USD", name });
const accounts = [A("chk", "checking", "Checking"), A("cash", "cash", "Cash"), A("bank1", "checking", "Maple checking"), A("cash2", "cash", "Wallet")];

describe("accounts of one kind (slice 163)", () => {
  it("totals each kind and asks about pairs, keeping the account you named over a starter one", () => {
    const g = kindGroups(accounts, { chk: 503566, bank1: 299102, cash: 0, cash2: 80000 });
    expect(g.map((x) => [x.word, x.accounts.length, x.totalMinor])).toEqual([["Checking", 2, 802668], ["Cash", 2, 80000]]);
    const p = samePairs(accounts);
    expect(p.map((x) => `${x.drop.id}>${x.keep.id}`)).toEqual(["chk>bank1", "cash>cash2"]);
    expect(samePairs(accounts, ["chk>bank1"]).map((x) => x.key)).toEqual(["cash>cash2"]);
  });
  it("moves records, bills, costs and the last card, and drops only the emptied account's own balances", () => {
    const ws = {
      accounts,
      transactions: [
        { id: "bal-chk-2027-01-01", type: "opening-balance", postings: [{ accountId: "chk", amountMinor: 500000 }] },
        { id: "bal-bank1-2027-01-01", type: "opening-balance", postings: [{ accountId: "bank1", amountMinor: 299102 }] },
        { id: "t1", type: "expense", postings: [{ accountId: "chk", amountMinor: -1200 }] },
      ],
      rules: [{ id: "r1", accountId: "chk" }, { id: "r2", accountId: "cash" }],
      planItems: [{ id: "p1", costs: [{ id: "c1", cardId: "chk:debit" }] }],
      moneyAsk: { lastCardId: "chk:debit", balanceAt: { chk: "2027-01-01T10:00", bank1: "2027-01-01T10:00" } },
    };
    const { patch, moved } = mergeAccounts(ws, "chk", "bank1");
    expect(moved).toBe(4);
    expect(patch.accounts!.map((a) => a.id)).toEqual(["cash", "bank1", "cash2"]);
    expect(patch.transactions!.map((t) => t.id)).toEqual(["bal-bank1-2027-01-01", "t1"]);
    expect(patch.transactions![1]!.postings[0]!.accountId).toBe("bank1");
    expect((patch as typeof ws).rules.map((r) => r.accountId)).toEqual(["bank1", "cash"]);
    expect((patch as typeof ws).planItems[0]!.costs[0]!.cardId).toBe("bank1:debit");
    expect((patch as typeof ws).moneyAsk).toEqual({ lastCardId: "bank1:debit", balanceAt: { bank1: "2027-01-01T10:00" } });
    expect(() => mergeAccounts(ws, "chk", "cash")).toThrow();
  });
});
