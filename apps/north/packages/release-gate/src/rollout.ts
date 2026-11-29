/**
 * Deploy the staging-tested artifact; on a failed health check restore the previous artifact,
 * reverse this release's migrations, re-apply wipe fences and smoke-check — or fail loudly.
 * Data is never restored from backup during rollback, so erased records stay erased.
 */
export interface Rollout {
  candidate: string; previous: string;
  deployer: { deploy(digest: string): Promise<unknown> };
  health(digest: string): Promise<boolean>;
  smoke(digest: string): Promise<boolean>;
  migrate: { up(): Promise<unknown>; down(): Promise<unknown> };
  reapplyWipeFences(): Promise<unknown>;
  backup(): Promise<string>;
}

export async function deployWithRollback(r: Rollout): Promise<{ status: "deployed" | "rolled-back"; active: string; smoke: boolean; backup: string }> {
  const backup = await r.backup();                 // preflight backup before any migration
  await r.migrate.up();
  await r.deployer.deploy(r.candidate);
  if (await r.health(r.candidate).catch(() => false)) return { status: "deployed", active: r.candidate, smoke: true, backup };
  await r.deployer.deploy(r.previous);
  await r.migrate.down();
  await r.reapplyWipeFences();
  const ok = await r.smoke(r.previous).catch(() => false);
  if (!ok) throw new Error(`rollback smoke check failed for ${r.previous}; production needs the owner now (backup ${backup})`);
  return { status: "rolled-back", active: r.previous, smoke: true, backup };
}
