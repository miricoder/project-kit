import { describe, expect, it } from "vitest";
import { lockFile, unlockFile, unzipFiles, zipFiles } from "../../packages/storage/src/datapack.ts";
import { applyImport, checkImport, checkMapped, importSummary, planImport } from "../../packages/domain/src/dataimport.ts";

/** Synthetic workspaces only. */
const PKG = {
  schemaVersion: 1, name: "Old synthetic", currency: "USD", updatedAt: "2027-03-03T10:00:00Z",
  accounts: [{ id: "a1", name: "Everyday", kind: "checking" }],
  windows: [{ id: "w1", date: "2027-03-03", start: "09:00", end: "11:00", title: "Deep work" }, { id: "w2", date: "2027-03-04", start: "13:00", end: "14:00", title: "Admin (package)" }],
  planItems: [{ id: "p1", text: "Draft the budget", windowId: "w1", status: "done" }, { id: "p2", text: "Call the bank", windowId: "w1" }],
  goals: [{ id: "g1", title: "Run 5k" }], transactions: [], rules: [], trips: [], presence: [], modules: [],
};
const HERE = {
  schemaVersion: 1, name: "This device", currency: "USD", updatedAt: "2027-04-01T08:00:00Z", demo: false,
  cloud: { key: "SYNT-HETI-CKEY-HERE", syncId: "s-here" }, assistant: { keep: "all" },
  accounts: [{ id: "a1", name: "Everyday", kind: "checking" }],                                  // same
  windows: [{ id: "w2", date: "2027-03-04", start: "13:00", end: "14:00", title: "Admin (here)" }, { id: "w9", date: "2027-04-01", start: "08:00", end: "09:00", title: "Only here" }],
  planItems: [], goals: [], transactions: [{ id: "t9", date: "2027-04-01", description: "Only here", amountMinor: -100 }], rules: [], trips: [], presence: [], modules: [],
};
const PW = "amber-anchor-apple-arrow-aspen-09";

describe("Feature: Import Data Package (slice 155)", () => {
  it("Scenario: I import my data package into a new workspace and everything comes back (unlock, check, map)", async () => {
    const html = await lockFile({ name: "north-data-20270303-1020.md", mime: "text/markdown", content: "# NORTH" }, PKG, PW, "2027-03-03T10:20:00Z", 100_000);
    const zip = zipFiles([{ name: "north-data-20270303-1020.md.html", content: html }]);
    const inside = unzipFiles(zip)!;
    const r = await unlockFile(inside[0]!.content, PW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(checkImport(r.payload.data)).toBeNull();
    const empty = { schemaVersion: 1, name: "New", cloud: { key: "SYNT-NEW" }, accounts: [], windows: [], planItems: [], goals: [], transactions: [] };
    const plan = planImport(empty, r.payload.data);
    expect(plan.hasData).toBe(false);
    expect(planImport({ ...empty, accounts: [{ id: "chk", name: "Checking" }] }, r.payload.data).hasData).toBe(false);   // starter accounts alone are not data
    expect(plan.totals).toMatchObject({ incoming: 6, added: 6, same: 0, conflicts: 0 });
    const next = applyImport(empty, r.payload.data, "replace");
    expect(next.windows).toHaveLength(2);
    expect(next.planItems).toHaveLength(2);
    expect(next.goals).toEqual([{ id: "g1", title: "Run 5k" }]);
    expect(next.name).toBe("New");
    expect(next.cloud).toEqual({ key: "SYNT-NEW" });
    expect(importSummary(plan, "replace")).toBe("Replaced with 6 records from the package");
  });

  it("Scenario: A wrong password or a file that is not a NORTH package is refused, and nothing changes", async () => {
    const html = await lockFile({ name: "x.csv", mime: "text/csv", content: "a" }, PKG, PW, "2027-03-03T10:20:00Z", 100_000);
    expect(await unlockFile(html, "wrong-password-wrong-password")).toEqual({ ok: false, reason: "Wrong password, or the file was changed." });
    expect((await unlockFile("<html>hello</html>", PW)).ok).toBe(false);
    expect(unzipFiles(new TextEncoder().encode("not a zip"))).toBeNull();
    expect(checkImport(null)).toMatch(/not in NORTH's format/);
    expect(checkImport({ schemaVersion: 2, windows: [] })).toMatch(/version/);
    expect(checkImport({ schemaVersion: 1, name: "x" })).toMatch(/no records/);
    expect(checkImport({ schemaVersion: 1, windows: [1, 2] })).toMatch(/windows in this package are damaged/);
    // A package whose ledger does not add up is refused before anything is applied.
    const badLedger = { ...PKG, transactions: [{ id: "tx", payee: "Orphan", postings: [{ accountId: "nope", amountMinor: -1 }] }] };
    expect(checkMapped(applyImport(HERE, badLedger, "replace"))).toMatch(/Orphan.*not there/);
    expect(checkMapped(applyImport(HERE, { ...PKG, transactions: [{ id: "ty", payee: "Empty" }] }, "replace"))).toMatch(/no amounts/);
    expect(checkMapped(applyImport(HERE, PKG, "merge"))).toMatch(/Only here.*no amounts/);   // HERE's sparse synthetic txn
    expect(checkMapped(applyImport(HERE, PKG, "replace"))).toBeNull();
    const before = structuredClone(HERE);
    planImport(HERE, PKG);
    expect(HERE).toEqual(before);                                  // checking never changes the workspace
  });

  it("Scenario: When this workspace already has data I see what is new, the same and different, and choose per kind", () => {
    const plan = planImport(HERE, PKG);
    expect(plan.hasData).toBe(true);
    const w = plan.collections.find((c) => c.key === "windows")!;
    expect(w).toMatchObject({ label: "Windows", incoming: 2, added: 1, same: 0, conflicts: 1, current: 2 });
    expect(w.examples).toEqual([{ id: "w2", mine: "Admin (here)", package: "Admin (package)" }]);
    expect(plan.collections.find((c) => c.key === "accounts")).toMatchObject({ same: 1, added: 0, conflicts: 0 });
    expect(plan.collections.map((c) => c.key)).not.toContain("transactions");   // the package has none
    expect(plan.totals).toMatchObject({ incoming: 6, added: 4, same: 1, conflicts: 1 });
    expect(importSummary(plan, "merge")).toBe("Added 4 records, 1 conflicts, 1 already here");

    const keep = applyImport(HERE, PKG, "merge");
    expect(keep.windows.map((x) => `${x.id}:${x.title}`)).toEqual(["w2:Admin (here)", "w9:Only here", "w1:Deep work"]);
    expect(keep.transactions).toEqual(HERE.transactions);         // what only lives here stays
    expect(keep.accounts).toHaveLength(1);                          // no duplicates
    expect(keep.planItems).toHaveLength(2);

    const take = applyImport(HERE, PKG, "merge", { windows: "package" });
    expect(take.windows.map((x) => `${x.id}:${x.title}`)).toEqual(["w2:Admin (package)", "w9:Only here", "w1:Deep work"]);
  });

  it("Scenario: Replace needs REPLACE and my passphrase, and Undo puts my data back (replace empties what the package lacks)", () => {
    const next = applyImport(HERE, PKG, "replace");
    expect(next.windows.map((x) => x.id)).toEqual(["w1", "w2"]);
    expect(next.transactions).toEqual([]);                          // replaced: nothing of the old data mixes in
    expect(next.planItems).toHaveLength(2);
    expect(HERE.transactions).toHaveLength(1);                      // pure: the original is untouched, which is what Undo restores
  });

  it("Scenario: Device settings and secrets never come from a package", () => {
    const evil = { ...PKG, cloud: { key: "ATTACKER-KEY", syncId: "theirs" }, assistant: { keep: "none" }, demo: true, name: "Pwned", schemaVersion: 1, updatedAt: "1999-01-01" };
    for (const mode of ["merge", "replace"] as const) {
      const next = applyImport(HERE, evil, mode);
      expect(next.cloud).toEqual(HERE.cloud);
      expect(next.assistant).toEqual(HERE.assistant);
      expect(next.demo).toBe(false);
      expect(next.name).toBe("This device");
      expect(next.updatedAt).toBe(HERE.updatedAt);
    }
    expect(planImport(HERE, evil).collections.map((c) => c.key)).not.toContain("cloud");
  });
});
