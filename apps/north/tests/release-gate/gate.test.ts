import { describe, expect, it, vi } from "vitest";
import { evaluateRelease, guardedDeploy, REQUIRED_JOBS, type Evidence } from "@north/release-gate";

const good = (): Evidence => ({
  gitSha: "a".repeat(40),
  artifactDigest: "sha256:" + "1".repeat(64),
  stagingArtifactDigest: "sha256:" + "1".repeat(64),
  jobs: Object.fromEntries(REQUIRED_JOBS.map((j) => [j, "success"])) as Evidence["jobs"],
  reports: Object.fromEntries(REQUIRED_JOBS.map((j) => [j, { present: true, valid: true }])) as Evidence["reports"],
  confirmedSecrets: 0,
  unresolvedHighOrCritical: [],
  securityFixtureViolations: 0,
  criticalInvariantsPass: true,
  stagingSmokePass: true,
  migrationRehearsed: true,
  ownerApproved: true,
});

describe("release gate", () => {
  it("allows a release only when every condition holds", () => {
    expect(evaluateRelease(good())).toEqual({ allowed: true, reasons: [] });
  });

  it("Scenario: Block deployment on missing security evidence", async () => {
    const cases: Array<[string, (e: Evidence) => void, RegExp]> = [
      ["failed test", (e) => { e.jobs.unit = "failure"; }, /unit/],
      ["skipped scanner", (e) => { e.jobs.sast = "skipped"; }, /sast/],
      ["missing report", (e) => { e.reports.sca = { present: false, valid: false }; }, /sca/],
      ["ai security check", (e) => { e.securityFixtureViolations = 1; }, /fixture/],
      ["no owner approval", (e) => { e.ownerApproved = false; }, /approv/],
      ["missing job entirely", (e) => { delete (e.jobs as Record<string, unknown>)["ai-evals"]; }, /ai-evals/],
    ];
    for (const [, mutate, reason] of cases) {
      const ev = good(); mutate(ev);
      const result = evaluateRelease(ev);
      expect(result.allowed).toBe(false);
      expect(result.reasons.join("\n")).toMatch(reason);
      const deployer = { deploy: vi.fn() };
      await expect(guardedDeploy(ev, ev.artifactDigest, deployer)).rejects.toThrow(/release refused/);
      expect(deployer.deploy).not.toHaveBeenCalled();
    }
  });

  it("Scenario: Deploy only the artifact tested in staging", async () => {
    const ev = good();
    const deployer = { deploy: vi.fn() };
    await expect(guardedDeploy(ev, "sha256:" + "2".repeat(64), deployer)).rejects.toThrow(/digest/);
    expect(deployer.deploy).not.toHaveBeenCalled();
    await guardedDeploy(ev, ev.artifactDigest, deployer);
    expect(deployer.deploy).toHaveBeenCalledWith(ev.artifactDigest);
  });
});
