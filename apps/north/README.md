# NORTH — personal command center

Private, offline-first planning for money, travel and life. Live at https://north-blush.vercel.app
(Vercel project `north`, deploys from the `north` branch). Install on iPhone: Safari → Share → Add to
Home Screen. All personal data stays encrypted on your devices; the repository holds code and
synthetic examples only.

## How NORTH is built: the Project Kit pipeline

NORTH is built with Project Kit (this repository). Every change goes through the same phases, and
gates are decided by scripts (`pk`), never by the assistant saying so.

| Phase | Skill | What it produces for NORTH |
|---|---|---|
| Research | `/ideate` | `docs/research.md` — the job, prior art, constraints, open questions (VERIFIED / ASSUMED) |
| Scope | `/proposal` | `docs/proposal.md` — v1, exclusions, phases, cost, design options for the owner |
| Design | `/design` | `docs/spec.md` + `docs/acceptance.feature` (Gherkin scenarios = the test contract) |
| Judges | `/handover`, `/verdict` | Independent review — waived by the owner for NORTH (recorded as WAIVED) |
| Start | `/initiate` | `docs/backlog.md` — slices, each tied to scenarios; asks the owner first |
| Build | `/build` | Code + tests per slice; `pk slice done N` only passes when the slice's scenarios are tests and the whole suite is green |
| Ship | `/devops` | Deploy target `vercel` (`skills/devops/scripts/vercel.sh`), staging recorded with `pk ship record` |
| Test | `/test` | `pk ship test` — full suite + every scenario mapped |
| Security | `/security` | `pk ship audit` — secrets in files/history, dependency audit, threat model |
| Launch | `/launch` | Production deploy with owner approval and a rollback drill |
| Map | `/graph` | The pipeline, skills and artifacts as a graph |

Check where NORTH stands at any time:

```bash
cd apps/north && ../../bin/pk state -C . next
../../bin/pk slice -C . list
../../bin/pk ship -C . status
```

### Every update (deployment)

1. A slice is built test-first and accepted by `pk slice done`.
2. The commit is pushed to the `north` branch; Vercel builds it automatically.
3. The live site is verified (version at `/version.json`, security headers, offline worker, a real browser run) before the owner is told it is ready.
4. Installed apps update themselves; a "new version ready" banner offers a reload.

## Enhancement log

### Planning mode (started 2026-12-06)

A pen-and-paper planning board: draw, angle, connect and collect plans; NORTH items as cards; share
to Mail; send follow-ups to iPhone Reminders; NORTH notifications later.

| Step | Status | Where |
|---|---|---|
| `/ideate` research | complete | `docs/research.md` |
| `/proposal` scope + 5 design options | owner liked 2 and 5; mixed Option 6 added, waiting for confirmation | `docs/proposal.md` |
| Design gallery | rendered by `/design`'s `scripts/gallery.py` (Project Kit 0.9.3) | `docs/design-options.json` → `docs/design-options.html` |
| `/design` spec + scenarios | next, after the choice | `docs/spec.md`, `docs/acceptance.feature` |
| Judges | waived for NORTH (owner) | `pipeline.json` |
| `/initiate` backlog slices | after design, with owner approval | `docs/backlog.md` |
| `/build` | Phase 0 ink prototype first, tested on the owner's iPhone | `apps/web`, `packages/*`, `tests/*` |
| Deploy + test | push to `north` → Vercel; owner tests on phone and laptop | https://north-blush.vercel.app |

Decisions and open questions for this feature are in `docs/proposal.md` (Risks) and `docs/research.md`
(What nobody knows yet).

## Earlier enhancements

| Slice | What |
|---|---|
| 1–12 | Ledger, forecast, travel & Schengen, web app, encrypted offline store, imports, API, sync, AI gateway, backup/wipe, release tooling, iPhone shell |
| 13 | Import existing data (NORTH CSV template, ChatGPT prompt) and editors |
| 14 | App ↔ private server connection (sign in, link, sync, AI, erase) |
| 15 | Schengen days between flights, import warnings, optional costs |
| 16 | Re-importing an updated file without double counting; flexible column names |
| 17 | Workspace name; "Import complete" summary |

## Repository layout

```
apps/web        the app (React + Vite PWA)
apps/api        optional private server (Fastify + MongoDB)
apps/mobile     optional native iPhone shell (Expo)
packages/*      domain engine, storage/encryption, AI gateway, release gate, synthetic fixtures
tests/          unit, API (real MongoDB), browser end-to-end, release checks
docs/           spec, acceptance scenarios, backlog, ADRs, runbooks, research, proposal
```

Run everything locally: `npm ci && npm test` (in `apps/north`).
