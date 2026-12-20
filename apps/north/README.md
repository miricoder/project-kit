# NORTH — personal command center

Private, offline-first planning for money, travel and life. Live at https://north-blush.vercel.app
(Vercel project `north`, deploys from the `north` branch). Install on iPhone: Safari → Share → Add to
Home Screen. All personal data stays encrypted on your devices; the repository holds code and
synthetic examples only.

## How NORTH works

Tap a topic to jump to its flow and its table. Each topic shows a diagram first, then a table of
what is **stored**, where it is **read** back, what **uses** it, and how you **remove** it.
Examples use synthetic values only.

| Topic | In one line |
|---|---|
| [Data](#data-lifecycle) | Every record, from typing it to deleting it: store → read → use → sync → back up → delete |
| [Windows and plans](#windows-and-plans) | Time windows for the day and the plans inside them |
| [Goals and habits](#goals-and-habits) | Effort goals with the 1% a day rule, habits and money goals |
| [Money and forecast](#money-and-forecast) | Accounts, transactions, commitments and the forecast on Compass |
| [Trips and Schengen](#trips-and-schengen) | Trips, stays, flights and the 90/180 Schengen days |
| [Email](#email) | Emailing your windows now or on a schedule, with a locked restore file |
| [Sync and devices](#sync-and-devices) | One encrypted copy keeps phone and laptop the same |
| [Keys](#keys) | Passphrase, vault key, NORTH key and push keys: who holds what |
| [Notifications](#notifications) | Reminders from the open app, and pushes from the server with NORTH closed |
| [Assistant](#assistant) | Ask NORTH, Ask Claude and the Claude connector; nothing changes until you approve |
| [Backup and restore](#backup-and-restore) | An encrypted file you keep, and restoring windows from an email |
| [Wipe and delete](#wipe-and-delete) | Deleting one record, clearing finance data, or erasing the device |

Where each topic lives in the app: [Screens](#screens).

### Data lifecycle

```mermaid
flowchart LR
  T["1 Store<br/>you type on a screen"] --> V[("Vault on the device<br/>IndexedDB north-vault<br/>AES-256-GCM per record")]
  V --> R["2 Read<br/>unlock with your passphrase"]
  R --> U["3 Use<br/>packages/domain works out<br/>forecast, pace, 1%, Schengen"]
  V --> S["4 Sync<br/>sealed copy to the server<br/>(ciphertext only)"]
  V --> B["5 Back up<br/>encrypted file you keep"]
  V --> D["6 Delete<br/>one record, finance data,<br/>or the whole device"]
```

| Step | What happens | Code | More |
|---|---|---|---|
| 1. Store | A screen sends one change to the store; only the changed records are encrypted and rewritten | `apps/web/src/store.tsx`, `packages/storage/src/vault.ts` | [data-flow §2](docs/data-flow.md#2-stored-on-the-device-encrypted-adr-0009) |
| 2. Read | Your passphrase gives the vault key (PBKDF2, 600,000 rounds); the key stays in memory only while unlocked | `packages/storage/src/crypto.ts` | [Keys](#keys) |
| 3. Use | Pure functions take the workspace and today's date and return numbers and lists; they never store or send | `packages/domain/src/*.ts`, `apps/web/src/derive.ts` | [data-flow §3](docs/data-flow.md#3-used-to-work-things-out-packagesdomain) |
| 4. Sync | The workspace is gzipped, sealed with a key from the NORTH key and merged record by record | `apps/web/src/devicesync.ts`, `packages/storage/src/devicesync.ts` | [Sync and devices](#sync-and-devices) |
| 5. Back up | Settings → Data & privacy makes an archive locked with a passphrase you choose | `packages/storage/src/archive.ts` | [Backup and restore](#backup-and-restore) |
| 6. Delete | Delete a record where it is shown, clear finance data, or erase the device | `apps/web/src/views/Money.tsx` (`WipeLocal`) | [Wipe and delete](#wipe-and-delete) |

| Data | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Everything you enter | the vault on each device, encrypted | after unlocking, by every screen | the rules in `packages/domain` | delete it on its screen, or [Wipe and delete](#wipe-and-delete) |
| Screen choices (theme, plan mode, folded cards) | the browser's localStorage on that device | that device only | the layout only | clearing the browser's site data |
| Sync copy | Upstash Redis behind NORTH's server, as ciphertext | your other devices, with the NORTH key | keeping devices the same | delete records or clear finance data, then sync (erasing one device leaves the copy for your others) |

### Screens

```mermaid
flowchart LR
  C["Compass<br/>key numbers + Money"] --- G["Goals and habits"]
  G --- P["Plan<br/>Timeline · Windows · Trips"]
  P --- F["Forecast"]
  F --- S["Settings"]
```

| Screen | What it is for | Topics |
|---|---|---|
| Compass | Net liquidity, forecast savings, daily spend and Schengen days first (more numbers folded); the **Money** section with Transactions, Commitments, Accounts and Import, and one-tap **Add income or expense**; Ask NORTH and custom modules | [Money and forecast](#money-and-forecast), [Assistant](#assistant) |
| Goals and habits | Money goals and the **1% a day** card for effort goals, labels and habits | [Goals and habits](#goals-and-habits) |
| Plan | **Timeline** (time as currency), **Windows** (the day's windows and plans, with the Goals today strip), **Trips** (trips and past Schengen stays) | [Windows and plans](#windows-and-plans), [Trips and Schengen](#trips-and-schengen) |
| Forecast | Cash by period, scenarios and the Schengen calendar | [Money and forecast](#money-and-forecast) |
| Settings | Email, scheduled emails, sync and devices, keys, notifications, assistant, data and privacy, appearance | [Email](#email), [Sync and devices](#sync-and-devices), [Keys](#keys), [Notifications](#notifications), [Backup and restore](#backup-and-restore) |

### Windows and plans

```mermaid
flowchart LR
  A["Plan → Windows<br/>add a window or a plan"] --> V[("Vault: windows,<br/>planItems, routines")]
  V --> D["packages/domain<br/>windows.ts · daywindows.ts · plan.ts"]
  D --> S["Day view, pace, How I did,<br/>Timeline"]
  V --> N["Reminders<br/>(titles and times only)"]
  V --> X["Plan snapshot for Claude<br/>(windows ±14 days, never finances)"]
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Windows, plans, routines, action items, costs on plans | vault (`windows`, `planItems`, `routines`) | Plan → Windows and Timeline | pace, How I did, carry-over, costs on Compass | delete the plan or window in Plan; erase the device |
| Reminder list | NORTH's server (`north:nudges`), next 30 days, titles and times only | the push sender | [Notifications](#notifications) | turn notifications off in Settings |
| Plan snapshot | NORTH's server (`north:plan`) | Claude, after sign-in | proposals you approve or dismiss | overwritten on every change; sent only while this device is connected to NORTH's server |

### Goals and habits

```mermaid
flowchart LR
  A["Goals → 1% a day<br/>add a goal or label"] --> V[("Vault: goals<br/>with effort")]
  P["Finished plans<br/>linked with goalId"] --> O
  V --> O["onepercent.ts<br/>1% floor, pace, streak"]
  O --> G["Goals card"]
  O --> W["Plan → Windows<br/>Goals today strip"]
  C["Claude reply pasted<br/>NORTH-TARGET v1"] --> K["checked + preview"] --> V
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Effort goals and labels (target, deadline, milestones) | vault (`goals[].effort`) | Goals and habits; Plan → Windows strip | the 1% floor and the pace needed, counted only from finished plans | Close, or delete the goal |
| Link from a plan to a goal | vault (`planItems[].goalId`) | the plan editor's **Counts toward** | the goal's done minutes | choose no goal in the plan editor |
| Money goals (costs and dates) | vault (`goals`) | Goals and habits, Compass | the forecast | delete the goal |

### Money and forecast

```mermaid
flowchart LR
  Q["Compass → Money<br/>Add income or expense"] --> V[("Vault: accounts,<br/>transactions, rules")]
  I["Import tab<br/>bank CSV or NORTH template"] --> P["Preview + fix rows"] --> V
  V --> F["forecast.ts · money.ts<br/>moneystory.ts"]
  F --> C["Compass key numbers"]
  F --> FC["Forecast screen"]
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Accounts and opening balances | vault (`accounts`, opening-balance transactions) | Compass → Money → Accounts | net liquidity, checking, cash, card debt | edit in Accounts; Clear data → finance data only |
| Transactions | vault (`transactions`) | Compass → Money → Transactions | daily spend, money story | **Delete** on the row |
| Commitments (recurring income and costs) | vault (`rules`) | Compass → Money → Commitments | forecast and scenarios | **Delete** in Commitments |
| Imported files | not kept: only the rows you approve are stored | Compass → Money → Import | the records above | delete the rows; re-import replaces the previous import |

### Trips and Schengen

```mermaid
flowchart LR
  A["Plan → Trips<br/>add a trip, flight, stay"] --> V[("Vault: trips,<br/>presence")]
  V --> T["travel.ts · schengen.ts"]
  T --> F["Forecast costs and<br/>Schengen days left"]
  T --> C["Compass: next travel,<br/>Schengen days"]
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Trips (flights, stays, prices) | vault (`trips`) | Plan → Trips; search | trip costs in the forecast, next travel on Compass | delete the trip in Plan → Trips |
| Past Schengen stays | vault (`presence`) | Plan → Trips | 90/180 days left | **Remove** on the stay |

### Email

```mermaid
sequenceDiagram
  participant D as Your device
  participant S as NORTH server
  participant R as Resend
  D->>S: confirm your address (6-digit code)
  D->>D: build subject, body and a restore file locked with your password
  D->>S: send now, or schedule (prepared for the next 6 days)
  S->>R: deliver to your confirmed address only
  R-->>D: the email in your inbox
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Your confirmed address and today's send count | NORTH's server (Redis) | the server, before each send | only your own address can receive | **Remove address** in Settings → Email |
| Scheduled emails (body plain, file locked) | NORTH's server until sent, then deleted; last 40 results kept | QStash calls the server at the time | arriving with NORTH closed | **Remove** the schedule in Settings |
| The restore file password | nowhere: you keep it | you, when restoring | unlocking the file | — |

### Sync and devices

```mermaid
sequenceDiagram
  participant P as Phone
  participant S as NORTH server
  participant L as Laptop
  P->>P: seal the workspace (gzip + AES-256-GCM, key from the NORTH key)
  P->>S: upload naming the revision it started from
  L->>S: pull the sealed copy
  L->>L: open it and merge record by record
  Note over S: a stale upload is refused, so nothing is silently overwritten
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Sealed workspace copy and revision | Upstash Redis (`north:sync:blob`, `north:sync:rev`), ciphertext only | your devices with the NORTH key | keeping devices the same | delete records or clear finance data, then let it sync |
| Last synced fingerprints | localStorage on each device | that device | three-way merge | erase the device |
| One-time device code | NORTH's server, 10 minutes | the new device | adding a device without copying keys | expires by itself |

### Keys

```mermaid
flowchart TB
  PP["Passphrase<br/>(per device)"] --> VK["Vault key<br/>memory only"] --> V[("Vault")]
  NK["NORTH key<br/>(in the vault and in Vercel)"] --> SK["Sync key"] --> SC[("Sealed sync copy")]
  NK --> SI["Signs devices and Claude in"]
  VP["VAPID key pair"] --> PU["Signs every push"]
```

| Key | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Passphrase | nowhere: only you know it | you, to unlock | makes the vault key | — (no recovery copy) |
| Vault key | memory only, while unlocked | the vault | encrypting each record | **Lock** drops it |
| NORTH key | the locked vault, and Vercel's settings | device sync, server calls, Claude sign-in | sealing the sync copy, signing in | erase the device; change it in Vercel |
| VAPID keys and server keys (Resend, Redis, QStash) | Vercel's settings, never the repository | the server | pushes, email, storage | remove them in Vercel |

### Notifications

```mermaid
sequenceDiagram
  participant D as Device
  participant S as NORTH server
  participant Q as QStash
  D->>S: next 30 days of reminders (titles, times; no costs, no places)
  S->>Q: one delivery per reminder
  Q->>S: at the minute
  S->>D: Web Push, even with NORTH closed
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Reminders while NORTH is open | nothing extra: worked out from the vault | the open app | window and plan alerts | change or delete the plan |
| Push address of each device | NORTH's server (`north:subs`) | the push sender | delivering pushes | **Turn off** in Settings → Notifications |
| Reminder list | NORTH's server (`north:nudges`) | the push sender | the right minute | **Turn off**; it is replaced on every change |

### Assistant

```mermaid
flowchart LR
  Q["Ask NORTH"] --> A["answer.ts<br/>answers from your data on the device"]
  C["Ask Claude"] --> M["You copy a message<br/>with only what it needs"] --> R["You paste the reply"] --> PV["Checked + preview"] --> AP["You approve"]
  CL["Claude connector"] --> SN["reads the plan snapshot"] --> PR["proposes changes"] --> AP
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Questions to Ask NORTH | not kept | the device | answers from balances, trips, forecast and plans | — |
| Ask Claude messages and replies | nothing is sent by NORTH: you copy and paste | you and Claude | targets, prices, plans after your approval | don't approve; a bad reply changes nothing |
| Claude's proposals | NORTH's server (`north:proposals`) | your devices | changes you approve | **Dismiss** |

### Backup and restore

```mermaid
flowchart LR
  V[("Vault")] --> B["Download encrypted backup<br/>locked with a passphrase you choose"] --> F["File you keep"]
  F --> R["Restore: checked, then replaces the workspace"]
  E["Email with a locked file"] --> RW["Restore windows: preview,<br/>add missing or replace, Undo"]
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| Encrypted backup file | wherever you save it; NORTH never uploads it | Settings → Data & privacy → Restore | a full restore | delete the file |
| Windows from an email | the locked file in your inbox | Settings → Data & privacy → Restore windows | adding windows and plans back | **Undo** after restoring |

### Wipe and delete

```mermaid
flowchart LR
  O["One record"] --> D1["Delete on its screen"]
  F["Finance data"] --> D2["Clear data → Finance data only<br/>(plans, windows and goals stay)"]
  E["This device"] --> D3["Clear data → Everything<br/>type DELETE"]
  D3 --> L["Vault erased on this device"]
```

| What | Stored | Read | Used | Remove |
|---|---|---|---|---|
| A single record | vault (and the sync copy after sync) | its screen | as above | **Delete** on its screen; sync carries the deletion |
| All finance data | vault | Compass, Forecast | money views | Settings → Data & privacy → **Clear data…** → Finance data only |
| Everything on this device | vault and its settings | — | — | **Clear data…** → Everything; type DELETE (the sync copy stays for your other devices) |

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
