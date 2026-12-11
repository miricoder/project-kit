import { describe, expect, it } from "vitest";
import { validateModule, validateRecord, type CustomModule } from "@north/domain";

describe("custom modules", () => {
  it("Scenario: Add a bounded custom module (validation rejects executable content)", () => {
    const ok = validateModule({ name: "Fitness", fields: [{ label: "Session", type: "text" }, { label: "Minutes", type: "number" }], widgets: ["table", "metric"] });
    expect(ok.ok).toBe(true);
    for (const bad of [
      { name: "<script>alert(1)</script>", fields: [{ label: "x", type: "text" }], widgets: ["table"] },
      { name: "Ok", fields: [{ label: "<img src=x onerror=alert(1)>", type: "text" }], widgets: ["table"] },
      { name: "Ok", fields: [{ label: "x", type: "javascript" }], widgets: ["table"] },
      { name: "Ok", fields: [{ label: "x", type: "text" }], widgets: ["iframe"] },
      { name: "Ok", fields: [{ label: "x", type: "text", code: "fetch('//evil')" }], widgets: ["table"] },
      { name: "Ok", fields: [{ label: "x", type: "text" }], widgets: ["table"], script: "x" } as never,
      { name: "javascript:alert(1)", fields: [{ label: "x", type: "text" }], widgets: ["table"] },
    ]) expect(validateModule(bad).ok, JSON.stringify(bad)).toBe(false);
    const mod: CustomModule = { ...(ok.ok ? ok.value : ({} as never)), id: "m", records: [], createdAt: "2027-01-01" };
    expect(validateRecord(mod, { session: "Run", minutes: "30" })).toEqual({ ok: true, value: { session: "Run", minutes: 30 } });
    expect(validateRecord(mod, { session: "<script>x</script>" }).ok).toBe(false);
    expect(validateRecord(mod, { other: "x" }).ok).toBe(false);
  });
});
