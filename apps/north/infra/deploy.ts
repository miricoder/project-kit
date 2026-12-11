/**
 * Owner-run deploy on the private host: deploys the staging-tested image tag, health-checks
 * through Tailscale Serve, and rolls back automatically (tested in tests/release). Refuses to
 * run without a release-evidence file that passes the deterministic gate.
 *   node --experimental-strip-types infra/deploy.ts <evidence.json> <candidate-tag> <previous-tag>
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { deployWithRollback, evaluateRelease, type Evidence } from "../packages/release-gate/src/index.ts";

const [evidencePath, candidate, previous] = process.argv.slice(2);
if (!evidencePath || !candidate || !previous) throw new Error("usage: deploy.ts <evidence.json> <candidate-tag> <previous-tag>");
const evidence = JSON.parse(readFileSync(evidencePath, "utf8")) as Evidence;
const decision = evaluateRelease(evidence);
if (!decision.allowed) { console.error("release refused:\n- " + decision.reasons.join("\n- ")); process.exit(1); }
if (!candidate.endsWith(evidence.stagingArtifactDigest.slice(7, 19))) { console.error("candidate tag is not the staging-tested artifact"); process.exit(1); }
const origin = process.env.NORTH_ORIGIN ?? "";
const compose = (tag: string) => execFileSync("docker", ["compose", "-f", "infra/docker-compose.yml", "up", "-d", "--no-build"], { stdio: "inherit", env: { ...process.env, NORTH_IMAGE_TAG: tag } });
const check = async () => { for (let i = 0; i < 20; i++) { try { if ((await fetch(`${origin}/v1/healthz`)).ok) return true; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 3000)); } return false; };
const result = await deployWithRollback({
  candidate, previous,
  deployer: { deploy: async (tag) => compose(tag) },
  health: check, smoke: check,
  migrate: { up: async () => undefined, down: async () => undefined }, // no schema migrations yet (v0.x)
  reapplyWipeFences: async () => undefined,                         // epochs live in Mongo and are never rolled back
  backup: async () => { execFileSync("sh", ["infra/backup.sh"], { stdio: "inherit" }); return `backup-${new Date().toISOString()}`; },
});
console.log(JSON.stringify(result));
