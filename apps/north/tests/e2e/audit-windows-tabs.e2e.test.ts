import { afterAll, describe, it } from "vitest";
import { closeBrowser } from "./helpers.ts";
import { auditButtons } from "./audit-shared.ts";

afterAll(closeBrowser);

/** Whole-app button audit (slice 43), part: Plan · Windows · Style and Claude. The screens are split across audit*.e2e files that run side by side. */
describe("Whole-app audit · Plan · Windows · Style and Claude", () => {
  it("Scenario: Every button on every screen does something visible (Plan · Windows · Style and Claude)", () => auditButtons(["Plan · Windows · Style", "Plan · Windows · Claude"]), 3_000_000);
});
