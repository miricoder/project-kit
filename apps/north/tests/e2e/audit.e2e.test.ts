import { afterAll, describe, it } from "vitest";
import { closeBrowser } from "./helpers.ts";
import { auditButtons, fitsWidth } from "./audit-shared.ts";

afterAll(closeBrowser);

/** Whole-app button audit (slice 43), part: Today, Goals, Forecast, Workspace. The screens are split across audit*.e2e files that run side by side. */
describe("Whole-app audit · Today, Goals, Forecast, Workspace", () => {
  it("Scenario: Every button on every screen does something visible (Today, Goals, Forecast, Workspace)", () => auditButtons(["Compass", "Goals", "Forecast", "Workspace"]), 3_000_000);
  it("Scenario: Every screen fits the phone's width", () => fitsWidth(), 600_000);
});
