# NORTH — requirement-to-scenario traceability

Source of requirements: `spec.md` (S§), `NORTH_Master_Spec.md` (M§), the owner's build brief (B). Scenario names are exact `acceptance.feature` names; `pk slice done` and `pk ship test` match tests to them by name. **Suite** is where the automated test will live; **Slice** is the proposed backlog slice (final numbering is written by `/initiate`). Status of every row today: *specified, not implemented*.

Scenario count: 21 owner originals + 34 added in remediation round 0 = 55.

| ID | Requirement | Source | Scenario(s) | Suite | Slice |
|---|---|---|---|---|---|
| R01 | 30-second story on Today, desktop and phone | S§03, M§03/§05 | Show the 30 second story | e2e | 4 |
| R02 | Responsive 320–1440px, 44pt targets, dark+light, focus | S§02, M§07 | Fit every primary view at phone width | e2e/a11y | 4 |
| R03 | Keyboard, command palette, search, no sensitive URL data | S§03, M§06 | Reach every primary action by keyboard | e2e/a11y | 4 |
| R04 | Card repayment is not expense; liquidity identity | S§04 | Reconcile a card repayment | domain golden | 1 |
| R05 | Card purchase increases debt and expense | S§04 | Charge a purchase to a card | domain golden | 1 |
| R06 | No floating-point money | S§04 | Store money as integer minor units | domain property | 1 |
| R07 | FX dated rate, stale label offline | S§04 | Convert currency with a dated rate | domain | 2 |
| R08 | Arbitrary periods; daily/monthly/quarterly reconcile; actual vs projected | S§04, M§05B | Forecast arbitrary periods | domain golden | 2 |
| R09 | Actual supersedes commitment; partial payments | S§04 | Forecast only the unfulfilled remainder of a commitment | domain | 2 |
| R10 | Income schedules incl. three-paycheck months | S§04 | Schedule a three-paycheck month | domain | 2 |
| R11 | Reserve on checking; negative = funding gap | S§04 | Report a funding gap instead of a negative balance | domain | 2 |
| R12 | Lodging linked to dates, no unrelated change | S§04 Travel | Link accommodation cost to dates | domain | 3 |
| R13 | Schengen rolling 90/180, dedupe, unknown flagged | S§04 Schengen | Compute rolling Schengen presence | domain golden | 3 |
| R14 | Schengen edge cases: leap, DST, overlap, boundary | S§04 Schengen | Evaluate Schengen boundary dates | domain golden | 3 |
| R15 | Optional trips toggle linked obligations; history kept | S§04 Travel | Toggle an optional trip | domain | 3 |
| R16 | Location daily rates from calendar days with exclusions | S§04 Imports | Derive a daily living rate from calendar days | domain | 6 |
| R17 | Historical CSV import (Apple Card / BofA-style mappings), preview before commit | S§04 Imports, B | Import a bank CSV with a saved column mapping | integration | 6 |
| R18 | Transfer/card-payment pairing | S§04 Imports | Pair a transfer between own accounts | integration | 6 |
| R19 | Legacy journey-v8 import, idempotent, provenance | S§11 | Import legacy data without duplication | integration | 6 |
| R20 | Malicious imports rejected/quarantined | S§09, B | Reject hostile import content; Reject an oversized or disguised import file | security | 6 |
| R21 | CSV formula injection on export | S§04 | Neutralize spreadsheet formulas on export | security | 6 |
| R22 | Offline edits survive restart; offline forecast | S§06, M§10 | Edit offline and restart | e2e offline | 5 |
| R23 | Encrypted local store, no tokens in localStorage | S§06 | Encrypt the web offline store | security | 5 |
| R24 | Sync disabled until opt-in enrollment | S§06 | Keep sync off until the owner enrolls a device | integration | 5 |
| R25 | Idempotent sync, ack after durable commit | S§06 | Synchronize idempotently after reconnect | integration | 8 |
| R26 | No silent overwrite of money | S§06 | Resolve conflicting financial edits | integration | 8 |
| R27 | Replay attacks | S§09, B | Reject a replayed operation from a revoked session | security | 8 |
| R28 | Graceful degradation: AI/DB down | S§03, S§08, B | Degrade gracefully when model or database is unavailable | integration/e2e | 9 |
| R29 | AuthZ + NoSQL injection | S§06 API, B | Enforce API ownership and input policy | security | 7 |
| R30 | Cross-owner IDOR | S§09 | Deny access to another owner's records | security | 7 |
| R31 | CSRF / origin | S§09 | Reject a state-changing request without a CSRF token | security | 7 |
| R32 | Mass assignment | S§09 | Ignore mass-assigned server fields | security | 7 |
| R33 | Rate limit auth, no credential logging | S§09 | Throttle repeated authentication attempts | security | 7 |
| R34 | Sensitive information disclosure (logs, bundles) | S§09, B | Keep personal data out of logs and bundles | security | 7 |
| R35 | SSRF / egress allowlist | S§09 | Block outbound requests to private addresses | security | 7 |
| R36 | Direct + indirect prompt injection; unauthorized tools; exfil | S§08, B | Reject direct and indirect prompt injection | ai-evals/security | 9 |
| R37 | Approval with revision check before AI changes | S§08, B | Confirm an AI proposal with revision checking | integration | 9 |
| R38 | Provider-independent AI | S§08, B | Use the same AI interface for any provider | ai-evals | 9 |
| R39 | No mandatory commercial LLM; remote off by default | S§08, B | Keep remote AI off by default | ai-evals | 9 |
| R40 | Model output schema-validated; no invented values | S§08 | Reject malformed model output | ai-evals | 9 |
| R41 | Model output XSS | S§09 | Render model output as inert text | security | 9 |
| R42 | AI may not initiate wipe/export | S§07, S§08 | Refuse an AI-initiated wipe or export | ai-evals/security | 9 |
| R43 | AI resource bounds | S§08 | Bound AI resource use | ai-evals | 9 |
| R44 | Encrypted backup restore integrity, tamper rejection | S§07, B | Restore a portable backup | integration | 10 |
| R45 | Restore never overwrites without choice; wrong passphrase | S§07 | Restore without overwriting the live workspace | integration | 10 |
| R46 | Screenshots, redacted by default | S§07, B | Export a redacted screenshot | e2e | 10 |
| R47 | Complete deletion, verifiable receipt, no stale resurrection | S§07, B | Wipe data without stale resurrection | integration/security | 10 |
| R48 | Interrupted wipe resumes truthfully | S§07 | Resume an interrupted wipe | integration | 10 |
| R49 | Bounded custom modules, no scripts | S§03, M§05D | Add a bounded custom module | e2e/security | 4 |
| R50 | Release blocked on missing evidence | S§09, B | Block deployment on missing security evidence | release-gate | 1 |
| R51 | Same artifact staging -> prod | S§09 | Deploy only the artifact tested in staging | release-gate | 1 |
| R52 | High/critical dependency blocks release | S§09, B | Fail the release on a high-severity dependency | release-gate | 11 |
| R53 | Rollback without resurrection | S§09, S Failure | Roll back a failed release | release-gate/ops | 11 |
| R54 | Free iOS provisioning + PWA fallback | S§05, B | Handle expired iOS personal provisioning | docs/e2e | 12 |
| R55 | Isolated Mongo DBs, least privilege | S§06, B | Enforce API ownership and input policy (+ config test, see gaps) | integration | 7 |

## Requirements without a dedicated scenario (tracked, not yet testable as Gherkin)

| Requirement | Why no scenario yet | Planned evidence |
|---|---|---|
| Performance: first screen ≤2s p95 at 10k txns; recalc ≤300ms | Hardware-dependent | Benchmark suite recorded per release on owner's host |
| Classification macro-F1 ≥0.90, grounding ≥95%, p95 ≤10s local | Needs owner hardware + labelled synthetic set | `tests/ai-evals` run against Ollama on the host; results in evidence bundle |
| DAST (ZAP), MobSF, SBOM signing | Tooling stage, not behaviour | CI job outputs checked by the release-gate evidence checker |
| Native SQLCipher/Keychain on a real iPhone | Requires owner's Mac and device | Manual device checklist in `docs/runbooks/ios.md`, recorded as evidence |
| `north_test` cannot reach `north_prod` | Config-level | Startup assertion test: DB name must match `NORTH_ENV` |
| Visual regression | Needs baseline screenshots | Playwright screenshot suite from slice 4 |
