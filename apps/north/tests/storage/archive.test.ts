// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createArchive, readArchive, restoreWorkspace } from "@north/storage";
import { demoWorkspace, type Workspace } from "@north/test-fixtures";
import { prepareCapture } from "../../apps/web/src/capture.ts";
import { story } from "../../apps/web/src/derive.ts";

const ws = () => demoWorkspace("2026-11-29", "2026-11-29T10:00:00Z");
const PASS = "archive passphrase synthetic";

describe("backup and restore", () => {
  it("Scenario: Restore a portable backup", async () => {
    const original = ws();
    const bytes = await createArchive(original as never, PASS, { engineVersion: "0.6.0" });
    expect(new TextDecoder().decode(bytes)).not.toMatch(/Cafe Synthetic|Demo Checking|Synthport/);
    const r = await readArchive(bytes, PASS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.manifest.counts).toEqual({ accounts: 3, transactions: 7, rules: 6, trips: 3, presence: 1, modules: 0 });
    const restored = (await restoreWorkspace(null, r, { mode: "replace", backup: async () => undefined })) as unknown as Workspace;
    expect(restored.trips.flatMap((t) => t.stays.map((s) => s.id))).toEqual(original.trips.flatMap((t) => t.stays.map((s) => s.id)));
    expect(story(restored, "2026-11-29").projectedNet).toBe(story(original, "2026-11-29").projectedNet);
    // tampering anywhere is detected
    const json = JSON.parse(new TextDecoder().decode(bytes));
    for (const mutate of [(j: { ct: string }) => { j.ct = j.ct.slice(0, 40) + (j.ct[40] === "A" ? "B" : "A") + j.ct.slice(41); }, (j: { formatVersion: number }) => { j.formatVersion = 2; }, (j: { kdf: { iterations: number } }) => { j.kdf.iterations = 1; }]) {
      const copy = structuredClone(json); mutate(copy);
      const t = await readArchive(new TextEncoder().encode(JSON.stringify(copy)), PASS);
      expect(t.ok).toBe(false);
    }
    expect((await readArchive(new TextEncoder().encode("<script>alert(1)</script>"), PASS)).ok).toBe(false);
  });

  it("Scenario: Restore without overwriting the live workspace", async () => {
    const live = { ...ws(), transactions: [...ws().transactions, { id: "live-only", type: "expense" as const, date: "2026-11-28", payee: "Live Synthetic", postings: [{ accountId: "chk", amountMinor: -100 }] }] };
    const other = { ...ws(), rules: [...ws().rules, { id: "archive-only", kind: "expense" as const, amountMinor: 500, currency: "USD", accountId: "chk", schedule: { type: "monthly" as const, day: 3 }, certainty: "committed" as const }] };
    const r = await readArchive(await createArchive(other as never, PASS, { engineVersion: "0.6.0" }), PASS);
    if (!r.ok) throw new Error("archive");
    await expect(restoreWorkspace(live as never, r, { mode: undefined as never, backup: async () => undefined })).rejects.toThrow(/merge or replace/);
    const order: string[] = [];
    const backup = vi.fn(async () => { order.push("backup"); });
    const merged = (await restoreWorkspace(live as never, r, { mode: "merge", backup })) as unknown as Workspace;
    order.push("restored");
    expect(order).toEqual(["backup", "restored"]);
    expect(merged.transactions.some((t) => t.id === "live-only")).toBe(true);
    expect(merged.rules.some((x) => x.id === "archive-only")).toBe(true);
    const failing = vi.fn(async () => { throw new Error("disk full"); });
    await expect(restoreWorkspace(live as never, r, { mode: "replace", backup: failing })).rejects.toThrow(/backup/);
    const wrong = await readArchive(await createArchive(other as never, PASS, { engineVersion: "0.6.0" }), "wrong passphrase!!");
    expect(wrong).toEqual({ ok: false, reason: expect.stringMatching(/passphrase|corrupt/i) });
    expect(live.transactions.at(-1)!.id).toBe("live-only");               // live data untouched by failures
  });

  it("Scenario: Restore plans and goals from a backup", async () => {
    // Bug 20261207-NORTH-003 follow-up: a merge restore used to bring back finances only.
    const live = { ...ws(), planItems: [], planPages: [], goals: [] };
    const backed = { ...ws(), planItems: [{ id: "p1", kind: "task", text: "Synthetic plan", due: "2026-12-08", createdAt: "2026-11-29T10:00:00Z" }],
      planPages: [{ id: "pg1", name: "Week", template: "week", order: 0, placements: {}, strokes: [], links: [], createdAt: "2026-11-29T10:00:00Z" }] };
    const r = await readArchive(await createArchive(backed as never, PASS, { engineVersion: "0.8.0" }), PASS);
    if (!r.ok) throw new Error(r.reason);
    const merged = (await restoreWorkspace(live as never, r, { mode: "merge", backup: async () => undefined })) as unknown as Workspace;
    expect(merged.planItems!.map((p) => p.id)).toEqual(["p1"]);
    expect(merged.planPages!.map((p) => p.id)).toEqual(["pg1"]);
    expect(merged.goals!.map((g) => g.id)).toEqual(ws().goals!.map((g) => g.id));
  });

  it("Scenario: Export a redacted screenshot", () => {
    document.body.innerHTML = `<main id="v"><h2>Today</h2><span data-sensitive="account">Demo Checking</span><span data-sensitive="booking">SYNBK7Q</span><b>$5,407</b></main>`;
    const root = document.getElementById("v")!;
    const redacted = prepareCapture(root, {});
    expect(redacted.outerHTML).not.toMatch(/Demo Checking|SYNBK7Q/);
    expect(redacted.outerHTML).toContain("$5,407");
    expect(root.outerHTML).toContain("Demo Checking");                   // live view unchanged
    expect(() => prepareCapture(root, { unredacted: true })).toThrow(/opt-in/);
    expect(prepareCapture(root, { unredacted: true, optIn: "I understand this image will show account names and booking references" }).outerHTML).toContain("SYNBK7Q");
  });
});
