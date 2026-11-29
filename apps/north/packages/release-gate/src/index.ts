/**
 * Deterministic release policy (spec §09, ADR-0013). Code, not a model, decides.
 * release_allowed = all_required_jobs_succeeded AND reports_present_and_valid
 *   AND artifact_digest_matches AND no_confirmed_secret AND no_unresolved_high_or_critical
 *   AND security_fixture_violations == 0 AND critical_invariants_pass
 *   AND staging_smoke_pass AND migration_rehearsed AND owner_approved
 */
export const REQUIRED_JOBS = [
  "unit", "integration", "e2e", "sast", "secrets", "sca", "dast", "ai-evals", "data-lifecycle",
] as const;
export type RequiredJob = (typeof REQUIRED_JOBS)[number];
export type JobResult = "success" | "failure" | "skipped" | "cancelled";

export interface Evidence {
  gitSha: string;
  artifactDigest: string;
  stagingArtifactDigest: string;
  jobs: Record<RequiredJob, JobResult>;
  reports: Record<RequiredJob, { present: boolean; valid: boolean }>;
  confirmedSecrets: number;
  unresolvedHighOrCritical: string[];
  securityFixtureViolations: number;
  criticalInvariantsPass: boolean;
  stagingSmokePass: boolean;
  migrationRehearsed: boolean;
  ownerApproved: boolean;
}

export interface Decision { allowed: boolean; reasons: string[] }
const DIGEST = /^sha256:[0-9a-f]{64}$/;

export function evaluateRelease(ev: Evidence): Decision {
  const reasons: string[] = [];
  for (const job of REQUIRED_JOBS) {
    const result = ev.jobs?.[job];
    if (result !== "success") reasons.push(`required job ${job} is ${result ?? "missing"}`);
    const report = ev.reports?.[job];
    if (!report?.present || !report.valid) reasons.push(`report for ${job} is missing or invalid`);
  }
  if (!DIGEST.test(ev.artifactDigest ?? "")) reasons.push("artifact digest is missing or malformed");
  if (ev.artifactDigest !== ev.stagingArtifactDigest) reasons.push("artifact digest differs from the one tested in staging");
  if (!(ev.confirmedSecrets === 0)) reasons.push(`confirmed secrets: ${ev.confirmedSecrets}`);
  if (!Array.isArray(ev.unresolvedHighOrCritical) || ev.unresolvedHighOrCritical.length)
    reasons.push(`unresolved high/critical findings: ${(ev.unresolvedHighOrCritical ?? ["unknown"]).join(", ")}`);
  if (!(ev.securityFixtureViolations === 0)) reasons.push(`security fixture violations: ${ev.securityFixtureViolations}`);
  if (ev.criticalInvariantsPass !== true) reasons.push("critical invariants (forecast/Schengen/deletion/sync) did not pass");
  if (ev.stagingSmokePass !== true) reasons.push("staging smoke check did not pass");
  if (ev.migrationRehearsed !== true) reasons.push("migration not rehearsed");
  if (ev.ownerApproved !== true) reasons.push("owner has not approved the release");
  return { allowed: reasons.length === 0, reasons };
}

export interface Deployer { deploy(digest: string): unknown }

/** The only path to production: refuses before the deployer is touched. */
export async function guardedDeploy(ev: Evidence, requestedDigest: string, deployer: Deployer): Promise<void> {
  const decision = evaluateRelease(ev);
  if (requestedDigest !== ev.stagingArtifactDigest)
    decision.reasons.push(`requested digest ${requestedDigest} is not the staging-tested digest`);
  if (decision.reasons.length) throw new Error("release refused:\n- " + decision.reasons.join("\n- "));
  await deployer.deploy(requestedDigest);
}

export * from "./supply.ts";
export * from "./rollout.ts";
