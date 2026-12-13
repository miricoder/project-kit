import { afterAll, describe, it } from "vitest";
import { closeBrowser } from "./helpers.ts";
import { auditButtons } from "./audit-shared.ts";

afterAll(closeBrowser);

/** Whole-app button audit (slice 43), part: Plan · Timeline. The screens are split across audit*.e2e files that run side by side. */
describe("Whole-app audit · Plan · Timeline", () => {
  it("Scenario: Every button on every screen does something visible (Plan · Timeline)", () => auditButtons(["Plan · Timeline"]), 3_000_000);
});
