import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

describe("Design document (docs/design)", () => {
  it("README.md and explorer.html match model.json, and every system, ADR and test path in the model exists", () => {
    expect(() => execFileSync("node", ["scripts/design-doc.mjs", "--check"], { cwd: root, stdio: "pipe" })).not.toThrow();
  });
});
