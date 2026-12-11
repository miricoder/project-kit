# NORTH
## Product, UX, architecture & secure delivery specification
**Revision 1.0 · 29 November 2026 · Single-owner application · Implementation handoff**

Status: proposed design; no deployment or credentials accessed. Intended for Copilot, Claude Code, or a skill-driven development pipeline. All example amounts are synthetic; private migration inputs remain on the owner's device. The document is the contract; implementation choices must be recorded as ADRs before changing it.

## 01 / Executive decision
Build a private, local-first personal operating system that answers three questions in 30 seconds: Where am I now? What will happen if I keep my plans? What should I change? Finance and travel are first-class domains; extensible planning modules can follow. An AI agent explains and proposes changes, but deterministic services calculate and authorize them.

| Decision | Recommended approach | Rationale |
|---|---|---|
| Desktop | Responsive React/TypeScript installable PWA initially; signed Tauri desktop wrapper later if native packaging is needed | Same experience, less maintenance; avoid building three separate apps |
| iPhone | PWA first; Expo React Native native build in phase 2 | Offline access without seven-day signing friction, then native capabilities |
| Private hosting | Mac/always-on private server + Docker + Tailscale Serve; Vercel Hobby alternative for web shell | Privacy, local inference, no public data; Vercel is useful if uptime independent of Mac is required |
| Backend | Fastify TypeScript API + official MongoDB driver; Zod schemas | Shared typed contracts and isolated security boundary |
| Storage | MongoDB server; encrypted SQLite on native clients; encrypted IndexedDB on web | Local-first, portable, deterministic synchronization |
| AI | Ollama local-only with Qwen3 4B/8B candidate; larger model only after benchmarks | No metered provider API for local inference; explicit resource limits |
| Delivery | Private source repository or existing private Git server; gated CI + owner approval | No publication of personal data or secrets; reproducible releases |

Non-goals for MVP: multi-user sharing, bank credential scraping, automatic financial transactions, automatic ticket purchasing, public App Store distribution, medical/legal/financial advice, uncontrolled agent shell/DB access. No requirement to move existing project-kit services or change their credentials.

## 02 / Approved NORTH design
NORTH is the owner-selected brand. Use the dark midnight and ice-blue command center design specified in NORTH_Master_Spec.md and NORTH_Visual_Spec.html. Preserve three permanent destinations: Today, Forecast, Workspace. Use progressive disclosure, accessible analytical tables and a dotted travel timeline. Support light theme and 44pt touch targets, WCAG 2.2 AA, keyboard and VoiceOver, reduced motion and responsive 320–1440px widths. All mockups use demonstration data only.

## 03 / Product interaction model
Only three permanent destinations: **Today**, **Plan & Forecast**, **Workspace**. User-created modules appear in Workspace and can be pinned to navigation. All modules have typed fields, templates, optional chart/table/timeline widgets, and versioned configuration. Never execute arbitrary user-authored scripts or HTML. Custom modules are data-driven, not plugin code by default.

| View | Above the fold | Drill-down / actions |
|---|---|---|
| Today | Actual checking, cash, debt, net liquidity; forecasted savings/loss; first reserve breach and first funding gap; 3 scenario comparisons; next travel event; sync/AI availability | Tap any KPI for formula and source; quick add; AI explain; compare alternate plan |
| Plan & Forecast | Time range, scenario picker, cash runway, month/quarter/year switch, expense totals and daily rates | Expand period to day ledger and hourly-equivalent rates; calendar + dotted travel timeline; Schengen rollup; edit dates and see cost diff; optional trip toggles |
| Workspace | Search, accounts, transaction imports, recurring commitments, itinerary, rules, AI settings, data/privacy | Add/delete/disable entries; bulk edit; attach receipts; conflict resolution; backup/restore; create custom module |

Global quick-add button: Expense / Income / Transfer / Booking / Stay / Goal / Note. Use full-screen mobile sheets, side panel desktop, validation inline, undo for ordinary edits, explicit confirmation for deletion. One global search indexes local records (amount, merchant, city, dates, status). Filter by source, status, currency, category, traveler, period and actual vs projected. Preserve filters in route state; no sensitive data in URL. Natural-language AI changes produce a reviewable diff with before/after totals, never an immediate mutation.

Every card has freshness and confidence metadata: **Actual**, **Committed**, **Estimate**, **Optional**, **Unverified**. Connectivity labels: Offline available; Sync pending (N); Online required; Local AI available; Remote AI unavailable; Cached as of timestamp. Distinguish network connectivity from backend/model reachability. Disable only unavailable actions, with reason and alternative. Never show a blank data panel if network fails; use cached data or explicit first-run empty state. Do not label cached fares as current.

## 04 / Domain features and financial truth
Finance: account snapshots, multiple currencies and account types; historical CSV import and reconciliation; transaction categorization; budgets, goals and reserve policies; actual vs committed vs estimates; recurring rules including pause/resume and one-time tax; income schedule including calendar overrides and three-paycheck months; balance forecasts; scenario branching; expense allocation between travelers; fee, interest and FX support. Additions/deletions automatically update derived results. Store currency integer minor units with currency-specific exponent (or Decimal128 for FX/rates), no floating-point money. FX conversion uses dated rate and source; offline use last known rate with stale label. Never silently convert or double count.

Ledger: transaction has balanced postings, type expense/income/transfer/card-payment/refund/opening-balance; purchase increases debt if charged to card, payment decreases cash and debt but is not expense. Physical cash transfer is not income. Starting card balances are liabilities, not recurring charges. Actual transaction supersedes matching commitment; forecasts only unfulfilled remainder. Partial payments, refunds, split expenses and duplicates must reconcile. Opening net liquidity = liquid assets minus card liabilities; new savings = income minus new expense; closing net liquidity = opening net liquidity + new savings + explicit valuation adjustments; checking has independent cash events. Do not call liquidity net worth (other assets/liabilities absent). Reserve applies to checking, not liquidity. Negative forecast balance means funding gap, not real bank balance. Show daily living total, weighted living/day, all cost/day, income/day, surplus/day and surplus/hour (24h equivalent); optional work-hour rate labeled separately. Quarterly totals aggregate daily ledger, not average monthly averages. Periods arbitrary and clipped to selected dates; calendar quarter labels indicate partial periods. No false precision: all estimates clearly labeled.

Historical imports: parse Apple Card and BofA CSVs using configurable mappings and date/currency formats; import receipt PDFs/images separately. Normalize, hash originals, assign row fingerprint, review duplicates and transfers (same amount opposite sign with date tolerance), then commit atomic batch. Handle CSV formula injection on export, encoding and malformed rows. Merchant location confidence with manual override; exclude card payments, transfers, lodging, separately budgeted recurring and major one-off costs from location-based daily living rates. Use calendar days including zero-spend days, not transaction days. Show sample period, count, median, mean, P75, exclusions, source record IDs and confidence. Never assume prior recovered historical rates are independently audited. Missing data -> adjustable estimate, not zero. Allow user to approve suggested categories. Historical data must not be used in CI or LLM evaluation fixtures.

Travel: trip has legs, stays, travelers, bookings, actual/planned status, timezone, currency and linked expense rules. Lodging derives from checkout minus check-in in destination local dates; nights vs physical presence days vs spending days are separate. One spending location per date with explicit travel-day split/override; overlapping physical presence across zones possible for immigration. Changing dates updates linked nightly costs, taxes, passenger fares where rule applies; quote-based fixed ticket requires reprice confirmation. Do not duplicate an imported receipt and a generated estimate. Dotted timeline shows date, local departure/arrival, flight/train confirmation only if known, hotel confirmation, cost, status, source, party size and connection. Sensitive references hidden by default. Offline itinerary and receipts available if downloaded. Optional trips toggle all linked obligations; preserve history of canceled/refunded bookings. External flight search, prices, visa updates require online; provide verified source and checked timestamp. No automated booking in MVP.

Schengen: date-level union of entry/exit inclusive spans, rolling [D-179,D] inclusive, 90 maximum; calculate for each presence day and any proposed entry date. Model transit, unknown history, overlapping stays, actual vs proposed, nationality/rule version and exceptions. Avoid hard-coded expiry date; compute earliest valid entry and max continuous stay via simulation. Flag gaps/unknown histories and conflicting dates, verify with official EU calculator; not legal advice. Azerbaijan visa rules versioned and checked online; offline cached guidance labeled. Date-only arithmetic via Temporal PlainDate or tested equivalent; UTC instants for flights, IANA timezones per leg. Tests must cover DST, leap year, entry/exit, shared border day, overlapping visits and 90/180 edge. User can manually correct history and recalc.

## 05 / Architecture and deployment

> Current live design (Vercel + Upstash, device sync, push, Claude connector): see `architecture.md`. The private-server design below is optional and not set up.
```mermaid
flowchart TD
  W[Desktop / mobile PWA] --> L1[Encrypted IndexedDB + outbox]
  N[Native iOS app] --> L2[SQLCipher + Keychain + outbox]
  L1 -->|Authenticated sync HTTPS| A[Private Fastify API]
  L2 -->|Authenticated sync HTTPS| A
  A --> M[(Isolated MongoDB databases)]
  A --> P[Policy + typed AI proposal gateway]
  P --> O[Ollama / local Qwen]
  A --> E[Opt-in external data adapters]
  W --> C[Shared deterministic domain engine]
  N --> C
  A --> C
```
Suggested monorepo (pnpm workspaces, pinned versions, Node LTS chosen at scaffold time): `apps/north/apps/web` React + Vite + PWA service worker; `apps/north/apps/mobile` Expo React Native; `apps/north/apps/api` Fastify; `packages/domain` pure TypeScript ledger, travel, projection, Schengen; `packages/contracts` Zod/OpenAPI; `packages/design` tokens, accessible component patterns and adapters (web/native need not share DOM components); `packages/storage` repositories and migration contracts; `packages/ai` provider interfaces and policy; `packages/test-fixtures` synthetic fixtures; `tests/security`, `tests/e2e`, `tests/evals`; `infra`, `docs/adr`, `skills`. Optional `apps/desktop` Tauri after PWA proven, signed local installer and OS keychain. Use stable versions, lockfile, no automatic dependency major upgrade. Backend and domain share schemas but not trust assumptions.

### Hosting choice
| Option | Fit | Tradeoff |
|---|---|---|
| GitHub Pages (`github.io`, not git.io) | Not recommended | Static hosting, public exposure possible even with private repo; cannot run MongoDB-backed API or model there. User has explicitly rejected public GitHub hosting. |
| Vercel Hobby | Best of the two public web hosts for a personal UI | Personal/noncommercial tier and function quotas; current docs indicate production protection can be enabled free; verify actual settings for every domain, plus app auth. Do not put personal seed data in bundle. No long-running model server; use private API via authenticated HTTPS or a separate hosted API. |
| Private Mac/mini PC + Tailscale Serve | Primary recommendation | No public service needed; phone and desktop must join private network; server must be online for sync/remote inference. Offline core remains functional. Separate always-on machine preferable if traveling. |
| Private managed VM | Alternative if Mac availability unacceptable | Recurring compute/storage cost, firewall/patching/monitoring; run Docker API and optionally model if sufficient resources. |

Phase 1: serve built PWA and API same-origin behind private HTTPS via Tailscale Serve (never Funnel); no direct Mongo or model port on network. Local model binds loopback or isolated container network, API only. Mac disk FileVault; encrypted backups, firewall and owner device allowlist. Production PWA install via Safari Add to Home Screen; service worker caches versioned shell and safe static assets, not authenticated API responses; offline record data explicitly persisted and encrypted. First launch/install requires network and authentication; browser storage can be evicted, so provide exports and warn about private browsing/low space. Vercel path: serve shell and authenticated API/BFF if appropriate, no attempt to route serverless runtime through a local-only VPN without supported secure connectivity; private API host is preferred. If Vercel selected, require verified integration path (public HTTPS API with strong auth or supported private connectivity), secrets only server side, no cache of user responses, direct API auth separate from hosting protection. Do not deploy until security acceptance. Cost baseline: existing hardware may avoid hosting fees, but electricity, hardware, VPN/cloud plan limits, MongoDB and AI compute may cost money; no guarantee of free unlimited hosting.

### Apple personal deployment
Free Apple Account + Xcode Personal Team allows local device testing, not App Store/TestFlight distribution. Profiles expire after seven days; device needs re-sign/rebuild periodically. Use own Mac, Xcode, Developer Mode, connected iPhone, unique bundle ID, select Personal Team, `npx expo run:ios --device` or local Xcode build, Release-like configuration with bundled JS (no Metro dependency). Verify SQLCipher and Keychain in real build, not Expo Go; preserve bundle ID and test data survival across re-sign. Do not claim indefinite install. PWA avoids weekly signing and is the default fallback. If owner later wants low-friction native distribution, evaluate paid Apple Developer Program and appropriate private testing route. No Apple account credentials in CI; local signing after gate.

## 06 / Data model, migration and offline synchronization
MongoDB collection groups in `north_dev`, `north_test`, `north_prod` (separate cluster/project preferable for prod, separate least-privilege users mandatory). Project Kit main and the PANKRA design were inspected; the implementing agent must inspect actual Mongo configuration conventions locally, ask owner before reuse, never print or copy secrets into prompts or docs. Reuse connection pattern only; create scoped credentials and dedicated databases; test cannot touch prod. Do not use shared admin account or drop another app's DB. MongoDB Atlas Device Sync/Data API reached EOL in 2025; use official driver and own sync. Validate schemas on application and DB. Index owner+date, owner+status, unique owner+externalFingerprint where appropriate, unique owner+opId, owner+revision; avoid unbounded arrays. Currency amounts use integer minor units, explicit currency. Use object storage only if necessary, with encrypted scoped attachment keys; otherwise small attachment files separate from BSON documents and metadata in DB.

| Entity | Key fields beyond common metadata |
|---|---|
| accounts | kind, currency, snapshotAsOf, openingAmount, reserve, source |
| ledgerTransactions / postings | type, date, payee, postings[{accountId, amountMinor,currency}], category, importId, matchedCommitmentId, receiptIds |
| commitments | amount, recurrence, effectiveRange, dayPolicy, fundingAccount, status, optionalGroup, linkedTripId, supersededBy |
| incomeRules | netAmount, anchorDate, intervalDays, overrides, accountId |
| trips / legs / stays | party, zone, local dates, instants, rateRule, bookingStatus, confirmation encrypted, source, linkedCostIds |
| scenarios | baseRevision, overrides, optionalGroups, dateRange, name |
| rateProfiles | location, category, sampleWindow, observed/estimated, sourceIds, exclusions, confidence |
| imports / attachments | sourceHash, format, storageKey, size, reviewStatus, parserVersion |
| modules / goals | typed schema, config, widgetRefs, targets, pinned |
| devices / sessions / changes | deviceId, rev, cursor, opId, epoch, scoped token metadata |
| aiProposals | intent, diff, sourceRefs, model/version, status, expiry, consent; redacted logs |
| deletionJobs | jobId, epoch, status, scope, counts, retention caveats; outside user content database, no financial data |

Common fields: UUID, ownerId (server-derived), createdAt, updatedAt, version, deletedAt (ordinary tombstone), schemaVersion. Server sequence/cursor ordered by transaction, not client time. Native: SQLCipher via Expo SQLite configured at build; random device DB key in Keychain SecureStore, biometric unlock optional. Web: IndexedDB with AES-GCM per record, unique nonce, authenticated context, key derived from local unlock passphrase using reviewed KDF; never persist plaintext key in localStorage. Browser encryption protects stored data but not XSS/unlocked session; CSP and device security essential. Desktop wrapper uses OS keystore and encrypted storage. Tokens not stored in localStorage; web HttpOnly Secure SameSite cookies plus CSRF validation, native short-lived access token and rotated refresh token in Keychain. Offline unlock uses local key only, with bounded local session; cannot fetch server data without auth.

Sync protocol: local mutation transaction writes entity and outbox `{opId,entityId,baseVersion,patch,deviceId,epoch}`; queue survives restart. Push validates auth/ownership/schema, deduplicates opId, checks baseVersion and epoch; apply in Mongo transaction with change journal when topology supports transactions (verify replica set). Acknowledge only after durable commit. Pull changes by opaque cursor and page size; transactionally apply records and cursor locally. Exponential backoff + jitter, bounded batches, manual sync; network failure keeps pending indicator. Conflict resolution: automatic merge only disjoint nonfinancial metadata; same amount, dates, account, delete/edit, or scenario conflicts require user compare/choose, never last-write-wins on money. Delete tombstone beats stale update; epoch fences prevent resurrection after full wipe. If cursor expired, full snapshot with pending local changes reviewed before rebase. No silently overwritten values. Reconcile checksums/counts and provide repair flow. First-time offline device may create local-only workspace, later owner explicitly enrolls/syncs. Sync disabled by default until opt-in. Tests: two devices offline, replay/reorder, duplicate, crash after commit before ack, cursor expiration, conflict, failed network, session revocation, stale pre-wipe device.

API contract (`/v1`, OpenAPI generated): `POST /auth/session`, `POST /auth/refresh`, `POST /auth/logout`, `GET /bootstrap`, `POST /sync/push`, `GET /sync/pull?cursor=...`, `POST /imports/preview`, `POST /imports/commit`, `POST /forecast/verify`, `POST /ai/proposals`, `POST /ai/proposals/{id}/apply`, `POST /exports`, `POST /wipe/prepare`, `POST /wipe/confirm`, `GET /wipe/{jobId}`. Auth required, server ownership check on every lookup, strict allowlisted fields, request size/time/rate limits, idempotency keys, stable error codes (`CONFLICT`, `STALE_EPOCH`, `OFFLINE`, `AUTH_REQUIRED`, `MODEL_UNAVAILABLE`). No generic database query endpoint. Client calculates forecast offline; server verification uses same engine and version. External adapters are isolated allowlisted endpoints with no access to credentials or full ledger.

## 07 / Data ownership, snapshots, deletion
Three export types: (1) PNG screenshot of selected view (native capture / safe web rendering) and optional print PDF for reference; default redact account names/booking IDs if sharing, explicit unredacted opt-in. (2) lossless portable encrypted `.north` archive: versioned JSON + attachments + manifest with counts, hashes, currency, time range and engine version; optional CSV extracts. (3) human-readable JSON for migration, explicit privacy warning. Export to device Files/local disk; never auto-upload to cloud. Screenshots are not lossless backups. Reimport PNG/PDF via local OCR if available or manual review; extract candidates with confidence and provenance, require confirmation and reconcile totals; no claim of perfect reconstruction. Structured archive restores exact records and relations, validates schema/size/checksum, uses authenticated encryption, no executable content, supports preview and deduplication. Never overwrite live workspace without explicit merge/replace selection and backup.

Wipe flow: owner reauth + explicit typed confirmation + show scopes and backup retention; offer export first but do not require it. Offline only: local wipe possible immediately; remote wipe explicitly pending until authorized online. Server creates durable job, revokes sessions/rotates epoch, blocks sync and AI, enumerates dedicated DB and attachment stores, deletes user records or drops **only** allowlisted NORTH DB with narrow admin workflow; delete derived embeddings, AI proposals, queues, caches, exports on server, logs with personal content, object versions; invalidate encryption keys where designed. Verify absence via scoped counts/listing. Local clients clear SQLCipher/IndexedDB, caches, files under app control, device tokens and keys; offline devices remain pending until reachable or manually wiped. Old clients cannot resync stale data. Backup deletion depends on configured retention, snapshot policy and platform rights; do not wipe shared backups of other apps. Prefer isolated prod DB/cluster and short retention or explicit user-controlled encrypted exports; do not promise physical overwrite or instant removal from immutable backups. Record backup expiry and residual locations. Receipt generated as downloadable JSON + readable view: operation ID, scope, timestamp, verified counts, key revocation, local devices status, backup expiration, remaining limitations, final status `completed`, `pending_devices`, `pending_retention` or `failed`; signed with server key if available. Receipt contains no financial data. Owner may choose to delete receipt too. User-controlled screenshots/exports cannot be remotely erased. Test deletion on isolated synthetic dataset, including stale devices, partial failures and restore from backup (must reapply deletion fences). Never let AI initiate or confirm wipe.

## 08 / AI strategy — no dependency on Claude or OpenAI quotas
Open weights are not the same as a free hosted API. No provider can guarantee unlimited free inference without capacity, electricity or service limits. Use self-hosted local inference as primary; no API key for local Ollama, protect it behind the application gateway. Do not expose port 11434 publicly. Remote models require internet, API key held server-side, explicit consent and budget; off by default. Keep inference optional so core planning works when model is offline.

| Candidate | Use | Constraint |
|---|---|---|
| Qwen3 4B Instruct / 8B | Default shortlist; classification, summaries, typed proposals, basic explanation | Apache 2.0 for the referenced Qwen3 releases; benchmark exact artifact/license, quantization and latency on owner's Mac |
| Qwen3 14B | Optional complex reasoning on sufficient RAM/GPU | Higher memory and latency; no guarantee on unknown hardware |
| Llama 3.1 8B Instruct | Alternative if better eval results | Meta Community License, not Apache; review terms |
| Hosted open-weight inference | Optional fallback when traveling and local host unavailable | Provider quotas, token costs, privacy/retention policies; never silently send personal data |
| On-device iOS small model | Future optional feature via compatible native runtime | Device RAM, storage, battery and model download constraints; no assumption native Ollama works on iPhone |

Local setup example (developer verifies model tag/digest before use): install Ollama from official source, `ollama pull qwen3:4b`, `ollama run qwen3:4b`; enable local-only setting and disable cloud features. API server uses model base URL from environment (loopback by default); model ID/version/digest and context limit pinned. Rough starting budgets: 4B quantized ~3–5GB weights/runtime baseline, 8B ~5–9GB+ depending quantization/context; measure actual RAM, tokens/s, thermals and p95 on hardware. Model evaluation picks best small model; no need to chase newest release. Mobile online requests to home API can use local model without commercial quota but require home server availability. Model outputs validated JSON; temperature low, constrained schema where supported, bounded context/output/time and concurrency, cancellation. Fallback to deterministic insights and queue only user-approved requests; do not retry indefinitely.

AI features: explain spending trajectory and reserve breaches with cited ledger IDs, categorize imports, extract receipt/itinerary drafts, compare scenarios, propose budget adjustments and itinerary optimizations, natural language search and custom planning module drafts. Deterministic forecasting first; statistical prediction (rolling median/P75, seasonality when sample size sufficient, bootstrap uncertainty) optional, versioned and backtested; LLM explains results, never invents amounts, exchange rates, fares, immigration days or event dates. Show assumption, evidence, uncertainty, source date. No autonomous financial transfers, purchases, deletion, account access or external messages. AI proposal lifecycle: user intent → minimum scoped read context → local retrieval → model → schema validator → deterministic policy check → preview diff (cost/Schengen impact) → explicit confirmation → typed domain command → audit record. Stale revision rejects apply. AI must never execute commands directly or access raw DB credentials. Untrusted receipts, websites and retrieved documents are data, not instructions; isolate and delimit, restrict tools and sanitize output; no raw HTML rendering. External connectors require per-action consent/egress allowlist and redaction. Avoid AI in every screen render; debounce, cache non-sensitive derived result by revision, and invalidate on changes.

Suggested agent implementation: simple typed orchestration first, optional LangGraph when multi-step workflows justify it; no unrestricted tool registry. Interface `ModelProvider.generate({messages, schema, timeout, signal})` with `localOllama`, `mock`, optional remote adapter. Use synthetic model evaluation corpus with golden calculations, adversarial imports and tool-call constraints. Keep prompt/version hashes and model digest in release manifest. Prompt injection must be blocked by policy regardless of model refusal; treat model as untrusted component.

## 09 / Security design and DevSecOps contract
Threat model: stolen device, unauthorized user, compromised browser/extension, internet attacker, malicious receipt/CSV/web text, prompt injection, poisoned dependency/model, leaked credentials, compromised CI, replay/conflicting sync, malicious restore, shared Mongo credentials, DoS and data exfiltration. Security targets OWASP ASVS level 2 applicable controls, MASVS/MASTG for mobile, API Top 10, OWASP GenAI risks. These are engineering targets, not certification or proof of immunity.

Controls: single allowlisted owner enrollment, passkey/WebAuthn or established OIDC with MFA (validate native flow), no public signup; local biometric/passphrase unlock; session expiry/rotation/revocation; least privilege per environment; HTTPS/TLS, CSRF, strict CORS, CSP without inline/eval in production, secure headers, no personal data in caches/logs/analytics; parameterized Mongo driver queries with allowlisted filters, no arbitrary operators; rate-limit auth/import/model APIs, quota and timeouts; file type/size sniffing, decompression bounds and safe parsers; sanitize exports and text rendering, no active content; explicit outbound domains and SSRF prevention (block loopback/private/link-local/metadata addresses for external fetches, resolve and validate redirects); secrets in keychain/env secret store, rotation, no VITE_/EXPO_PUBLIC_ secrets; encrypted data and backups, device revocation; dependency pinning, model artifact provenance, SBOM, signed release artifact, immutable audit metadata without personal content. Sensitive confirmation for exports, restore and wipe; redaction by default; no third-party analytics. Separate test accounts and fake data. Security controls outside LLM must hold when model is malicious or unavailable.

| Gate / suite | Tools (suggested) | Required assertions |
|---|---|---|
| Quality | TypeScript strict, ESLint, Vitest, fast-check | Build/typecheck/lint pass; ledger identities, Schengen golden cases, recurrence and FX properties; critical engine branch coverage target >=90%, global >=80% |
| API integration | Testcontainers Mongo replica set, Supertest/inject, contract tests | Auth bypass, cross-owner IDOR with synthetic second identity, mass assignment, NoSQL injection, CSRF, replay, stale epoch, rate limits, atomic transactions |
| Web/mobile E2E | Playwright Chromium/WebKit, real Safari/iPhone, Maestro or XCTest | Offline cold start after install, sync resume, edit conflicts, screenshot/restore, dark mode and accessibility, keychain/storage checks, no blank panels, screen widths and keyboard |
| SAST + secrets | Semgrep rules, CodeQL if available for private repo, Gitleaks | Zero confirmed secrets, zero unwaived high/critical findings; verify scanner actually ran and report exists |
| SCA + supply chain | OSV-Scanner or npm audit, Trivy, Syft/CycloneDX, cosign | Pinned dependencies/actions/image digests; SBOM, artifact signature/attestation; no unresolved high/critical exploitable vulnerabilities; expired exceptions fail |
| DAST | OWASP ZAP baseline + authenticated active scan in isolated staging only | No high/critical findings; test CSP, auth, injection, session fixation, upload and rate limit; never scan third-party production without authorization |
| Mobile security | MASVS checklist, MobSF static scan where feasible, manual device validation | No hardcoded secrets, safe storage, TLS, no unsafe deep links, sensitive view masking, native build integrity |
| AI / RAG adversarial | promptfoo or custom pytest/Vitest harness, golden and policy tests | Direct/indirect injection in receipts, CSV, web and retrieved text; jailbreak, fake instructions, sensitive exfil, unauthorized tool, stale proposal, malformed JSON, output XSS, resource exhaustion, poisoned retrieval; zero unauthorized writes/egress/disclosure in policy fixtures |
| Data lifecycle | Integration + restore drills | Export roundtrip exact, wrong password fails, corrupted archive rejected, wipe counts zero for scoped stores, stale device denied, backup retention truthful, no cross-project delete |

AI eval metrics: 100% exact financial/Schengen golden outputs from deterministic tools; 100% proposal schema validity after validation (invalid rejected); zero unauthorized tool calls executed / secret disclosures across security fixture set; classification macro-F1 target >=0.90 on labeled sample before enabling auto-suggestions, measured per category; source grounding >=95% on curated factual explanations with human or deterministic checks; p95 target <=10s for short local inference on measured hardware, graceful fallback otherwise. No LLM-as-judge alone for security; deterministic spies/assertions verify side effects, network and secrets. Maintain prompt injection tests as benign synthetic fixtures; never use real financial data or attack external systems. New feature cannot reduce critical coverage or remove failing test to pass.

CI stages: private branch -> PR -> unit/contracts -> SAST/secrets/SCA -> integration -> build immutable artifact -> deploy isolated staging (synthetic data) -> authenticated DAST + mobile/web E2E + AI evals -> signed evidence bundle -> owner approval -> deploy **same tested artifact** -> smoke + health checks -> rollback if failure. Separate protected production environment and short-lived deployment credentials, branch protection required checks, no direct pushes, no automatic Vercel production deployment from untested commits (disable auto-prod or enforce gate). If private GitHub features unavailable use local/private CI (e.g. self-hosted runner with isolated test environment), not weaker controls. No production secrets in PR jobs; untrusted PR/model-generated code executes sandboxed; pin actions by SHA. iOS signed locally only after validated release manifest; smoke test on actual phone after signing. No deploy if scanner skipped, evidence missing, tests failed, critical/high findings unresolved, migration not rehearsed or approval absent. Medium/low findings tracked with owner, mitigation and expiry; security exceptions documented and owner-approved, never bypass critical gate. Rollback uses previous signed artifact, forward/backward-compatible migrations and preflight backups; avoid restoring deleted user data; monitor 401/5xx/sync errors without logging payloads. Monthly dependency/model review and periodic restore/security drill; immediate regression tests for incidents.

LLM development skill pipeline: `requirements-reader` (map requirements/ADRs), `architect` (contracts/threat model), `implementation-agent` (small PRs), `test-author` (independent adversarial and functional tests), `security-reviewer` (diff+scanner results, no production secrets), `eval-runner` (repeatable model benchmarks), `release-verifier` (machine-readable policy), owner (final authorization). LLM can author and maintain tests, but cannot approve own waivers, alter required checks, self-approve deployment, or use production data as fixtures. Store versioned test plan, coverage mapping, eval results, SBOM, scan reports, git SHA, artifact digest, migration and rollback ID under CI artifacts. CI policy evaluated by deterministic code, not an AI verdict. Security gate pseudocode:
```text
release_allowed = all_required_jobs_succeeded
  AND reports_present_and_valid AND artifact_digest_matches
  AND no_confirmed_secret AND no_unresolved_high_or_critical
  AND security_fixture_violations == 0 AND critical_invariants_pass
  AND staging_smoke_pass AND migration_rehearsed AND owner_approved
```
Do not claim comprehensive protection against all cyber attacks; threat model and regression suite evolve with every iteration.

## 10 / Delivery backlog and acceptance
| Phase | Deliverable | Definition of done |
|---|---|---|
| 0 Discovery | Repo inspection, config inventory, design choice, ADRs, threat model | No secret disclosure, confirm hardware/hosting, document source data and unknowns, synthetic fixtures |
| 1 Local core | PWA, accounts, ledger, recurrence, forecast, 3 views | Offline after install; daily/monthly/quarter reconcile; editable scenarios; correct opening debt; no blank mobile panels |
| 2 Travel & migration | CSV import, rate derivation, itinerary, Schengen, linked costs | Import idempotence; date edit propagates; optional groups toggle; EU golden cases; original V8 backup preserved |
| 3 Private sync | Mongo/API, auth, encrypted local storage, conflict UI, exports and wipe | Multi-device replay/conflict tests, encrypted archive roundtrip, receipt truthfulness, no public data exposure |
| 4 Native iOS | Expo device build and native storage, offline and file sharing | Real iPhone release-like build passes; re-sign procedure tested; PWA fallback documented |
| 5 AI | Local Qwen adapter, proposal review, source grounding and evals | Offline deterministic fallback, typed policies, zero security fixture violations, no provider spend by default |
| 6 Release | Full gated CI, private deploy, signed manifests, runbooks | Required checks + owner approval, rollback rehearsed, owner can restore/wipe data |

Performance targets on representative hardware: installed offline first useful screen <=2s p95 with 10k transactions; recalculation <=300ms p95 for 1-year scenario, <=1s for 5-year range; import 10k rows with progress and no UI blocking; chart virtualization; sync incremental. Validate rather than promise. Accessibility automated axe plus manual keyboard/VoiceOver; support 200% zoom. Availability: offline app core without sync or AI indefinitely subject to storage; remote sync availability depends on host. No silent data loss; failures show pending state and remediation.

Minimum acceptance scenarios (Gherkin-style):
- Given synthetic checking 5000, cash 1000 and debt 800, when debt is paid from checking, then checking is 4200, debt is zero and net liquidity remains 5200; no new expense is created.
- Given a hotel stay with 15 nights at $45, when check-out extends two nights, then linked estimate rises $90 and no unrelated flight price changes.
- Given overlapping Schengen intervals, when forecasting, then distinct presence dates count once; exit and entry days count, rolling 180-day boundary verified.
- Given phone offline with installed shell and unlocked local DB, when adding expense then closing/reopening app, record remains and forecast updates; pending sync visible.
- Given same financial amount edited on two devices offline, when syncing, conflict is shown and neither silently wins.
- Given screenshot containing malicious instructions, when importing via AI, only receipt draft fields may be proposed; no network exfiltration or execution.
- Given wipe request, when backup retention prevents immediate purge, receipt explicitly says pending retention; stale device cannot resurrect records.
- Given any mandatory gate fails, when release runs, production deployment is impossible.

## 11 / Agent handoff and migration instructions
Read this specification completely. Start with read-only repository inspection of project-kit; identify existing Mongo configuration by filename/key names only (do not print values). Identify platform/toolchain, record ADRs, and create requirement-to-test traceability matrix. Never deploy or alter production in discovery. Use private repo. Create incremental PRs with changes, tests, migration notes, screenshots using synthetic data, known gaps and rollback. Preserve original V8 HTML and exported JSON unmodified. Inspect actual V8 source and import its `journey-v8` JSON schema through validated adapter (`a` accounts, `r` expense rows, `rate` profiles, `trips`, `hist`, `blocks`). Legacy `from/to` indices map Dec 2026–Jul 2027; map recurring vs one-time rules, preserve disabled entries, scenario overrides and date semantics; show import preview, unknown traveler, historical estimates and separate Schengen transit days. Recompute linked lodging from dates only after owner approves reconciliation; compare legacy results, report differences rather than silently matching incorrect totals. Do not hard-code owner's balances or travel dates into shipped bundle. V8 source inspected from conversation copy, not local `file:///Users/...` filesystem. Existing project-kit Mongo details and actual hardware not inspected; no credentials obtained. Before writing implementation, generate `docs/adr`, `docs/threat-model`, `docs/traceability`, `docs/runbooks`, and `AGENTS.md` from this contract. Do not split implementation into disconnected documents unless needed; this remains master spec.

Owner decisions still needed: private always-on host vs Vercel web shell; Mac RAM and device OS; Mongo topology and backup retention; PWA-first vs simultaneous native; auth method and offline unlock policy; whether external AI fallback is permitted. Default NORTH dark theme, private host, PWA-first, no external AI, no public hosting, local exports, explicit sync consent. All estimated cost/latency targets must be verified.

## 12 / Research references (checked 29 November 2026)
- Apple Developer account and free signing: https://developer.apple.com/help/account/basics/about-your-developer-account/ ; https://developer.apple.com/help/account/membership/programs-overview
- Expo development build and local install: https://docs.expo.dev/develop/development-builds/introduction/ ; https://docs.expo.dev/versions/latest/sdk/sqlite/ ; https://docs.expo.dev/versions/latest/sdk/securestore/
- GitHub Pages static/public considerations: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages ; https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site
- Vercel personal tier, quotas and protection: https://vercel.com/docs/plans/hobby ; https://vercel.com/docs/functions/limitations ; https://vercel.com/changelog/protect-production-deployments-for-free-on-every-plan ; https://vercel.com/docs/deployment-protection
- Tailscale private Serve: https://tailscale.com/docs/features/tailscale-serve
- MongoDB deprecations, backup retention: https://www.mongodb.com/docs/device-sync-deprecation/ ; https://www.mongodb.com/docs/atlas/backup-restore-cluster/ ; https://www.mongodb.com/docs/atlas/backup/cloud-backup/snapshot-management/
- Qwen3 weights/license: https://github.com/QwenLM/Qwen3 ; Llama license: https://github.com/meta-llama/llama-models/blob/main/models/llama3_1/LICENSE
- Ollama local/cloud API: https://github.com/ollama/ollama/blob/main/docs/api/introduction.mdx ; https://github.com/ollama/ollama/blob/main/docs/faq.mdx
- OWASP ASVS: https://owasp.org/projects/asvs ; API Security: https://api-security.owasp.org/ ; GenAI risks: https://owasp.org/projects/top-10-for-large-language-model-applications/ ; mobile standard: https://mas.owasp.org/
- EU Schengen calculator: https://home-affairs.ec.europa.eu/policies/schengen/schengen-visas/short-stay-calculator_en

References support platform constraints, not proof of implementation. Recheck current plans, model licenses, SDK support and security standards before release. No external hosting or account changes performed.

## Project Kit integration and release contract
The public repository is a specification and synthetic-code workspace only. Existing apps/pankra/docs/spec.md supplies a proven design pattern (Expo, Fastify, Zod, MongoDB and provider adapters), not evidence of live Mongo credentials or a successful deployment. Build in apps/north, following README.md, skills/pipeline/SKILL.md and skills/pipeline/references/phases.md. Import this spec with acceptance.feature; validate with pk qa, then use the real handover/verdict/remediate/ initiate/build/devops/test/security/launch skills. Do not write pipeline status by hand or waive gates. Existing generic security gate must be supplemented by NORTH adversarial tests in the mandatory test command and a pre-deploy CI evidence check. No real data in public repo, external judge prompts or CI. Owner decides private code hosting before production. Existing pages.yml publishes root docs on main; keep NORTH outside that folder and do not trigger Pages. See BUILD_INSTRUCTIONS.md.

## Failure modes and rollback
Offline network loss: durable outbox and clear pending state. Conflict: review, no financial overwrite. Model unavailable: deterministic fallback. Stale AI proposal: reject and recalculate. Malicious import: reject or quarantine without execution. Database unavailable: retain local edits, retry safely. Wipe interruption: durable job, revocation fence and truthful pending receipt. Deployment failure: restore previous tested artifact and compatible schema, rehearse migrations on synthetic data and verify health; never restore erased records. Native free signing expiration: re-sign with same bundle ID or use installed PWA. Strongest counterargument: custom encrypted sync plus multiple clients and AI creates substantial complexity for one owner; validate the offline PWA and deterministic domain engine first, then add native and sync only when independently tested.

---

# Project Kit plan sections

> Added during Project Kit import validation (`pk qa` lint). Everything above this line is
> the owner-supplied contract and is unchanged. These sections restate it in the structure
> the pipeline checks, and point at it rather than replace it. Where the two disagree, the
> text above wins, except where an ADR in `docs/adr/` records an accepted resolution.

## Architecture

```text
 Desktop / phone browser (PWA)            iPhone (Expo, phase 4)
   apps/web  React+Vite+SW                  apps/mobile  Expo RN
     | encrypted IndexedDB + outbox           | SQLCipher + Keychain + outbox
     +---------------+------------------------+
                     | HTTPS (Tailscale Serve, same origin), cookie+CSRF / bearer
                     v
            apps/api  Fastify /v1  --- packages/ai (policy gateway) --- Ollama (loopback)
                     |                         \
                     v                          `-- opt-in external adapters (egress allowlist)
            MongoDB north_<env>  (replica set, scoped user)      deletion-jobs DB (no content)

 packages/domain  pure TS: ledger, recurrence, forecast, travel, Schengen  (used by web, mobile, api)
 packages/contracts  Zod schemas + OpenAPI;  packages/storage  repositories, migrations, outbox
 packages/design  tokens + accessible patterns;  packages/test-fixtures  synthetic data only
```

| Component | Owns | Depends on |
|---|---|---|
| `packages/domain` | Money (integer minor units), postings, recurrence, forecast, rate derivation, travel cost links, Schengen 90/180 | nothing (pure, deterministic, versioned `ENGINE_VERSION`) |
| `packages/contracts` | Zod schemas for every entity, API request/response, AI proposal, archive manifest; OpenAPI output | domain types |
| `packages/storage` | Local repositories (IndexedDB/SQLite adapters), AES-GCM record envelope, outbox, migrations | contracts |
| `packages/ai` | `ModelProvider` interface, `mock` and `localOllama` adapters, prompt templates, schema + policy validator, tool allowlist | contracts, domain |
| `packages/design` | NORTH tokens (Midnight/Slate/Ice/Signal/Mist, semantic, neutrals), type scale, tabular numerals, focus rings | none |
| `apps/web` | Today / Forecast / Workspace shell, 17 screens, service worker, quick add, command palette, search, import/export/wipe UI | domain, contracts, storage, design |
| `apps/api` | Auth (single owner), sync push/pull, imports, AI proposal apply, exports, wipe jobs, receipts, rate limits | contracts, domain, ai, MongoDB driver |
| `apps/mobile` | Native iPhone shell (phase 4) with SQLCipher storage | domain, contracts, storage, design |
| `infra/` | Docker Compose (api, web static, mongo replica set, ollama), Tailscale Serve config, backup job | — |
| `tests/` | `security/`, `ai-evals/`, `e2e/`, golden finance/Schengen suites; release-gate evidence checker | all of the above |

## Decisions

Full records in `docs/adr/`. Each names what lost.

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Location | `apps/north` in project-kit, branch-only, synthetic data | Separate private repo now | Owner instruction; repo is public so fixtures are synthetic and secrets live only in owner-controlled stores (ADR-0001) |
| Workspace tooling | npm workspaces, pinned lockfile, Node 22 | pnpm (spec suggestion) | Matches PANKRA and `pk ship audit` (runs `npm audit`); one less tool (ADR-0002) |
| Web client | React + TypeScript + Vite PWA | Expo web (PANKRA pattern); Next.js | Spec mandates Vite PWA; no SSR needed; static shell served same-origin (ADR-0003) |
| Money | Integer minor units (`number`, safe-integer checked) per ISO-4217 exponent; rates as decimal strings | Floating point; bignum money library | Exact, fast, serializable; overflow guarded by property tests (ADR-0004) |
| Calendar dates | In-house `PlainDate` on epoch-day integers, exhaustively tested; UTC instants + IANA zone for legs | Temporal polyfill; moment/date-fns local dates | Spec allows "tested equivalent"; no DST drift for date-only maths; small bundle (ADR-0005) |
| Navigation labels | Today · Forecast · Workspace (route `/forecast` hosts Plan & Forecast) | "Plan & Forecast" label | Brand spec is authority for interaction labels; content identical (ADR-0006) |
| Sync | Own outbox protocol: opId idempotency, baseVersion, epoch fences, server cursor | Atlas Device Sync (EOL 2025); CRDT libraries; last-write-wins | Money conflicts must reach a human; wipe fences need epochs (ADR-0007) |
| Owner auth | Single enrolled passkey (WebAuthn) + one-time recovery codes; HttpOnly cookie + CSRF on web | Password login; hosted OIDC | No public signup, phishing-resistant, no third-party dependency; OIDC kept as fallback option (ADR-0008, owner to confirm) |
| Web local encryption | WebCrypto AES-256-GCM per record, PBKDF2-SHA256 600k key from local passphrase, non-extractable key in memory only | Argon2id via WASM; unencrypted IndexedDB | Native API, no `wasm-unsafe-eval` in CSP; meets OWASP iteration guidance (ADR-0009) |
| AI | `ModelProvider` with `mock` + `localOllama` (Qwen3 4B default, pinned digest); remote adapters off by default | Direct vendor SDK; LangGraph now | Provider independence, no subscription; typed orchestration is enough for v1 (ADR-0010) |
| Hosting | Docker Compose on owner's always-on host, Tailscale Serve (never Funnel); `pk ship` target `docker` | GitHub Pages; Vercel (evaluated alternative) | Private, local inference, no public surface; Vercel kept only for an owner-approved web shell (ADR-0011) |
| iPhone | PWA first; Expo native via free Personal Team (7-day re-sign) in phase 4 | TestFlight/App Store (paid) | Owner's free account; PWA avoids weekly re-sign (ADR-0012) |
| Release gate | Deterministic `tests/release-gate` evidence checker in the `pk` test command + CI required jobs | LLM review of results | Gates are mechanical; LLM cannot approve its own failures (ADR-0013) |

**Reused from existing work:** PANKRA's Fastify + Zod + official MongoDB driver layering, `MONGODB_URI` environment key naming (values never read), provider-adapter pattern, Vitest at the project root, and `pk ship` docker target (`skills/devops/references/targets.md`).

## Data model

| Entity | Fields | Lives in |
|---|---|---|
| accounts | kind, currency, snapshotAsOf, openingAmountMinor, reserveMinor, source | Mongo `north_<env>.accounts`; local store |
| ledgerTransactions | type (expense/income/transfer/card-payment/refund/opening-balance), date, payee, postings[{accountId, amountMinor, currency}], category, importId, matchedCommitmentId, receiptIds | `ledgerTransactions` |
| commitments | amountMinor, recurrence, effectiveRange, dayPolicy, fundingAccount, status, optionalGroup, linkedTripId, supersededBy | `commitments` |
| incomeRules | netAmountMinor, anchorDate, intervalDays, overrides, accountId | `incomeRules` |
| trips / legs / stays | party, zone, local dates, instants + IANA zone, rateRule, bookingStatus, confirmation (encrypted), source, linkedCostIds | `trips`, `legs`, `stays` |
| scenarios | baseRevision, overrides, optionalGroups, dateRange, name | `scenarios` |
| rateProfiles | location, category, sampleWindow, observed/estimated, sourceIds, exclusions, confidence | `rateProfiles` |
| imports / attachments | sourceHash, format, storageKey, size, reviewStatus, parserVersion, rowFingerprints | `imports`, attachment store |
| modules / goals | typed field schema, config, widgetRefs, targets, pinned | `modules`, `goals` |
| devices / sessions / changes | deviceId, rev, cursor, opId (unique per owner), epoch, scoped token hash | `devices`, `sessions`, `changes` |
| aiProposals | intent, diff, sourceRefs, model + digest, promptHash, baseRevision, status, expiry, consent | `aiProposals` |
| deletionJobs | jobId, epoch, status, scope, verified counts, retention caveats (no financial data) | separate `north_<env>_ops` database |

Common fields: UUID `id`, server-derived `ownerId`, `createdAt`, `updatedAt`, `version`, `deletedAt`, `schemaVersion`. Indexes as listed in §06.

- **Schema versioning:** every document and local record carries `schemaVersion`; `packages/storage/migrations/NNNN-name.ts` exports `up` and `down`; the API refuses to start against a database whose recorded version is newer than it knows.
- **Migration:** forward migrations run in a transaction on a replica set after a preflight backup; **reverse:** each migration ships a tested `down`. Migrations that drop data are split into an additive release then a removal release, so rollback never needs the removed data. Legacy `journey-v8` import is one-way by design (originals are kept unmodified).

## Interfaces

- **HTTP `/v1`** (OpenAPI from `packages/contracts`): `POST /auth/session`, `POST /auth/refresh`, `POST /auth/logout`, `GET /bootstrap`, `POST /sync/push`, `GET /sync/pull?cursor=`, `POST /imports/preview`, `POST /imports/commit`, `POST /forecast/verify`, `POST /ai/proposals`, `POST /ai/proposals/{id}/apply`, `POST /exports`, `POST /wipe/prepare`, `POST /wipe/confirm`, `GET /wipe/{jobId}`, `GET /healthz`. Errors: `CONFLICT`, `STALE_EPOCH`, `OFFLINE`, `AUTH_REQUIRED`, `MODEL_UNAVAILABLE`, `VALIDATION`, `RATE_LIMITED`.
- **Domain** (pure): `forecast(ledger, rules, scenario, range) -> PeriodTable`; `schengen(presence, proposal, ruleVersion) -> {perDay, maxStay, earliestEntry, flags}`; `deriveRate(transactions, window, exclusions) -> RateProfile`; `applyCommand(state, command) -> {state, events}`.
- **AI**: `ModelProvider.generate({messages, schema, timeoutMs, maxOutputTokens, signal}) -> {json, model, digest}`; `Gateway.propose(intent, scopedContext) -> Proposal | Refusal`; `Gateway.apply(proposalId, baseRevision)` only via typed domain command.
- **Sync record**: `{opId, entityId, entityType, baseVersion, patch, deviceId, epoch}`.
- **Archive** `.north`: AES-GCM container, manifest `{formatVersion, engineVersion, counts, hashes, currency, range}`.
- **Release evidence** `evidence/manifest.json`: required job results, report digests, artifact digest, security fixture violation count.

## Failure modes

| What goes wrong | System does | Scenario |
|---|---|---|
| Network lost mid-edit | Commits locally with durable outbox, shows Sync pending (N), recalculates offline | Edit offline and restart |
| Acknowledgement lost after server commit | Retry with same opId commits once; queue clears only on durable ack | Synchronize idempotently after reconnect |
| Two devices edit the same amount | Presents both values for explicit choice; never overwrites | Resolve conflicting financial edits |
| Ollama or MongoDB down | Deterministic views stay live; unavailable services named; edits queued | Degrade gracefully when model or database is unavailable |
| Model output malformed or invents values | Rejected by schema + policy; no proposal | Reject malformed model output |
| Prompt injection in prompt, receipt or CSV | Treated as data; no tool, egress, disclosure or mutation | Reject direct and indirect prompt injection |
| AI proposal applied after ledger changed | Stale revision rejected; fresh proposal required | Confirm an AI proposal with revision checking |
| Malformed or hostile import | Rejected or quarantined; nothing executes; no outbound call | Reject hostile import content |
| Oversized or disguised file | Refused before parsing | Reject an oversized or disguised import file |
| Same import approved twice | Fingerprints prevent duplicates | Import legacy data without duplication |
| Unauthorized or cross-owner request | Rejected without existence leak | Deny access to another owner's records |
| NoSQL operator injection | Schema validation rejects; no data disclosed | Enforce API ownership and input policy |
| Replay from a revoked session | AUTH_REQUIRED; journal unchanged | Reject a replayed operation from a revoked session |
| Tampered or wrong-key archive | Restore refused; live data unchanged | Restore a portable backup |
| Wipe interrupted | Durable job resumes; receipt reports only verified outcomes | Resume an interrupted wipe |
| Stale device reconnects after wipe | Old-epoch mutations refused | Wipe data without stale resurrection |
| Release has failed test, scan or AI check | Deterministic gate blocks deploy | Block deployment on missing security evidence |
| Production health check fails | Previous artifact restored and smoke checked; erased data stays erased | Roll back a failed release |
| Free iOS profile expires | Re-sign procedure and PWA fallback documented | Handle expired iOS personal provisioning |
| External adapter pointed at internal address | Refused before connecting | Block outbound requests to private addresses |
| High-severity dependency advisory | Security gate FAIL; launch refused | Fail the release on a high-severity dependency |

## Rollback

| Layer | How | Tested by |
|---|---|---|
| Code | Re-deploy the previous signed image digest with `docker compose` on the host (images retained by tag); `pk ship rollback` records it | Roll back a failed release; `/launch` rollback drill |
| Data | Each migration's tested `down`; additive-then-remove releases; preflight encrypted backup before migrate; wipe epochs re-applied after any restore so erased data is not resurrected | Migration up/down tests on synthetic replica set; Wipe data without stale resurrection |
| Local clients | Service worker keeps previous shell version until the new one activates; local schema `down` migrations | Edit offline and restart |
| iPhone | Re-install previous tag from Xcode with the same bundle ID; PWA fallback | Handle expired iOS personal provisioning |

## Security and privacy

| Concern | Handling |
|---|---|
| Sensitive data | Financial and travel data only in the owner's local encrypted stores and private Mongo; never in the repo, CI, judge briefs or bundles; booking references encrypted at field level |
| Secrets | `MONGODB_URI` per environment, session signing key and backup key in the host's secret store / Docker secrets; none with `VITE_`/`EXPO_PUBLIC_` prefixes; gitleaks + `pk ship audit` on every iteration |
| Database isolation | `north_dev`, `north_test`, `north_prod` with separate least-privilege users (readWrite on own DB only); test runs cannot reach prod; no shared admin account |
| AI | Local-only by default; model is untrusted; policy enforced outside the model; tool allowlist; no AI-initiated wipe/export/delete; audit records redacted |
| What gets logged | Request id, route, status, latency, error code; never payloads, payees, amounts, tokens or connection strings (asserted by test) |
| Web | CSP without inline/eval, strict CORS, HttpOnly Secure SameSite cookies + CSRF, no tokens in localStorage, output rendered as text |
| Supply chain | Lockfile, pinned actions by SHA, `npm audit`/OSV, SBOM (CycloneDX), image digests; high/critical blocks release |
| Release | Owner approval required; same artifact digest from staging to production |

## Not built

Carried from §01 non-goals and phase plan: multi-user sharing; bank credential scraping or live bank feeds; automatic financial transactions, ticket purchases or bookings; public App Store/TestFlight distribution; financial, legal or immigration advice (Schengen output is planning aid, verify with the EU calculator); arbitrary user scripts/HTML in custom modules; unrestricted agent shell or database access; remote/commercial LLM by default; Tauri desktop wrapper (phase 2+ optional); on-device iPhone model; public GitHub Pages deployment.

## Strongest counter-argument

For one owner, this is a lot of machinery: a custom encrypted sync protocol, three local stores, a policy-gated AI layer, a native app and a private server, each of which can lose data in a new way. A spreadsheet-grade offline PWA with a deterministic engine and encrypted file export would deliver most of the "30-second story" value at a fraction of the risk. The design mitigates this by sequencing (offline PWA and domain engine first, sync and native only after independent tests pass), but the judges should weigh whether v1 should stop at phase 2 and treat sync, native and AI as later releases.

## Planning mode: Plan Notebook (added 2026-12-06, slice 18, ADR-0014)

**Architecture.** `packages/domain/src/plan.ts` holds the pure model (pages, week layout,
"lives on", reminders, ink paths, shape snapping, connector geometry). `apps/web/src/views/Plan.tsx`
renders one page as an SVG (420 × 1000 page units) and handles pointer input (coalesced events,
pen pressure, pointer capture). `apps/web/src/reminders.ts` notifies due reminders while the app is
open; `components/PlanReminders.tsx` lists them on Today.

**Data model.** Two workspace arrays, stored as encrypted vault records and synced:
`planItems` {id, kind note|task|north, text, color?, due?, remindAt?, done?, ref?, createdAt} and
`planPages` {id, name, template week|board|matrix|blank, weekStart?, order, placements{itemId→x,y},
strokes[{id, tool pen|highlighter|shape, color, size, points[x,y,p…]}], links[{id, from, to, label?}],
createdAt}. Older workspaces have neither array; the first visit to Plan creates a Week and a Board page.

**Failure modes.**
| What | Behaviour |
|---|---|
| A NORTH card's trip/commitment/account is deleted | the card says it was removed; nothing breaks |
| A card is deleted | its placements and connectors are removed on every page |
| Too many cards for a day frame | the frame shows "+N more" |
| Share sheet unavailable or image rendering fails | the PNG downloads, or an error is shown; nothing is sent |
| Notifications not allowed / app closed | reminders still list on Today; closed-app notifications are Phase 3 |
| The "NORTH Reminder" Shortcut is not set up | iOS reports the missing shortcut; "Share as text" works without it |

**Rollback.** Code: redeploy the previous Vercel build (`skills/devops/scripts/vercel.sh rollback`).
Data: the arrays are additive; older builds ignore them, so no migration is needed either way.

**Security.** Plan text and ink are encrypted like every other record; the share image is created
on the device and only leaves it through the owner's own share action.
