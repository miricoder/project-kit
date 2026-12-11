import { describe, expect, it } from "vitest";
import { mergeWorkspaces, openWorkspace, sealWorkspace, syncHashes } from "@north/storage";

// Synthetic records only.
const base = {
  schemaVersion: 1, name: "Mine", livingPerDayMinor: 0, updatedAt: "t0",
  planItems: [{ id: "a", text: "Alpha" }, { id: "b", text: "Bravo" }, { id: "c", text: "Charlie" }],
  goals: [{ id: "g", name: "Synthetic 10K" }],
};

describe("Merging two devices (slice 34)", () => {
  it("Edits on both devices are kept and deletions follow", () => {
    const b = syncHashes(base);
    // Phone: edits a, deletes b, adds d. Laptop: edits c, adds e, renames the workspace.
    const phone = { ...base, planItems: [{ id: "a", text: "Alpha (phone)" }, { id: "c", text: "Charlie" }, { id: "d", text: "Delta" }] };
    const laptop = { ...base, name: "Mine (laptop)", updatedAt: "t9", cloud: { key: "k" }, planItems: [{ id: "a", text: "Alpha" }, { id: "b", text: "Bravo" }, { id: "c", text: "Charlie (laptop)" }, { id: "e", text: "Echo" }] };
    const { merged, changed } = mergeWorkspaces(laptop, phone, b);
    expect(changed).toBe(true);
    expect(Object.fromEntries((merged.planItems as Array<{ id: string; text: string }>).map((i) => [i.id, i.text]))).toEqual({ a: "Alpha (phone)", c: "Charlie (laptop)", d: "Delta", e: "Echo" });
    expect(merged.name).toBe("Mine (laptop)");
    // Per-device settings stay on the device.
    expect(merged.cloud).toEqual({ key: "k" });
    expect(merged.updatedAt).toBe("t9");
    // Deleted on one side but edited on the other: the edit wins.
    const edited = { ...base, planItems: [...base.planItems.slice(0, 1), { id: "b", text: "Bravo (edited)" }, base.planItems[2]!] };
    const deleted = { ...base, planItems: base.planItems.filter((i) => i.id !== "b") };
    expect((mergeWorkspaces(deleted, edited, b).merged.planItems as Array<{ id: string }>).map((i) => i.id)).toEqual(["a", "b", "c"]);
    // Nothing new on either side: nothing changes.
    expect(mergeWorkspaces(base, { ...base }, b).changed).toBe(false);
    // First link (no base) is a union; the same record on both sides keeps this device's version.
    const u = mergeWorkspaces({ ...base, planItems: [{ id: "a", text: "Mine" }] }, { ...base, planItems: [{ id: "a", text: "Theirs" }, { id: "z", text: "Zulu" }] }, {}).merged;
    expect(u.planItems).toEqual([{ id: "a", text: "Mine" }, { id: "z", text: "Zulu" }]);
    // Key order does not matter.
    expect(syncHashes({ planItems: [{ id: "a", x: 1, y: 2 }] })).toEqual(syncHashes({ planItems: [{ y: 2, x: 1, id: "a" }] }));
  });

  it("The synced copy is encrypted with the NORTH key", async () => {
    const sealed = await sealWorkspace({ ...base, cloud: { key: "ABCD-EFGH" } }, "ABCD-EFGH-JKLM-NPQR-STUV");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(atob(sealed.slice(3))).not.toContain("Alpha");
    const back = await openWorkspace(sealed, "ABCD-EFGH-JKLM-NPQR-STUV");
    expect(back).toEqual({ schemaVersion: 1, name: "Mine", livingPerDayMinor: 0, planItems: base.planItems, goals: base.goals });
    await expect(openWorkspace(sealed, "WRONG-KEY")).rejects.toThrow();
  });
});
