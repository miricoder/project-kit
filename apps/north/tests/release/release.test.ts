import { describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { auditGate, deployWithRollback, guardedDeploy, evaluateRelease, REQUIRED_JOBS, type Evidence } from "@north/release-gate";

const npmAudit = (sev: "high" | "critical" | "moderate") => ({
  vulnerabilities: { "left-pad-synthetic": { name: "left-pad-synthetic", severity: sev, via: [{ source: 1099999, name: "left-pad-synthetic", title: "Prototype pollution (synthetic)", url: "https://github.com/advisories/GHSA-synt-hetc-0001", severity: sev }], fixAvailable: false } },
  metadata: { vulnerabilities: { info: 0, low: 0, moderate: sev === "moderate" ? 1 : 0, high: sev === "high" ? 1 : 0, critical: sev === "critical" ? 1 : 0, total: 1 } },
});

describe("supply chain gate", () => {
  it("Scenario: Fail the release on a high-severity dependency", async () => {
    const now = new Date("2027-01-10T00:00:00Z");
    const r = auditGate(npmAudit("high"), [], now);
    expect(r).toMatchObject({ pass: false, failures: [{ advisory: "GHSA-synt-hetc-0001", severity: "high", package: "left-pad-synthetic" }] });
    expect(auditGate(npmAudit("critical"), [], now).pass).toBe(false);
    expect(auditGate(npmAudit("moderate"), [], now).pass).toBe(true);
    const expired = [{ advisory: "GHSA-synt-hetc-0001", owner: "owner", mitigation: "not reachable", expires: "2027-01-01", approvedBy: "owner" }];
    expect(auditGate(npmAudit("high"), expired, now).pass).toBe(false);
    const unapproved = [{ advisory: "GHSA-synt-hetc-0001", owner: "owner", mitigation: "x", expires: "2027-06-01" }];
    expect(auditGate(npmAudit("high"), unapproved as never, now).pass).toBe(false);
    expect(auditGate(npmAudit("critical"), [{ ...expired[0]!, expires: "2027-06-01" }], now).pass).toBe(false); // critical can never be excepted
    // and launch is refused: an unresolved finding blocks the deterministic release gate
    const ev: Evidence = { gitSha: "a".repeat(40), artifactDigest: "sha256:" + "1".repeat(64), stagingArtifactDigest: "sha256:" + "1".repeat(64),
      jobs: Object.fromEntries(REQUIRED_JOBS.map((j) => [j, "success"])) as Evidence["jobs"], reports: Object.fromEntries(REQUIRED_JOBS.map((j) => [j, { present: true, valid: true }])) as Evidence["reports"],
      confirmedSecrets: 0, unresolvedHighOrCritical: r.failures.map((f) => f.advisory), securityFixtureViolations: 0, criticalInvariantsPass: true, stagingSmokePass: true, migrationRehearsed: true, ownerApproved: true };
    expect(evaluateRelease(ev).reasons.join(" ")).toMatch(/GHSA-synt-hetc-0001/);
    const deployer = { deploy: vi.fn() };
    await expect(guardedDeploy(ev, ev.artifactDigest, deployer)).rejects.toThrow(/release refused/);
    expect(deployer.deploy).not.toHaveBeenCalled();
  });

  it("the current lockfile passes the dependency gate", () => {
    let out = "";
    try { out = execFileSync("npm", ["audit", "--json"], { cwd: new URL("../..", import.meta.url).pathname, encoding: "utf8", timeout: 60_000 }); }
    catch (e) { out = (e as { stdout?: string }).stdout ?? ""; }
    const r = auditGate(JSON.parse(out), [], new Date());
    expect(r.failures).toEqual([]);
  });
});

describe("rollback", () => {
  it("Scenario: Roll back a failed release", async () => {
    // a database that has seen a wipe: epoch 2, erased records gone
    const db = { epoch: 2, records: [] as string[], migrations: ["0001", "0002"] };
    const active: string[] = [];
    const deployer = { deploy: vi.fn(async (d: string) => { active.push(d); }) };
    const health = vi.fn(async (d: string) => d !== "sha256:new");
    const smoke = vi.fn(async (d: string) => d === "sha256:prev");
    const migrate = { up: vi.fn(async () => { db.migrations.push("0003"); }), down: vi.fn(async () => { db.migrations.pop(); }) };
    const reapplyWipeFences = vi.fn(async () => { db.epoch = Math.max(db.epoch, 2); db.records = db.records.filter(() => false); });
    const r = await deployWithRollback({ candidate: "sha256:new", previous: "sha256:prev", deployer, health, smoke, migrate, reapplyWipeFences, backup: async () => "backup-1" });
    expect(r).toMatchObject({ status: "rolled-back", active: "sha256:prev", smoke: true, backup: "backup-1" });
    expect(active).toEqual(["sha256:new", "sha256:prev"]);
    expect(migrate.up).toHaveBeenCalledTimes(1);
    expect(migrate.down).toHaveBeenCalledTimes(1);
    expect(db.migrations).toEqual(["0001", "0002"]);
    expect(reapplyWipeFences).toHaveBeenCalled();
    expect(db).toMatchObject({ epoch: 2, records: [] });                     // erased data not resurrected
    // a healthy candidate is kept, and a failed rollback smoke is reported, never hidden
    const ok = await deployWithRollback({ candidate: "sha256:good", previous: "sha256:prev", deployer, health: async () => true, smoke: async () => true, migrate, reapplyWipeFences, backup: async () => "b2" });
    expect(ok).toMatchObject({ status: "deployed", active: "sha256:good" });
    await expect(deployWithRollback({ candidate: "sha256:new", previous: "sha256:prev", deployer, health, smoke: async () => false, migrate, reapplyWipeFences, backup: async () => "b3" }))
      .rejects.toThrow(/rollback smoke check failed/);
  });
});
