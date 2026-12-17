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
| `/proposal` scope + design options | complete: owner chose **6, Plan Notebook** (mix of 2 and 5) | `docs/proposal.md`, `docs/design-options.json` → `.html` |
| Design gallery | rendered by `/design`'s `scripts/gallery.py` (Project Kit 0.9.3) | `docs/design-options.html` |
| `/design` spec + scenarios | complete: 11 scenarios, ADR-0014 | `docs/spec.md` (Planning mode), `docs/acceptance.feature`, `docs/adr/0014-*` |
| Judges | waived for NORTH (owner) | `pipeline.json` |
| `/initiate` backlog slice | slice 18, started on the owner's "implement" | `docs/backlog.md` |
| `/build` | complete: `pk slice done 18` passed (124 tests: 88 unit/API, 36 browser) | `packages/domain/src/plan.ts`, `apps/web/src/views/Plan.tsx`, `tests/domain/plan.test.ts`, `tests/e2e/plan.e2e.test.ts` |
| Owner test 1 → feedback | handwriting cards hard to read; scrolling awkward | slice 19 |
| `/build` slice 19 | day planner (priority, deadline, reminder, duration, category, notes) and scrolling fixes; ADR-0014 amended | `apps/web/src/views/Plan.tsx`, `tests/e2e/plan.e2e.test.ts` |
| Owner test 2 → feedback | wants focus, moving plans between days, statuses and carry-over, with no data loss | slice 20 |
| `/build` slice 20 | focus bar, move plans, Committed/In progress/TBD/Done, carry-over prompt; optional fields only; ADR-0014 amended | `apps/web/src/views/Plan.tsx`, `tests/e2e/plan.e2e.test.ts` |
| `/build` slice 21 | Reschedule sheet: a different day per plan, any time (day view, notebook, daily prompt) | `apps/web/src/views/Plan.tsx` |
| `/build` slice 22 | Reminders via share sheet (no setup), Calendar file with alert; Shortcut optional | `apps/web/src/views/Plan.tsx`, `packages/domain/src/plan.ts` |
| `/build` slice 23 | empty workspace: import first (Today card, Workspace order) | `apps/web/src/views/Today.tsx`, `tests/e2e/entry.e2e.test.ts` |
| Bug 20261207-NORTH-001 → slice 24 | travel cost rows reconciled with their trip; link / keep-as-cost actions in the import preview | `docs/bugs/20261207-NORTH-001.md` |
| Owner feedback on slice 24 → slice 25 | correct any import in the preview: edit, leave out, add rows, re-checked by the same validation; ADR-0015 | `apps/web/src/components/ImportReview.tsx`, `packages/domain/src/importEdits.ts` |
| Bug 20261207-NORTH-002 → slice 26 | one reconciliation engine for trip costs; evidence-based duplicate suggestions; decisions kept on the payment; post-import correction; ADR-0016 | `packages/domain/src/reconcile.ts`, `apps/web/src/components/Reconcile.tsx` |
| Owner feedback → slice 27 | drawing toolbar removed; focused day fits its plans; Ask NORTH answers the question from your data without a model; reserve sentence | `apps/web/src/views/Plan.tsx`, `apps/web/src/answer.ts` |
| Bug 20261207-NORTH-003 → slice 28 | clearing data keeps plans by default; erasing everything names the plans lost and asks for a backup | `docs/bugs/20261207-NORTH-003.md` |
| Owner request → slice 29 | Goals: what is planned, its cost, decided or not, latest change; own order; feeds the forecast; ADR-0017 | `apps/web/src/views/Goals.tsx`, `packages/domain/src/goals.ts` |
| Deploy + test | push to `north` → Vercel; owner tests on phone and laptop | https://north-blush.vercel.app |

**Using it:** Plan tab → tap a day to open it and type plans with priority, deadline, reminder, duration, category and notes. Tools (☝ select, ✎ pen, ▬ highlighter, ⌫ eraser, ▢ note, → connect). Tap inside a day to add a dated note. Tap a card for its day, reminder, "Show on" pages, Add to Reminders and Share as text. "Share page" sends the page as an image to Mail. For Reminders, create the iPhone Shortcut "NORTH Reminder" once (Receive text → Add New Reminder).

**Not in v1:** notifications while NORTH is closed (Phase 3, needs a push service), PDF export, handwriting-to-text, sync of boards until cloud sync is on.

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
| 25 | Review and correct any import before approving (edit, leave out, add rows; download corrected file) |
| 24 | Fix 20261207-NORTH-001: no false travel-cost warning; link a cost to a trip in the preview |
| 26 | Fix 20261207-NORTH-002: trip costs counted once on evidence; review, link and unlink any time |
| 27 | Simpler Plan (no drawing tools, fitted day card); Ask NORTH answers specific questions; honest reserve sentence |
| 28 | Fix 20261207-NORTH-003: clearing data keeps plans unless you choose to erase everything |
| 29 | Goals tab: costs, decisions, own order, latest changes, what-if; goals file import |
| 30 | Reminders before each deadline: several per plan or goal, NORTH wording, Calendar alerts that fire with NORTH closed |
| 31 | Notifications card on Goals and Workspace: state, next step, test notification |
| 32 | Windows mode: must-haves, time windows with success criteria, close-out and carry-over, analysis vs 85%, styles, what-if, Claude round trip |
| 33 | Notifications from NORTH (Web Push via Upstash QStash on Vercel), the NORTH connector for Claude (MCP + OAuth) and the Time Coach skill; Claude's proposals approved in Windows |
| 34 | Sync between devices through NORTH's server: encrypted on the device, three-way merge per record |
| 35 | Add a device with a one-time link: no keys to copy |
| 36 | Sync where you are: a prompt after the passphrase, an unsynced-data banner and a sync chip on every screen |
| 37 | Devices button on every screen; after the passphrase, step 2 shows the laptop code at once |
| 38 | Plan Timeline: every plan by day, week, month and year; hover or tap a note for its details and status |
| 39 | Windows v2: day blocks, start-now and rest windows, timed plans that roll over, drag plans in; Time as currency in Timeline; Board pages removed |
| 40 | Timeline board: Now / Next / Later on one screen with a List button; plans with no window go into the next window by themselves |
| 41 | Planning inside Windows: one-line quick add, a focus card, plans inside each window; the Notebook folded in (two tabs: Timeline, Windows) |
| 42 | Move or follow up: any day and time, Waiting on someone with a reminder, window Day field, repeats, snooze, dates in quick add |
| 43 | Whole-app button audit; Give it a window always finds a window; close-out keeps rolled plans; goal History tappable |
| 44 | Focus windows (design A): pace line and colour, week/month/year with drill-down and back gesture, windows for a whole week or month, clock in early or late with reminders, clock out or extend, Give it a window as a choice; Timeline told as a story (design E) |
| 45 | Clock in and out of each plan (not the window): late/on time, left before clock-out, out early or over, minutes won; start a window at the current minute |
| 46 | The 2-minute start (Atomic Habits): first step asked once, a 2:00 ring on clock in, show-ups, Keep going / Stop here, levels 2 → 10 → 25 min → full after 5 show-ups in 7 days, never miss twice; Windows follows today past midnight |
| 47 | Plans: up to 2,000 characters with line breaks and readable rows, 2-minute start set when a plan is added, drag to order plans in a window, tap the dot for priority, priority-weighted completion, How I did on Today counting only what has happened, docs/data-flow.md |
| 48 | Several plans clocked in at once; long words never widen the page on a phone; NORTH checks for a new version when it comes back on screen and offers Reload to update |
| 49 | Plans clocked in across several windows at once; a Running now list with clock out for each; running plans never roll over |
| 50 | A plan ticked done (checkbox, Timeline, sheet) is clocked out at that minute and never shows as running |
| 51 | Overlapping windows are named and labelled (never blocked) and can be combined into one, plans and all, with Undo; overlapping time counts once |
| 52 | Time as currency: a time wallet (bank, planned, done, left, slack), offers to finish a window early for a reward you choose, rewards on the calendar, the time bank, and an end-of-day summary |
| 53 | A window shows only the plans it holds: a plan that moved on is no longer listed, counted or scored in the window it left, and closed or ended windows show no overlap |
| 54 | Plans that share time are counted once: a window is "over" only when its plans' clock time exceeds it, a plan outside the window is named, and a plan's length follows its times |
| 55 | The clock line says the day: clock times on another day than the window's show the weekday ("Clocked in Mon 15:47") |
| 56 | Done ahead of time: a green "✓ 19 min early" or "✓ 30 min faster" on the plan's row, banked the same; done plans and minutes already past are never "outside" the window |
| 57 | A notification says which window (day, times, plans left) and opens it: an ended window's close-out, else its quick update |
| 58 | Quick update from a notification: Done, In progress with a finish time, or Postpone (1 hour, next window, tonight, tomorrow, a day and time) |
| 59 | A plan stays in its window: it never leaves a running window, and with no window ahead it waits in the ended window for its close-out |
| 60 | "Outside the window" is true and says which: left-over times are cleared when a plan moves window, and each plan outside is named and marked |
| 61 | Closed windows move to a Closed section below the day (plans folded, Show/Hide); window-sheet plans are cards that fit a phone; overlapping windows both done are a multitasking win |
| 62 | Plan ahead: pick tomorrow, a weekday or any date (weeks, months, years ahead), set its windows and plans, and see what is coming up |
| 63 | Start, Stop and Complete a plan: Stop records the session and asks for a note (why, what next, when complete); only Complete crosses it out |
| 64 | Windows over several days: a start and end day with times (e.g. a trip), shown at the top of each day it covers and in Plan ahead |
| 65 | Pick days from the calendar: ‹ › on Year, Month and Week with no year limit; + Window picks a first and last day (or month, or week) and opens the window with those days; trip days are underlined |
| 66 | A window's days: Calendar → tap first and last day → Create window; one page lists each day with its own tasks and costs, plus the window's total |
| 67 | New window: pick the year and month from lists, tap the start day, then choose hours, days, weeks or months; up to 24 hours is a window on that day |
| 68 | Change a window ahead at any time (tap a task or cost to edit, move or delete it); Delete window; Plan ahead holds New window and lists every window ahead |
| 69 | A plan with no window: Move, Edit and Delete first when you tap it; a day ahead lists only its own plans |
| 70 | Budget tab on a window: Plan, Spent and Left by kind, "Already paid" lines, Approve adds what is left to the Forecast |
| 71 | Upload costs (bank CSV or the NORTH template) from Compass or a window's Budget tab: matched to windows as Spent, duplicates skipped |
| 72 | Ask Claude for prices: a brief that shares only the trip, copied into Claude; the pasted reply lands as yellow estimates with sources |
| 73 | Velocity tab (plan against done and spent, one sentence of advice) and Compass listing every window with velocity, money and the next task |
| 74 | Schengen tab on a window: in or outside from "Where", days free, used and left with the 90-in-180 rule, and a flag when it goes over |
| 75 | On-phone assistant (open-source, offline, off by default): sorts uploaded costs, reads price replies; budget checks computed by NORTH |
| 76 | The assistant's notes: phone only or also your server, review, .md copy via the share sheet, wipe with a receipt, bring back from .md |
| 77 | Action items on plans and windows: checklist, notes into items, quick view from the plan row, Do now and the window |

**Technical design:** [`docs/design/README.md`](docs/design/README.md) shows every process end to end (systems, inputs, outputs, result, status, setup) and how Project Kit built NORTH; [`docs/design/explorer.html`](docs/design/explorer.html) is the interactive map of the same model.
| 23 | Empty workspace offers import first |
| 22 | Add to Reminders with no setup; Add to Calendar with alert |
| 21 | Reschedule any time, a different day for each plan |
| 20 | Focus, move plans between days, progress statuses, carry-over of unfinished plans |
| 19 | Day planner with priorities and deadlines; easier scrolling |
| 18 | Plan Notebook: Week/Board/Matrix/Lined pages, pen and shapes, cards on days and boards, connectors, live NORTH cards, reminders, share as image |

## How it fits together

See [docs/architecture.md](docs/architecture.md) for the end-to-end technical design: every component, how they talk, what is stored where, and the sync, notification and Claude flows.

**Your data, end to end:** [docs/data-flow.md](docs/data-flow.md) is the short version: how what you type is stored (encrypted on the device), used (the rules in `packages/domain`) and synced between devices (one encrypted copy on NORTH's server), and what never leaves the device.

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
