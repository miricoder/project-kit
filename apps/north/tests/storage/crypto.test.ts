import { describe, expect, it } from "vitest";
import { createKey, deriveKey, encryptRecord, decryptRecord, newSalt, KDF_ITERATIONS, diffRecords } from "@north/storage";

describe("record encryption", () => {
  it("Scenario: Encrypt the web offline store (record envelope)", async () => {
    expect(KDF_ITERATIONS).toBeGreaterThanOrEqual(600_000);
    const { key, meta } = await createKey("correct horse synthetic");
    expect(key.extractable).toBe(false);
    const rec = await encryptRecord(key, "transactions/t1", 1, { payee: "Cafe Synthetic", amountMinor: -1250 });
    expect(JSON.stringify(rec)).not.toMatch(/Cafe|1250/);
    expect(await decryptRecord(key, rec)).toEqual({ payee: "Cafe Synthetic", amountMinor: -1250 });
    // unique nonce per write
    const again = await encryptRecord(key, "transactions/t1", 1, { payee: "Cafe Synthetic", amountMinor: -1250 });
    expect(again.iv).not.toBe(rec.iv);
    // tampering, record swapping and wrong passphrase all fail
    await expect(decryptRecord(key, { ...rec, ct: rec.ct.slice(0, -4) + "AAAA" })).rejects.toThrow();
    await expect(decryptRecord(key, { ...rec, id: "transactions/t2" })).rejects.toThrow();
    const wrong = await deriveKey("wrong passphrase!!", meta.salt, meta.iterations);
    await expect(decryptRecord(wrong, rec)).rejects.toThrow();
    expect(newSalt()).not.toBe(newSalt());
  });

  it("diffs collections into puts and deletes for the outbox", () => {
    const d = diffRecords(new Map([["a/1", "x"], ["a/2", "y"]]), new Map([["a/1", "x"], ["a/2", "z"], ["a/3", "w"]]));
    expect(d).toEqual({ put: ["a/2", "a/3"], del: [] });
    expect(diffRecords(new Map([["a/1", "x"]]), new Map())).toEqual({ put: [], del: ["a/1"] });
  });
});
