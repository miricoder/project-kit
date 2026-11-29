/** Dependency gate over `npm audit --json`. High needs an owner-approved, unexpired exception; critical never passes. */
export interface AuditException { advisory: string; owner: string; mitigation: string; expires: string; approvedBy?: string }
export interface AuditFailure { advisory: string; severity: string; package: string; title: string }

interface Via { source?: number; url?: string; severity?: string; title?: string; name?: string }
export function auditGate(audit: { vulnerabilities?: Record<string, { name: string; severity: string; via: Array<Via | string> }> }, exceptions: AuditException[], now: Date): { pass: boolean; failures: AuditFailure[] } {
  const failures: AuditFailure[] = [];
  for (const v of Object.values(audit.vulnerabilities ?? {})) {
    for (const via of v.via) {
      if (typeof via === "string") continue; // transitive pointer; the advisory itself is listed under its own package
      const severity = via.severity ?? v.severity;
      if (severity !== "high" && severity !== "critical") continue;
      const advisory = (via.url?.match(/GHSA-[\w-]+/)?.[0]) ?? `npm-${via.source ?? "unknown"}`;
      const ex = exceptions.find((e) => e.advisory === advisory);
      const excused = severity === "high" && ex && ex.approvedBy === "owner" && new Date(ex.expires) > now && ex.mitigation.trim().length > 0;
      if (!excused) failures.push({ advisory, severity, package: via.name ?? v.name, title: via.title ?? "" });
    }
  }
  return { pass: failures.length === 0, failures };
}
