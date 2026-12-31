import { describe, expect, it } from "vitest";
import { generatePassword, lockFile, packName, passwordStrength, unlockFile, unzipFiles, zipFiles } from "../../packages/storage/src/datapack.ts";
import { toCSV, toHTML, toMarkdown } from "../../packages/domain/src/dataexport.ts";

/** Synthetic workspace only. */
const WS = {
  schemaVersion: 1, name: "Synthetic", currency: "USD", updatedAt: "2027-03-03T10:00:00Z",
  cloud: { key: "SYNT-HETI-CKEY-SECRET", syncId: "x", emailPass: "never-export-me" },
  assistant: { keep: "all", log: [{ at: "x", text: "private" }] },
  accounts: [{ id: "a1", name: "Everyday", kind: "checking" }],
  transactions: [{ id: "t1", date: "2027-03-01", description: "=HYPERLINK(\"x\")", amountMinor: -1250, status: "posted" }, { id: "t2", date: "2027-03-02", description: "Coffee, \"large\"", amountMinor: -450 }],
  windows: [{ id: "w1", date: "2027-03-03", start: "09:00", end: "11:00", title: "Deep work" }],
  planItems: [{ id: "p1", text: "Draft the budget", windowId: "w1", status: "done" }, { id: "p2", text: "Call the bank", windowId: "w1" }],
  goals: [], rules: [], trips: [], presence: [], modules: [],
};
const PW = "amber-anchor-apple-arrow-aspen-07";

describe("Feature: Kill The Data exports (slice 154)", () => {
  it("Scenario: The reports hold every collection, and CSV cells cannot run as formulas (Markdown nests, HTML escapes)", () => {
    const md = toMarkdown(WS, "2027-03-03T10:20", "Synthetic");
    expect(md).toMatch(/^# NORTH data export/);
    expect(md).toMatch(/### Deep work — 2027-03-03–11:00\n- \[x\] Draft the budget\n- \[ \] Call the bank/);
    expect(md).toMatch(/\| Coffee, "large" \| 2027-03-02 \| -4\.50 \| t2 \|/);
    const csv = toCSV(WS);
    expect(csv.split("\r\n")[0]).toBe("collection,id,name,date,amount,status,record");
    expect(csv).toContain(`transactions,t1,"'=HYPERLINK(""x"")",2027-03-01,-12.50,posted,`);
    expect(csv).toContain(`"Coffee, ""large"""`);
    const html = toHTML({ ...WS, accounts: [{ id: "a2", name: "<script>alert(1)</script>" }] }, "2027-03-03T10:20", "Synthetic");
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
  });

  it("Scenario: Each export is locked with my password and opens only with it (and never holds secrets)", async () => {
    const locked = await lockFile({ name: "north-data-20270303-1020.md", mime: "text/markdown", content: toMarkdown(WS, "now") }, WS, PW, "2027-03-03T10:20:00Z", 100_000);
    expect(locked).toMatch(/^<!DOCTYPE html>/);
    for (const secret of ["SYNT-HETI-CKEY-SECRET", "never-export-me", "Draft the budget", "private"]) expect(locked).not.toContain(secret);
    const bad = await unlockFile(locked, "wrong password entirely");
    expect(bad).toEqual({ ok: false, reason: "Wrong password, or the file was changed." });
    const ok = await unlockFile(locked, PW);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.payload.file.name).toBe("north-data-20270303-1020.md");
    expect(ok.payload.counts).toMatchObject({ transactions: 2, planItems: 2, windows: 1 });
    expect(ok.payload.data.cloud).toBeUndefined();
    expect(ok.payload.data.assistant).toBeUndefined();
    expect((ok.payload.data.planItems as unknown[]).length).toBe(2);
    // A changed byte is caught.
    const tampered = locked.replace(/"ct":"(.)/, (_m, c) => `"ct":"${c === "A" ? "B" : "A"}`);
    expect((await unlockFile(tampered, PW)).ok).toBe(false);
    expect((await unlockFile("<html>hello</html>", PW))).toEqual({ ok: false, reason: "This is not a NORTH data file." });
  });

  it("Scenario: The password meter and generator (weak refused, generated strong)", async () => {
    expect(passwordStrength("password123").ok).toBe(false);
    expect(passwordStrength("short").label).toBe("Too weak");
    expect(passwordStrength(PW)).toMatchObject({ ok: true, label: "Very strong" });
    const g = generatePassword();
    expect(g).toMatch(/^[a-z]+(-[a-z]+){4}-\d{2}$/);
    expect(passwordStrength(g).ok).toBe(true);
    await expect(lockFile({ name: "x", mime: "text/plain", content: "x" }, WS, "weakpass", "now")).rejects.toThrow(/stronger password/);
  });

  it("Scenario: the three files go in one zip named by date and time", () => {
    expect(packName(new Date(2027, 2, 3, 9, 5))).toBe("north-data-20270303-0905");
    const z = zipFiles([{ name: "a.md.html", content: "héllo" }, { name: "b.csv.html", content: "x,y" }]);
    expect([...z.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(unzipFiles(z)).toEqual([{ name: "a.md.html", content: "héllo" }, { name: "b.csv.html", content: "x,y" }]);
    expect(unzipFiles(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
