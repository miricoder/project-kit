# NORTH technical design

> **Status as of 2026-12-11 (slices 1–77).** 24 processes across 27 systems: 18 live, 2 ready, needs you, 2 built, not set up, 1 written, not installed, 1 retired.
> Generated from [`model.json`](model.json) by `scripts/design-doc.mjs`; a test fails if this page and the model disagree.

**How to read this on GitHub:** pick a process in the index below to jump to its end-to-end flow (sequence diagram, systems, inputs, outputs, result, status and setup). Every system is in the [catalog](#systems-catalog). For the hover version, where pointing at a process or a system lights up its path on the map, open [`explorer.html`](explorer.html) (download it, or use the link in the pull request / chat).

**Status key:** 🟢 Live = Deployed and working today · ✅ Complete = Phase finished and recorded by pk · 🟡 Ready, needs you = Deployed; one step of yours turns it on · ⚪ Built, not set up = Code and tests exist; not running anywhere · 🟠 Written, not installed = Waiting for your approval · 🟠 Blocked, needs you = Phase waiting for your approval · ⏭️ Waived = Skipped by your decision · ⚫ Not started = Not begun · ⏹️ Retired = Removed by your decision; data kept

## Contents

1. [System map](#system-map)
2. [Process index](#process-index)
3. [Processes, end to end](#processes-end-to-end)
4. [Systems catalog](#systems-catalog)
5. [How Project Kit built NORTH](#how-project-kit-built-north)
6. [Related documents](#related-documents)

## System map

The main links between systems. Dotted: built but not set up, or waiting for you. Each process below draws its own complete path.

```mermaid
flowchart TB
  subgraph device["Your devices"]
    phone["iPhone app"]:::live
    laptop["Laptop browser"]:::live
    app["NORTH app (React)"]:::live
    domain["Domain engine"]:::live
    vault["Encrypted vault"]:::live
    sw["Service worker"]:::live
    sync["Sync engine"]:::live
  end
  subgraph vercel["Vercel"]
    static["Static hosting"]:::live
    fn["NORTH function"]:::live
    mcp["Claude connector (MCP + OAuth)"]:::ready
  end
  subgraph upstash["Upstash"]
    redis["Redis"]:::live
    qstash["QStash"]:::live
  end
  subgraph external["Outside services"]
    push["Apple / browser push"]:::live
    resend["Resend (email)"]:::live
    claude["Claude"]:::ready
    skill["Time Coach skill"]:::ready
    calendar["Calendar / Reminders"]:::live
    files["Your files"]:::live
    share["Share sheet"]:::live
  end
  subgraph build["Build and delivery"]
    github["GitHub repository"]:::live
    pk["Project Kit"]:::live
    tests["Test suite"]:::live
    vbuild["Vercel build"]:::live
    ci["GitHub Actions CI"]:::pending
  end
  subgraph optional["Built, not set up"]
    api["Private server"]:::optional
    ollama["Local AI"]:::optional
    expo["Native iPhone shell"]:::optional
  end
  phone -->|runs| app
  laptop -->|runs| app
  static -->|app files| sw
  sw -->|starts| app
  app -->|encrypted save| vault
  app -->|computes| domain
  app -->|changes| sync
  sync -->|ciphertext| fn
  fn -->|read / write| redis
  fn -->|schedule| qstash
  qstash -->|at the time| fn
  fn -->|encrypted push| push
  push -->|notification| sw
  claude -->|OAuth + tools| mcp
  mcp -->|plan snapshot| redis
  skill -->|rules| claude
  files -->|import| app
  app -->|.ics| calendar
  app -->|image, link| share
  pk -->|slice gate| tests
  github -->|push to north| vbuild
  vbuild -->|deploy| static
  github -.->|not installed| ci
  app -.->|not set up| api
  app -.->|not set up| ollama
  expo -.->|not used| phone
  fn -->|email| resend
  classDef live fill:#e7f6ec,stroke:#1f8a4c,color:#0b2e19
  classDef ready fill:#fff6db,stroke:#b8860b,color:#3d2c00
  classDef optional fill:#f1f1f1,stroke:#9a9a9a,color:#444,stroke-dasharray:4 3
  classDef pending fill:#ffe9d6,stroke:#c25e00,color:#3d1d00
```

## Process index

| Process | Status | Systems it touches | Needs from you |
|---|---|---|---|
| **Everyday use** | | | |
| [Open and unlock](#open-and-unlock) | 🟢 Live | iPhone app, Service worker, NORTH app (React), Encrypted vault | Choose a passphrase on first open. Each device can have its own. |
| [Import a file](#import-a-file) | 🟢 Live | Your files, NORTH app (React), Domain engine, Encrypted vault | None. Template: docs/import-template.md. |
| [Today's story and the forecast](#todays-story-and-the-forecast) | 🟢 Live | Encrypted vault, Domain engine, NORTH app (React) | None. |
| [Trips and Schengen days](#trips-and-schengen-days) | 🟢 Live | Encrypted vault, Domain engine, NORTH app (React) | None. |
| [Goals](#goals) | 🟢 Live | NORTH app (React), Domain engine, Encrypted vault | None. |
| [Backup, restore and wipe](#backup-restore-and-wipe) | 🟢 Live | Encrypted vault, NORTH app (React), Your files | None. |
| [Install and update](#install-and-update) | 🟢 Live | iPhone app, Static hosting, Service worker, NORTH app (React) | Once: Share → Add to Home Screen. |
| [Ask NORTH](#ask-north) | 🟢 Live | NORTH app (React), Domain engine, Local AI | None for computed answers. |
| **Planning** | | | |
| [Plan Notebook](#plan-notebook) | ⏹️ Retired | NORTH app (React), Domain engine, Encrypted vault, Share sheet | None. |
| [Plan Timeline](#plan-timeline) | 🟢 Live | Encrypted vault, Domain engine, NORTH app (React) | None. Plan → Timeline. |
| [Windows: plan and run the day](#windows-plan-and-run-the-day) | 🟢 Live | NORTH app (React), Domain engine, Encrypted vault | None. Plan → Windows. |
| [Reminders without a server](#reminders-without-a-server) | 🟢 Live | Domain engine, NORTH app (React), Calendar / Reminders | None. |
| [Plan with Claude by copy and paste](#plan-with-claude-by-copy-and-paste) | 🟢 Live | NORTH app (React), Claude, Domain engine, Encrypted vault | None. |
| **Server, sync and Claude** | | | |
| [Notifications with NORTH closed](#notifications-with-north-closed) | 🟢 Live | NORTH app (React), Apple / browser push, NORTH function, Redis, QStash, Service worker | Per device: Settings → Sync, devices and Claude → Turn on notifications. |
| [Email my windows](#email-my-windows) | 🟢 Live | NORTH app (React), NORTH function, Redis, Resend (email), QStash | Settings → Email → confirm your address with the link, or the 6-digit code in the email. Scheduled emails: Settings → Scheduled emails, with a saved password. |
| [Same data on phone and laptop](#same-data-on-phone-and-laptop) | 🟢 Live | Encrypted vault, Sync engine, NORTH function, Redis | Devices → Turn on sync on the first device; add others with a link. |
| [Add a device with a link](#add-a-device-with-a-link) | 🟢 Live | iPhone app, NORTH app (React), NORTH function, Redis, Share sheet, Laptop browser, Sync engine | None beyond sync on the first device. |
| [Plan with Claude through the connector](#plan-with-claude-through-the-connector) | 🟡 Ready, needs you | NORTH app (React), NORTH function, Redis, Claude, Claude connector (MCP + OAuth), Encrypted vault | In Claude: Settings → Connectors → Add custom connector → https://north-blush.vercel.app/mcp. Sign in with the NORTH key. |
| [Time Coach skill](#time-coach-skill) | 🟡 Ready, needs you | NORTH app (React), Your files, Time Coach skill, Claude connector (MCP + OAuth) | Settings → Sync, devices and Claude → download; Claude → Customize → Skills → upload. |
| **Building and delivering** | | | |
| [Deliver a change to your phone](#deliver-a-change-to-your-phone) | 🟢 Live | Project Kit, GitHub repository, Test suite, Vercel build, Static hosting, iPhone app | None. |
| [CI on GitHub](#ci-on-github) | 🟠 Written, not installed | GitHub repository, GitHub Actions CI, Test suite | Approve copying apps/north/ci/north-ci.yml into .github/workflows. |
| [Project Kit pipeline](#project-kit-pipeline) | 🟢 Live | Project Kit, GitHub repository, Test suite, Vercel build | — |
| **Built, not set up** | | | |
| [Private server and outbox sync](#private-server-and-outbox-sync) | ⚪ Built, not set up | NORTH app (React), Private server | Docker, MongoDB and Tailscale on your computer (you chose not to). |
| [Native iPhone app](#native-iphone-app) | ⚪ Built, not set up | Native iPhone shell, iPhone app | A Mac with Xcode. |

## Processes, end to end

### Everyday use

#### Open and unlock

**Status:** 🟢 Live · **Why:** Every session starts here; nothing is readable before it.

```mermaid
sequenceDiagram
  autonumber
  participant phone as iPhone app
  participant sw as Service worker
  participant app as NORTH app (React)
  participant vault as Encrypted vault
  phone->>sw: App opens, shell comes from the cache, even offline
  sw->>app: App starts
  app->>vault: Passphrase → PBKDF2 → AES-GCM key, workspace decrypted
  vault->>app: Workspace in memory, every change saved back encrypted
```

| | |
|---|---|
| **Systems** | [iPhone app](#iphone-app) → [Service worker](#service-worker) → [NORTH app (React)](#north-app-react) → [Encrypted vault](#encrypted-vault) |
| **Inputs** | Your passphrase |
| **Outputs** | Decrypted workspace in memory; Encrypted saves to IndexedDB |
| **End result** | NORTH opens with your data; the passphrase never leaves the device. |
| **Setup** | Choose a passphrase on first open. Each device can have its own. |
| **Built in** | slices 4, 5 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0009](../adr/0009-webcrypto-aes-gcm-with-pbkdf2-for-the-web-store.md) |
| **Proven by** | [`tests/storage`](../../tests/storage), [`tests/e2e/entry.e2e.test.ts`](../../tests/e2e/entry.e2e.test.ts), [`tests/e2e/shell.e2e.test.ts`](../../tests/e2e/shell.e2e.test.ts) |

[↑ Process index](#process-index)

#### Import a file

**Status:** 🟢 Live · **Why:** Gets real accounts, transactions and trips in without typing.

```mermaid
sequenceDiagram
  autonumber
  participant files as Your files
  participant app as NORTH app (React)
  participant domain as Domain engine
  participant vault as Encrypted vault
  files->>app: Pick a CSV, XLSX or NORTH template
  app->>domain: Parse, detect columns, validate each row
  domain->>domain: Group flights and stays into trips, reconcile costs with their trip on evidence
  domain->>app: Preview: every row with a reason, correct any cell in place, re-checked
  app->>vault: Confirm → records saved, what was added is remembered for review
```

| | |
|---|---|
| **Systems** | [Your files](#your-files) → [NORTH app (React)](#north-app-react) → [Domain engine](#domain-engine) → [Encrypted vault](#encrypted-vault) |
| **Inputs** | A CSV, XLSX or template file |
| **Outputs** | Accounts, transactions, rules, trips, stays, costs; Import record with warnings |
| **End result** | Your data in NORTH, with nothing guessed silently. The file never leaves the device. |
| **Setup** | None. Template: docs/import-template.md. |
| **Built in** | slices 6, 13, 15, 16, 23, 24, 25, 26 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0015](../adr/0015-imports-are-corrected-as-data.md), [ADR-0016](../adr/0016-one-reconciliation-engine-for-trip-costs.md) |
| **Proven by** | [`tests/imports`](../../tests/imports), [`tests/domain/reconcile.test.ts`](../../tests/domain/reconcile.test.ts) |

[↑ Process index](#process-index)

#### Today's story and the forecast

**Status:** 🟢 Live · **Why:** Answers whether you are on track, in one sentence.

```mermaid
sequenceDiagram
  autonumber
  participant vault as Encrypted vault
  participant domain as Domain engine
  participant app as NORTH app (React)
  vault->>domain: Accounts, transactions, recurring rules, trips, goals
  domain->>domain: Ledger snapshot, FX at stored rates, recurrence, daily balance forecast, reserve check
  domain->>app: 30-second story, net liquidity, Forecast chart and periods
```

| | |
|---|---|
| **Systems** | [Encrypted vault](#encrypted-vault) → [Domain engine](#domain-engine) → [NORTH app (React)](#north-app-react) |
| **Inputs** | Your records |
| **Outputs** | Today: story and metrics; Forecast: balance by day, month and quarter |
| **End result** | "On track — +$X by date" or the first day the reserve is at risk. |
| **Setup** | None. |
| **Built in** | slices 1, 2, 4, 27 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0004](../adr/0004-money-as-integer-minor-units.md), [ADR-0005](../adr/0005-in-house-plaindate-instead-of-temporal-polyfill.md), [ADR-0006](../adr/0006-navigation-labels-today-forecast-workspace.md) |
| **Proven by** | [`tests/domain/ledger.test.ts`](../../tests/domain/ledger.test.ts), [`tests/domain/forecast.test.ts`](../../tests/domain/forecast.test.ts) |

[↑ Process index](#process-index)

#### Trips and Schengen days

**Status:** 🟢 Live · **Why:** Keeps you inside 90 days in any 180 in the Schengen area.

```mermaid
sequenceDiagram
  autonumber
  participant vault as Encrypted vault
  participant domain as Domain engine
  participant app as NORTH app (React)
  vault->>domain: Trips, legs, stays, presence days
  domain->>app: Days used and left on a rolling 180-day window, trip costs in the forecast
```

| | |
|---|---|
| **Systems** | [Encrypted vault](#encrypted-vault) → [Domain engine](#domain-engine) → [NORTH app (React)](#north-app-react) |
| **Inputs** | Trips from imports or entered |
| **Outputs** | Schengen days left; Trip costs |
| **End result** | You see days left before you book. |
| **Setup** | None. |
| **Built in** | slices 3, 15 ([backlog](../backlog.md)) |
| **Proven by** | [`tests/domain/travel.test.ts`](../../tests/domain/travel.test.ts) |

[↑ Process index](#process-index)

#### Goals

**Status:** 🟢 Live · **Why:** Races, trips and plans you are still deciding on, with their costs; and goals and habits that move at least 1% a day.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant domain as Domain engine
  participant vault as Encrypted vault
  app->>domain: Goal with costs, place, dates, decision
  domain->>app: Ordered list, decided goals join the forecast
  app->>domain: Effort goal or label: target effort by hand or from a pasted Claude reply (NORTH-TARGET v1), checked and previewed
  domain->>app: 1% a day from finished linked plans: met on the floor, pace needed beside it, streak, habits 1% better than last week, Plan strip shows today's goals
  app->>vault: Saved
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [Domain engine](#domain-engine) → [Encrypted vault](#encrypted-vault) |
| **Inputs** | Goal details; Target effort, deadline, Claude's reply |
| **Outputs** | Ordered goals; Costs in the forecast when decided; 1% floor, pace and status per goal; Goals today strip in Plan |
| **End result** | One list of what you want, what it costs and what is still open. |
| **Setup** | None. |
| **Built in** | slices 29, 92 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0017](../adr/0017-goals-are-owner-ordered-decisions-with-costs.md), [ADR-0019](../adr/0019-windows-mode-time-windows-with-success-criteria.md) |
| **Proven by** | [`tests/domain/goals.test.ts`](../../tests/domain/goals.test.ts), [`tests/e2e/goals.e2e.test.ts`](../../tests/e2e/goals.e2e.test.ts), [`tests/domain/onepercent92.test.ts`](../../tests/domain/onepercent92.test.ts), [`tests/e2e/onepercent92.e2e.test.ts`](../../tests/e2e/onepercent92.e2e.test.ts) |

[↑ Process index](#process-index)

#### Backup, restore and wipe

**Status:** 🟢 Live · **Why:** Your data is yours: take it out, bring it back, or erase it.

```mermaid
sequenceDiagram
  autonumber
  participant vault as Encrypted vault
  participant app as NORTH app (React)
  participant files as Your files
  vault->>app: Workspace read
  app->>files: Encrypted archive file saved
  files->>app: Restore: file + passphrase
  app->>vault: Replaced, wipe keeps plans unless asked
```

| | |
|---|---|
| **Systems** | [Encrypted vault](#encrypted-vault) → [NORTH app (React)](#north-app-react) → [Your files](#your-files) |
| **Inputs** | Passphrase; A backup file to restore |
| **Outputs** | Encrypted archive; Restored or erased workspace |
| **End result** | A file you keep; nothing on any server. |
| **Setup** | None. |
| **Built in** | slices 10, 28 ([backlog](../backlog.md)) |
| **Proven by** | [`tests/storage`](../../tests/storage), [`tests/e2e/entry.e2e.test.ts`](../../tests/e2e/entry.e2e.test.ts) |

[↑ Process index](#process-index)

#### Install and update

**Status:** 🟢 Live · **Why:** The phone always runs the latest version without an App Store.

```mermaid
sequenceDiagram
  autonumber
  participant phone as iPhone app
  participant static as Static hosting
  participant sw as Service worker
  participant app as NORTH app (React)
  phone->>static: Add to Home Screen from Safari
  static->>sw: New version deployed, service worker sees new files
  sw->>app: Update banner, reopen NORTH to switch
```

| | |
|---|---|
| **Systems** | [iPhone app](#iphone-app) → [Static hosting](#static-hosting) → [Service worker](#service-worker) → [NORTH app (React)](#north-app-react) |
| **Inputs** | A new deploy |
| **Outputs** | The new version on the device |
| **End result** | Close and reopen NORTH; the version in the side bar shows the commit. |
| **Setup** | Once: Share → Add to Home Screen. |
| **Built in** | slices 11, 12 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0012](../adr/0012-pwa-first-native-iphone-via-free-personal-team.md), [ADR-0013](../adr/0013-deterministic-release-gate-extends-pk-ship.md) |
| **Proven by** | [`tests/e2e/install.e2e.test.ts`](../../tests/e2e/install.e2e.test.ts), [`tests/e2e/offline.e2e.test.ts`](../../tests/e2e/offline.e2e.test.ts) |

[↑ Process index](#process-index)

#### Ask NORTH

**Status:** 🟢 Live · **Why:** Questions about your money, answered from your data.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant domain as Domain engine
  participant ollama as Local AI
  app->>domain: Question matched to a computed answer
  domain->>app: Answer marked: computed by NORTH, no AI model
  app->>ollama: Only if a local model is set up (it is not)
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [Domain engine](#domain-engine) → [Local AI](#local-ai) |
| **Inputs** | Your question |
| **Outputs** | A plain-text answer |
| **End result** | Today: deterministic answers. The local model path stays off. |
| **Setup** | None for computed answers. |
| **Built in** | slices 9, 27 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0010](../adr/0010-provider-independent-ai-behind-a-policy-gateway.md) |
| **Proven by** | [`tests/domain/answer.test.ts`](../../tests/domain/answer.test.ts), [`tests/ai`](../../tests/ai) |

[↑ Process index](#process-index)

### Planning

#### Plan Notebook

**Status:** ⏹️ Retired · **Why:** Retired in slice 41: planning moved into Windows. Saved plans are unchanged; old pages stay in the vault unused.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant domain as Domain engine
  participant vault as Encrypted vault
  participant share as Share sheet
  app->>domain: Pages (week, matrix, lined, Board removed in slice 39), plans with priority, deadline, duration, category, status
  domain->>app: Day planner, focus, carry-over of unfinished plans, reschedule
  app->>vault: Saved
  app->>share: Share page as an image
  app->>app: A day's plan shows the window it is in
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [Domain engine](#domain-engine) → [Encrypted vault](#encrypted-vault) → [Share sheet](#share-sheet) |
| **Inputs** | Your plans and notes |
| **Outputs** | Week and day pages; Carry-over prompts; Page image |
| **End result** | Each day planned; unfinished plans offered for a new day. |
| **Setup** | None. |
| **Built in** | slices 18, 19, 20, 21, 27, 39, 41 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0014](../adr/0014-plan-notebook-pages-are-boards.md) |
| **Proven by** | [`tests/domain/plan.test.ts`](../../tests/domain/plan.test.ts), [`tests/e2e/plan.e2e.test.ts`](../../tests/e2e/plan.e2e.test.ts) |

[↑ Process index](#process-index)

#### Plan Timeline

**Status:** 🟢 Live · **Why:** One bird's-eye view: what is on now, what is next, what is undecided, and whether time spent is paying off.

```mermaid
sequenceDiagram
  autonumber
  participant vault as Encrypted vault
  participant domain as Domain engine
  participant app as NORTH app (React)
  vault->>domain: All plans and windows
  domain->>app: Board: Now (today's windows, plans with no window), Next (six days), Later (no date)
  domain->>app: Time as currency: planned vs earned minutes for 1D, 1W, 1M, 1Y, 5Y
  app->>app: List: plans by day, week, month or year, hover or tap for details
  app->>vault: Assign, a day for a Later idea, or a status change: saved on the same plan record
```

| | |
|---|---|
| **Systems** | [Encrypted vault](#encrypted-vault) → [Domain engine](#domain-engine) → [NORTH app (React)](#north-app-react) |
| **Inputs** | Existing plans |
| **Outputs** | Now / Next / Later board; Time as currency chart; Day / Week / Month / Year list |
| **End result** | Every plan at a glance; change a status in one tap. |
| **Setup** | None. Plan → Timeline. |
| **Built in** | slices 38, 39, 40 ([backlog](../backlog.md)) |
| **Proven by** | [`tests/domain/daywindows.test.ts`](../../tests/domain/daywindows.test.ts), [`tests/domain/timeline.test.ts`](../../tests/domain/timeline.test.ts), [`tests/e2e/timeline.e2e.test.ts`](../../tests/e2e/timeline.e2e.test.ts) |

[↑ Process index](#process-index)

#### Windows: plan and run the day

**Status:** 🟢 Live · **Why:** Windows you set yourself in day blocks; plans with a planned start and finish that roll over on their own.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant domain as Domain engine
  participant vault as Encrypted vault
  app->>domain: Quick add: one line → plan (time, length, priority, category, day), into a window or waiting
  app->>app: Focus card: the plan to do now in the running window, plans listed inside each window with a planned-vs-length meter
  app->>domain: Settings: default length and day blocks (rest or windows of a set length)
  app->>domain: Start a window now, rest until a time, or fill a free slot, label suggested if skipped
  app->>domain: Drag or tap Notebook plans from the tray into a window, each gets a planned start and finish
  domain->>app: A plan not done by its finish rolls to the next open window, or back to the tray
  domain->>app: Plans for today with no window go into the next window or free slot when it starts
  app->>vault: Saved on the same plan record Notebook and Timeline use
  app->>vault: Move or follow up: any day and time, waiting on someone, a reminder, repeats and snooze
  domain->>app: City time zones (slice 91): a window or plan naming a city in another zone is noticed on the device, use its time, keep mine or not a place, both clocks shown, stored in the device's clock
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [Domain engine](#domain-engine) → [Encrypted vault](#encrypted-vault) |
| **Inputs** | Typed plans; Day blocks and default length |
| **Outputs** | Dashboard: live window, done, rolled over, earned; Day of windows and free slots; Closing record |
| **End result** | Windows set around your day, plans that move themselves when late, one record across Notebook, Timeline and Windows. |
| **Setup** | None. Plan → Windows. |
| **Built in** | slices 32, 39, 40, 41, 42, 43, 91 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0019](../adr/0019-windows-mode-time-windows-with-success-criteria.md) |
| **Proven by** | [`tests/domain/daywindows.test.ts`](../../tests/domain/daywindows.test.ts), [`tests/domain/quickadd.test.ts`](../../tests/domain/quickadd.test.ts), [`tests/domain/windows.test.ts`](../../tests/domain/windows.test.ts), [`tests/e2e/plan.e2e.test.ts`](../../tests/e2e/plan.e2e.test.ts), [`tests/e2e/windows.e2e.test.ts`](../../tests/e2e/windows.e2e.test.ts), [`tests/domain/followup.test.ts`](../../tests/domain/followup.test.ts), [`tests/e2e/audit.e2e.test.ts`](../../tests/e2e/audit.e2e.test.ts), [`tests/domain/timezones91.test.ts`](../../tests/domain/timezones91.test.ts), [`tests/e2e/timezones91.e2e.test.ts`](../../tests/e2e/timezones91.e2e.test.ts) |

[↑ Process index](#process-index)

#### Reminders without a server

**Status:** 🟢 Live · **Why:** Alerts before each deadline that work with no setup.

```mermaid
sequenceDiagram
  autonumber
  participant domain as Domain engine
  participant app as NORTH app (React)
  participant calendar as Calendar / Reminders
  domain->>app: Nudges from plan and goal alerts (minutes before)
  app->>app: In-app nudges while open
  app->>calendar: Calendar file with alerts, or Shortcut to Reminders
```

| | |
|---|---|
| **Systems** | [Domain engine](#domain-engine) → [NORTH app (React)](#north-app-react) → [Calendar / Reminders](#calendar--reminders) |
| **Inputs** | Alerts on plans and goals |
| **Outputs** | In-app nudges; .ics file; Reminders entries |
| **End result** | You are reminded by your own calendar. Skipped when server push is on. |
| **Setup** | None. |
| **Built in** | slices 22, 30, 31 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0018](../adr/0018-reminders-are-nudges-delivered-by-calendar-first.md) |
| **Proven by** | [`tests/domain/alerts.test.ts`](../../tests/domain/alerts.test.ts) |

[↑ Process index](#process-index)

#### Plan with Claude by copy and paste

**Status:** 🟢 Live · **Why:** Works with no connector and no server.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant claude as Claude
  participant domain as Domain engine
  participant vault as Encrypted vault
  app->>claude: Copy a brief of the day
  claude->>app: Paste Claude's plan back
  app->>domain: Parsed and checked, invalid windows rejected
  app->>vault: Saved after you confirm
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [Claude](#claude) → [Domain engine](#domain-engine) → [Encrypted vault](#encrypted-vault) |
| **Inputs** | A brief; Claude's reply |
| **Outputs** | Windows for the day |
| **End result** | Claude's plan in NORTH in two pastes. |
| **Setup** | None. |
| **Built in** | slice 32 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0019](../adr/0019-windows-mode-time-windows-with-success-criteria.md) |
| **Proven by** | [`tests/domain/windows.test.ts`](../../tests/domain/windows.test.ts) |

[↑ Process index](#process-index)

### Server, sync and Claude

#### Notifications with NORTH closed

**Status:** 🟢 Live · **Why:** A real push before a deadline, like any app.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant push as Apple / browser push
  participant fn as NORTH function
  participant redis as Redis
  participant qstash as QStash
  participant sw as Service worker
  app->>push: Subscribe this device (browser asks permission)
  app->>fn: push/subscribe and push/nudges: titles and times, no costs
  fn->>redis: Store device and reminder list
  fn->>qstash: Schedule each reminder at its time (6-day horizon)
  qstash->>fn: At the time: signed push/fire
  fn->>push: Encrypt (RFC 8291), sign (VAPID), send
  push->>sw: Service worker shows the notification
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [Apple / browser push](#apple--browser-push) → [NORTH function](#north-function) → [Redis](#redis) → [QStash](#qstash) → [Service worker](#service-worker) |
| **Inputs** | Reminder titles and times; Push address |
| **Outputs** | A notification on the device |
| **End result** | The alert arrives even when NORTH is closed. Calendar export stays as the fallback. |
| **Setup** | Per device: Settings → Sync, devices and Claude → Turn on notifications. |
| **Built in** | slice 33 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0020](../adr/0020-north-server-on-vercel-for-push-and-the-claude-connector.md) |
| **Proven by** | [`tests/server/server.test.ts`](../../tests/server/server.test.ts), [`tests/e2e/cloud.e2e.test.ts`](../../tests/e2e/cloud.e2e.test.ts) |

[↑ Process index](#process-index)

#### Email my windows

**Status:** 🟢 Live · **Why:** Your windows in your inbox, with a file that restores them.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant fn as NORTH function
  participant redis as Redis
  participant resend as Resend (email)
  participant qstash as QStash
  app->>app: Build the subject, body and the restore file locked with your password
  app->>fn: email/send: subject, text, locked file
  fn->>redis: Check the confirmed address and today's count (10 a day)
  fn->>resend: Send to the confirmed address with a Stop link
  app->>app: After a window change: ask once (Now / Later / Not now), Later or a routine adds a scheduled email
  app->>fn: email/schedule: the next 6 days of emails, prepared on the device with the file locked
  fn->>qstash: One message per email, delivered at its time
  qstash->>fn: email/fire: send it if still current, log the result, a missed one waits in the app
  app->>app: Later, on any device: Restore windows from an email unlocks the file, previews it and adds only windows and plans
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [NORTH function](#north-function) → [Redis](#redis) → [Resend (email)](#resend-email) → [QStash](#qstash) |
| **Inputs** | The windows in the range you pick: today, the past or next 7 days, the past or next 30 days, or one window; A password for the restore file; Scheduled times and routines (Settings → Scheduled emails) |
| **Outputs** | One email to your confirmed address; Scheduled emails at the times you chose |
| **End result** | Your windows in your inbox, with north-windows-<date>.north that Restore windows from an email reads |
| **Setup** | Settings → Email → confirm your address with the link, or the 6-digit code in the email. Scheduled emails: Settings → Scheduled emails, with a saved password. |
| **Built in** | slices 84, 85, 86, 87, 88, 90 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0019](../adr/0019-windows-mode-time-windows-with-success-criteria.md) |
| **Proven by** | [`tests/domain/email84.test.ts`](../../tests/domain/email84.test.ts), [`tests/server/email84.test.ts`](../../tests/server/email84.test.ts), [`tests/e2e/email84.e2e.test.ts`](../../tests/e2e/email84.e2e.test.ts), [`tests/domain/email88.test.ts`](../../tests/domain/email88.test.ts), [`tests/e2e/email88.e2e.test.ts`](../../tests/e2e/email88.e2e.test.ts), [`tests/domain/restore85.test.ts`](../../tests/domain/restore85.test.ts), [`tests/e2e/restore85.e2e.test.ts`](../../tests/e2e/restore85.e2e.test.ts), [`tests/domain/schedule86.test.ts`](../../tests/domain/schedule86.test.ts), [`tests/server/schedule86.test.ts`](../../tests/server/schedule86.test.ts), [`tests/e2e/schedule86.e2e.test.ts`](../../tests/e2e/schedule86.e2e.test.ts), [`tests/server/confirm87.test.ts`](../../tests/server/confirm87.test.ts), [`tests/e2e/confirm87.e2e.test.ts`](../../tests/e2e/confirm87.e2e.test.ts), [`tests/e2e/settings90.e2e.test.ts`](../../tests/e2e/settings90.e2e.test.ts) |

[↑ Process index](#process-index)

#### Same data on phone and laptop

**Status:** 🟢 Live · **Why:** Change it anywhere, see it everywhere.

```mermaid
sequenceDiagram
  autonumber
  participant vault as Encrypted vault
  participant sync as Sync engine
  participant fn as NORTH function
  participant redis as Redis
  vault->>sync: Workspace (finances included)
  sync->>sync: gzip → AES-256-GCM with a key from the NORTH key
  sync->>fn: sync/push with the revision it started from
  fn->>redis: Compare-and-set: a stale write gets 409
  fn->>sync: Other device: sync/pull (unchanged if same revision)
  sync->>vault: Three-way merge per record, both sides kept
```

| | |
|---|---|
| **Systems** | [Encrypted vault](#encrypted-vault) → [Sync engine](#sync-engine) → [NORTH function](#north-function) → [Redis](#redis) |
| **Inputs** | Workspace on each device; NORTH key |
| **Outputs** | The same records on every device |
| **End result** | Within about 30 seconds both devices match. The server only ever holds ciphertext. |
| **Setup** | Devices → Turn on sync on the first device; add others with a link. |
| **Built in** | slices 34, 36, 37 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0021](../adr/0021-device-sync-through-north-server-encrypted-on-device.md) |
| **Proven by** | [`tests/storage/devicesync.test.ts`](../../tests/storage/devicesync.test.ts), [`tests/e2e/devicesync.e2e.test.ts`](../../tests/e2e/devicesync.e2e.test.ts) |

[↑ Process index](#process-index)

#### Add a device with a link

**Status:** 🟢 Live · **Why:** No keys to copy.

```mermaid
sequenceDiagram
  autonumber
  participant phone as iPhone app
  participant app as NORTH app (React)
  participant fn as NORTH function
  participant redis as Redis
  participant share as Share sheet
  participant laptop as Laptop browser
  participant sync as Sync engine
  phone->>app: Devices → Add a device
  app->>fn: pair/start: NORTH key encrypted with a one-time code
  fn->>redis: Kept 10 minutes
  app->>share: Link or code sent to the laptop
  laptop->>fn: Open link → pair/claim (read once, then deleted)
  laptop->>sync: Decrypt the NORTH key with the code, take the synced copy
```

| | |
|---|---|
| **Systems** | [iPhone app](#iphone-app) → [NORTH app (React)](#north-app-react) → [NORTH function](#north-function) → [Redis](#redis) → [Share sheet](#share-sheet) → [Laptop browser](#laptop-browser) → [Sync engine](#sync-engine) |
| **Inputs** | One-time code (about 50 bits) |
| **Outputs** | The laptop signed in and syncing |
| **End result** | The laptop shows the phone's data. 20 wrong codes in 10 minutes lock pairing. |
| **Setup** | None beyond sync on the first device. |
| **Built in** | slices 35, 37 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0021](../adr/0021-device-sync-through-north-server-encrypted-on-device.md) |
| **Proven by** | [`tests/server/server.test.ts`](../../tests/server/server.test.ts), [`tests/e2e/devicesync.e2e.test.ts`](../../tests/e2e/devicesync.e2e.test.ts) |

[↑ Process index](#process-index)

#### Plan with Claude through the connector

**Status:** 🟡 Ready, needs you · **Why:** Claude sees your plan and proposes windows; you decide.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant fn as NORTH function
  participant redis as Redis
  participant claude as Claude
  participant mcp as Claude connector (MCP + OAuth)
  participant vault as Encrypted vault
  app->>fn: plan/sync: routine, windows ±14 days, open plans, stats (no money)
  fn->>redis: Plan snapshot stored
  claude->>mcp: Discovery, client registration, sign-in with the NORTH key, PKCE token
  mcp->>redis: Tools read the snapshot
  claude->>mcp: propose_windows
  mcp->>redis: Proposal stored
  app->>fn: plan/proposals
  app->>vault: You approve or dismiss, approved windows saved
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [NORTH function](#north-function) → [Redis](#redis) → [Claude](#claude) → [Claude connector (MCP + OAuth)](#claude-connector-mcp--oauth) → [Encrypted vault](#encrypted-vault) |
| **Inputs** | Plan snapshot; Your approval |
| **Outputs** | Proposals; Approved windows |
| **End result** | Claude coaches from your real plan and can never change it without you. |
| **Setup** | In Claude: Settings → Connectors → Add custom connector → https://north-blush.vercel.app/mcp. Sign in with the NORTH key. |
| **Built in** | slice 33 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0020](../adr/0020-north-server-on-vercel-for-push-and-the-claude-connector.md) |
| **Proven by** | [`tests/server/server.test.ts`](../../tests/server/server.test.ts), [`tests/domain/cloud.test.ts`](../../tests/domain/cloud.test.ts) |

[↑ Process index](#process-index)

#### Time Coach skill

**Status:** 🟡 Ready, needs you · **Why:** Gives Claude NORTH's planning rules.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant files as Your files
  participant skill as Time Coach skill
  participant mcp as Claude connector (MCP + OAuth)
  app->>files: Download north-time-coach.zip
  files->>skill: Upload in Claude
  skill->>mcp: Uses get_coaching_guide and the tools above
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [Your files](#your-files) → [Time Coach skill](#time-coach-skill-1) → [Claude connector (MCP + OAuth)](#claude-connector-mcp--oauth) |
| **Inputs** | The skill file |
| **Outputs** | Claude plans the NORTH way |
| **End result** | Consistent windows, criteria and carry-over advice. |
| **Setup** | Settings → Sync, devices and Claude → download; Claude → Customize → Skills → upload. |
| **Built in** | slice 33 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0020](../adr/0020-north-server-on-vercel-for-push-and-the-claude-connector.md) |

[↑ Process index](#process-index)

### Building and delivering

#### Deliver a change to your phone

**Status:** 🟢 Live · **Why:** How every fix and feature reached you.

```mermaid
sequenceDiagram
  autonumber
  participant pk as Project Kit
  participant github as GitHub repository
  participant tests as Test suite
  participant vbuild as Vercel build
  participant static as Static hosting
  participant phone as iPhone app
  pk->>github: pk slice start N, scenarios written as tests first
  github->>tests: pk slice done N runs typecheck, build, unit, server, end-to-end, audit
  tests->>pk: Only a green run marks the slice done
  github->>vbuild: Push to north
  vbuild->>static: Build and deploy, version.json shows the commit
  static->>phone: Reopen NORTH, new version
```

| | |
|---|---|
| **Systems** | [Project Kit](#project-kit) → [GitHub repository](#github-repository) → [Test suite](#test-suite) → [Vercel build](#vercel-build) → [Static hosting](#static-hosting) → [iPhone app](#iphone-app) |
| **Inputs** | A backlog slice with its scenarios |
| **Outputs** | A deployed, tested version |
| **End result** | 41 slices delivered this way. |
| **Setup** | None. |
| **Decisions** | [ADR-0013](../adr/0013-deterministic-release-gate-extends-pk-ship.md) |
| **Proven by** | the whole suite |

[↑ Process index](#process-index)

#### CI on GitHub

**Status:** 🟠 Written, not installed · **Why:** The same gates on GitHub for every push.

```mermaid
sequenceDiagram
  autonumber
  participant github as GitHub repository
  participant ci as GitHub Actions CI
  participant tests as Test suite
  github->>ci: Push triggers the workflow
  ci->>tests: Same suite as pk slice done
```

| | |
|---|---|
| **Systems** | [GitHub repository](#github-repository) → [GitHub Actions CI](#github-actions-ci) → [Test suite](#test-suite) |
| **Inputs** | A push |
| **Outputs** | A green or red check on GitHub |
| **End result** | Not running: needs your approval to install the workflow file. |
| **Setup** | Approve copying apps/north/ci/north-ci.yml into .github/workflows. |
| **Built in** | slice 11 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0013](../adr/0013-deterministic-release-gate-extends-pk-ship.md) |

[↑ Process index](#process-index)

#### Project Kit pipeline

**Status:** 🟢 Live · **Why:** The method behind NORTH: phases, gates and slices.

```mermaid
sequenceDiagram
  autonumber
  participant pk as Project Kit
  participant github as GitHub repository
  participant tests as Test suite
  participant vbuild as Vercel build
  pk->>github: Spec and acceptance imported (design)
  pk->>pk: Judge panel waived by you
  pk->>github: initiate: backlog of slices tied to scenarios
  pk->>tests: build: pk slice done per slice
  pk->>vbuild: devops: Vercel target recorded, CI pending
```

| | |
|---|---|
| **Systems** | [Project Kit](#project-kit) → [GitHub repository](#github-repository) → [Test suite](#test-suite) → [Vercel build](#vercel-build) |
| **Inputs** | Your requirements and feedback |
| **Outputs** | research, proposal, spec, acceptance, backlog, ADRs, code |
| **End result** | Phases through build complete; devops blocked; test, security and launch not started. |
| **Setup** | — |
| **Decisions** | [ADR-0001](../adr/0001-build-in-apps-north-of-the-public-project-kit-repository.md), [ADR-0013](../adr/0013-deterministic-release-gate-extends-pk-ship.md) |

[↑ Process index](#process-index)

### Built, not set up

#### Private server and outbox sync

**Status:** ⚪ Built, not set up · **Why:** The original hosting plan, kept working in tests.

```mermaid
sequenceDiagram
  autonumber
  participant app as NORTH app (React)
  participant api as Private server
  app->>api: Passkey sign-in, outbox of changes with epochs
  api->>api: MongoDB with field encryption, egress allow-list
```

| | |
|---|---|
| **Systems** | [NORTH app (React)](#north-app-react) → [Private server](#private-server) |
| **Inputs** | — |
| **Outputs** | — |
| **End result** | Not running. Replaced by the Vercel function and device sync. |
| **Setup** | Docker, MongoDB and Tailscale on your computer (you chose not to). |
| **Built in** | slices 7, 8, 14 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0007](../adr/0007-custom-outbox-sync-with-epochs.md), [ADR-0008](../adr/0008-single-owner-passkey-authentication.md), [ADR-0011](../adr/0011-private-docker-plus-tailscale-hosting-vercel-evaluated.md) |
| **Proven by** | [`tests/api`](../../tests/api) |

[↑ Process index](#process-index)

#### Native iPhone app

**Status:** ⚪ Built, not set up · **Why:** An installed app outside the Home Screen web app.

```mermaid
sequenceDiagram
  autonumber
  participant expo as Native iPhone shell
  participant phone as iPhone app
  expo->>phone: Install with a free Apple personal team (7-day signing)
```

| | |
|---|---|
| **Systems** | [Native iPhone shell](#native-iphone-shell) → [iPhone app](#iphone-app) |
| **Inputs** | — |
| **Outputs** | — |
| **End result** | Not used; the Home Screen app does the same. |
| **Setup** | A Mac with Xcode. |
| **Built in** | slice 12 ([backlog](../backlog.md)) |
| **Decisions** | [ADR-0003](../adr/0003-react-plus-vite-pwa-for-web-expo-for-native.md), [ADR-0012](../adr/0012-pwa-first-native-iphone-via-free-personal-team.md) |
| **Proven by** | [`tests/mobile`](../../tests/mobile) |

[↑ Process index](#process-index)

## Systems catalog

### Your devices

Each device is a full NORTH. All data lives here, encrypted.

#### iPhone app

**Status:** 🟢 Live

NORTH added to the Home Screen from Safari. A progressive web app: same code as the laptop, runs offline.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/web`
- **Holds:** Nothing outside its vault
- **Setup:** Safari → north-blush.vercel.app → Share → Add to Home Screen
- **Used by:** [Open and unlock](#open-and-unlock), [Install and update](#install-and-update), [Add a device with a link](#add-a-device-with-a-link), [Deliver a change to your phone](#deliver-a-change-to-your-phone), [Native iPhone app](#native-iphone-app)

</details>

#### Laptop browser

**Status:** 🟢 Live

The same app in any modern browser. Can be installed as an app from the address bar.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/web`
- **Holds:** Nothing outside its vault
- **Setup:** Open north-blush.vercel.app
- **Used by:** [Add a device with a link](#add-a-device-with-a-link)

</details>

#### NORTH app (React)

**Status:** 🟢 Live

React 19 + Vite. Screens: Compass (with Money: transactions, commitments, accounts, import; slice 93), Goals, Plan (Timeline, Windows, Trips), Forecast, Settings (email, sync, keys, notifications, assistant, data; slice 90). Hash routes, store with patch / remote / replace actions.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/web/src`
- **Holds:** The unlocked workspace, in memory only
- **Setup:** None
- **Used by:** [Open and unlock](#open-and-unlock), [Import a file](#import-a-file), [Today's story and the forecast](#todays-story-and-the-forecast), [Trips and Schengen days](#trips-and-schengen-days), [Goals](#goals), [Backup, restore and wipe](#backup-restore-and-wipe), [Install and update](#install-and-update), [Plan Notebook](#plan-notebook), [Plan Timeline](#plan-timeline), [Windows: plan and run the day](#windows-plan-and-run-the-day), [Reminders without a server](#reminders-without-a-server), [Notifications with NORTH closed](#notifications-with-north-closed), [Email my windows](#email-my-windows), [Add a device with a link](#add-a-device-with-a-link), [Plan with Claude through the connector](#plan-with-claude-through-the-connector), [Time Coach skill](#time-coach-skill), [Plan with Claude by copy and paste](#plan-with-claude-by-copy-and-paste), [Ask NORTH](#ask-north), [Private server and outbox sync](#private-server-and-outbox-sync)

</details>

#### Domain engine

**Status:** 🟢 Live

Pure TypeScript functions: money in integer minor units, ledger, forecast, FX, Schengen 90/180, trips, imports, reconciliation, plans, goals, alerts, windows, timeline, cloud payloads.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `packages/domain/src`
- **Holds:** Nothing (pure functions)
- **Setup:** None
- **Used by:** [Import a file](#import-a-file), [Today's story and the forecast](#todays-story-and-the-forecast), [Trips and Schengen days](#trips-and-schengen-days), [Goals](#goals), [Plan Notebook](#plan-notebook), [Plan Timeline](#plan-timeline), [Windows: plan and run the day](#windows-plan-and-run-the-day), [Reminders without a server](#reminders-without-a-server), [Plan with Claude by copy and paste](#plan-with-claude-by-copy-and-paste), [Ask NORTH](#ask-north)

</details>

#### Encrypted vault

**Status:** 🟢 Live

IndexedDB store. AES-GCM with a key derived from your passphrase (PBKDF2). Holds every record: finances, trips, goals, plans, windows, routine, the NORTH key.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `packages/storage/src/vault.ts · crypto.ts`
- **Holds:** Everything, encrypted at rest
- **Setup:** Choose a passphrase on first open (per device)
- **Used by:** [Open and unlock](#open-and-unlock), [Import a file](#import-a-file), [Today's story and the forecast](#todays-story-and-the-forecast), [Trips and Schengen days](#trips-and-schengen-days), [Goals](#goals), [Backup, restore and wipe](#backup-restore-and-wipe), [Plan Notebook](#plan-notebook), [Plan Timeline](#plan-timeline), [Windows: plan and run the day](#windows-plan-and-run-the-day), [Same data on phone and laptop](#same-data-on-phone-and-laptop), [Plan with Claude through the connector](#plan-with-claude-through-the-connector), [Plan with Claude by copy and paste](#plan-with-claude-by-copy-and-paste)

</details>

#### Service worker

**Status:** 🟢 Live

Caches the app shell for offline use, shows pushed notifications, offers updates. Never caches data or /n/* calls.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/web/public/sw.js`
- **Holds:** App files only
- **Setup:** None
- **Used by:** [Open and unlock](#open-and-unlock), [Install and update](#install-and-update), [Notifications with NORTH closed](#notifications-with-north-closed)

</details>

#### Sync engine

**Status:** 🟢 Live

Seals the workspace (gzip + AES-256-GCM, key from the NORTH key), pulls and pushes it, and merges per record against the last synced base. Runs on open, on return to the app, every 30 s and 2.5 s after a change.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `packages/storage/src/devicesync.ts · apps/web/src/devicesync.ts · pairing.ts`
- **Holds:** Last synced revision and per-record hashes (localStorage)
- **Setup:** Devices → Turn on sync
- **Used by:** [Same data on phone and laptop](#same-data-on-phone-and-laptop), [Add a device with a link](#add-a-device-with-a-link)

</details>

### Vercel

north-blush.vercel.app: static app plus one stateless function.

#### Static hosting

**Status:** 🟢 Live

Serves the built app (apps/web/dist) with strict security headers (CSP, HSTS, no framing).

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `vercel.json (repo root)`
- **Holds:** App files
- **Setup:** Done
- **Used by:** [Install and update](#install-and-update), [Deliver a change to your phone](#deliver-a-change-to-your-phone)

</details>

#### NORTH function

**Status:** 🟢 Live

One Vercel function, plain JavaScript. Routes /n/* for the app (status, check, push, plan, sync, pair, email). Stateless: every call reads or writes Upstash.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `api/north.mjs → apps/north/api/_lib/core.js · push.js · stores.js · email.js`
- **Holds:** Nothing between calls
- **Setup:** Done (env: NORTH_CONNECTOR_PASSWORD, VAPID keys, Upstash keys)
- **Used by:** [Notifications with NORTH closed](#notifications-with-north-closed), [Email my windows](#email-my-windows), [Same data on phone and laptop](#same-data-on-phone-and-laptop), [Add a device with a link](#add-a-device-with-a-link), [Plan with Claude through the connector](#plan-with-claude-through-the-connector)

</details>

#### Claude connector (MCP + OAuth)

**Status:** 🟡 Ready, needs you

Same function at /mcp, /oauth/*, /.well-known/*. OAuth 2.1 with PKCE and dynamic client registration limited to Claude. Six tools: get_overview, get_windows, get_open_plans, get_coaching_guide, propose_windows, list_proposals. Claude can only propose.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/north/api/_lib/core.js`
- **Holds:** Nothing of its own; reads Redis
- **Setup:** In Claude: Settings → Connectors → Add custom connector → https://north-blush.vercel.app/mcp → sign in with the NORTH key
- **Used by:** [Plan with Claude through the connector](#plan-with-claude-through-the-connector), [Time Coach skill](#time-coach-skill)

</details>

### Upstash

Created inside Vercel: storage and timed delivery for the function.

#### Redis

**Status:** 🟢 Live

Key-value store over HTTPS. Holds the encrypted sync copy, the plan snapshot for Claude, reminder list, push addresses, Claude's proposals, one-time pairing codes, OAuth tokens (hashed).

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/north/api/_lib/stores.js`
- **Holds:** Ciphertext sync copy; plan titles and times (no money)
- **Setup:** Done (Vercel → Storage → Upstash)
- **Used by:** [Notifications with NORTH closed](#notifications-with-north-closed), [Email my windows](#email-my-windows), [Same data on phone and laptop](#same-data-on-phone-and-laptop), [Add a device with a link](#add-a-device-with-a-link), [Plan with Claude through the connector](#plan-with-claude-through-the-connector)

</details>

#### QStash

**Status:** 🟢 Live

Delivers each reminder to the function at its exact time, signed. A 6-hourly check reschedules anything beyond the 6-day horizon.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/north/api/_lib/stores.js`
- **Holds:** Scheduled messages
- **Setup:** Done
- **Used by:** [Notifications with NORTH closed](#notifications-with-north-closed), [Email my windows](#email-my-windows)

</details>

### Outside services

Things NORTH talks to but does not run.

#### Apple / browser push

**Status:** 🟢 Live

Web Push service. NORTH encrypts each message (RFC 8291) and signs it with VAPID (RFC 8292). Delivers even when NORTH is closed.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/north/api/_lib/push.js`
- **Holds:** Your device's push address
- **Setup:** Per device: Settings → Sync, devices and Claude → Turn on notifications
- **Used by:** [Notifications with NORTH closed](#notifications-with-north-closed)

</details>

#### Resend (email)

**Status:** 🟢 Live

Email service. NORTH's function sends your windows through it, only to the one address you confirmed by a link, at most 10 a day, each with a Stop link.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/north/api/_lib/email.js`
- **Holds:** The emails sent (subject, body, the locked restore file)
- **Setup:** Done (env: RESEND_API_KEY; EMAIL_FROM once a domain is verified). Settings → Email → confirm your address
- **Used by:** [Email my windows](#email-my-windows)

</details>

#### Claude

**Status:** 🟡 Ready, needs you

Claude app or claude.ai. Reads your plan through the connector, or plans by copy and paste without it.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `—`
- **Holds:** Your conversation
- **Setup:** Add the connector (see Claude connector)
- **Used by:** [Plan with Claude through the connector](#plan-with-claude-through-the-connector), [Plan with Claude by copy and paste](#plan-with-claude-by-copy-and-paste)

</details>

#### Time Coach skill

**Status:** 🟡 Ready, needs you

A Claude skill with NORTH's planning rules: windows, success criteria, carry-over limits.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `skills/north-time-coach/SKILL.md → north-time-coach.zip`
- **Holds:** Rules only
- **Setup:** Download from Settings → Sync, devices and Claude, then Claude → Customize → Skills → upload
- **Used by:** [Time Coach skill](#time-coach-skill)

</details>

#### Calendar / Reminders

**Status:** 🟢 Live

Calendar file (.ics) with alerts, and an iOS Shortcut link to Reminders. The no-server way to be reminded.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/web/src/components/Alerts.tsx · packages/domain/src/alerts.ts`
- **Holds:** Copies you add
- **Setup:** None
- **Used by:** [Reminders without a server](#reminders-without-a-server)

</details>

#### Your files

**Status:** 🟢 Live

CSV, XLSX or the NORTH template: accounts, transactions, rules, trips, stays, costs.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `packages/domain/src/imports.ts · template.ts`
- **Holds:** Stay on your device
- **Setup:** None
- **Used by:** [Import a file](#import-a-file), [Backup, restore and wipe](#backup-restore-and-wipe), [Time Coach skill](#time-coach-skill)

</details>

#### Share sheet

**Status:** 🟢 Live

The phone's share sheet (Mail, Messages, Files) for a Plan page image or a device link.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/web/src/views/Plan.tsx · components/Cloud.tsx`
- **Holds:** What you send
- **Setup:** None
- **Used by:** [Plan Notebook](#plan-notebook), [Add a device with a link](#add-a-device-with-a-link)

</details>

### Build and delivery

How a change becomes the version on your phone.

#### GitHub repository

**Status:** 🟢 Live

miricoder/project-kit. NORTH lives in apps/north. Work happens on claude/great-dijkstra-uk0r1q and is pushed to north, which Vercel deploys. main is untouched by your rule.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/north`
- **Holds:** Code, docs, synthetic fixtures only
- **Setup:** Done
- **Used by:** [Deliver a change to your phone](#deliver-a-change-to-your-phone), [CI on GitHub](#ci-on-github), [Project Kit pipeline](#project-kit-pipeline)

</details>

#### Project Kit

**Status:** 🟢 Live

The Claude Code plugin in this same repository: 14 skills and the pk launcher whose gates (pk gate, pk slice, pk ship) decide when a phase or slice is done.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `skills/* · bin/pk · apps/north/pipeline.json`
- **Holds:** Pipeline state
- **Setup:** Installed
- **Used by:** [Deliver a change to your phone](#deliver-a-change-to-your-phone), [Project Kit pipeline](#project-kit-pipeline)

</details>

#### Test suite

**Status:** 🟢 Live

TypeScript check, web build, Vitest unit and server tests, Playwright end-to-end at phone size (390×844) with touch-target and accessibility checks, npm audit.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/north/tests`
- **Holds:** Synthetic data only
- **Setup:** None
- **Used by:** [Deliver a change to your phone](#deliver-a-change-to-your-phone), [CI on GitHub](#ci-on-github), [Project Kit pipeline](#project-kit-pipeline)

</details>

#### Vercel build

**Status:** 🟢 Live

Builds from the repository root on every push to north. Writes version.json with the commit.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `vercel.json · package.json build:web`
- **Holds:** —
- **Setup:** Done
- **Used by:** [Deliver a change to your phone](#deliver-a-change-to-your-phone), [Project Kit pipeline](#project-kit-pipeline)

</details>

#### GitHub Actions CI

**Status:** 🟠 Written, not installed

The same gates on every push, on GitHub.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/north/ci/north-ci.yml`
- **Holds:** —
- **Setup:** Your approval to copy it into .github/workflows
- **Used by:** [CI on GitHub](#ci-on-github)

</details>

### Built, not set up

Earlier designs kept working in tests, not running.

#### Private server

**Status:** ⚪ Built, not set up

Fastify + MongoDB in Docker on your own computer, reached over Tailscale, with passkey sign-in and an outbox sync. Replaced by the Vercel function (ADR-0020/0021) when you chose no Tailscale.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/api · infra`
- **Holds:** —
- **Setup:** Docker, MongoDB, Tailscale (not wanted)
- **Used by:** [Private server and outbox sync](#private-server-and-outbox-sync)

</details>

#### Local AI

**Status:** ⚪ Built, not set up

AI gateway with a policy layer for a local Ollama / Qwen model. Without it, Ask NORTH answers from your data with no model.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `packages/ai`
- **Holds:** —
- **Setup:** Ollama on your computer plus the private server
- **Used by:** [Ask NORTH](#ask-north)

</details>

#### Native iPhone shell

**Status:** ⚪ Built, not set up

Expo app for a free personal Apple team. The Home Screen app is used instead.

<details><summary>Code, data, setup and the processes that use it</summary>

- **Code:** `apps/mobile · scripts/install-ios.sh`
- **Holds:** —
- **Setup:** A Mac with Xcode
- **Used by:** [Native iPhone app](#native-iphone-app)

</details>

## How Project Kit built NORTH

NORTH was built with Project Kit, the Claude Code plugin that lives in this same repository. Project Kit runs a product through phases, and its `pk` launcher decides when each phase or build slice is finished; the model cannot mark its own work done. **7 of 14 skills were used.** Phases through build are complete, the judge panel was waived by you, and the release gates (test, security, launch) have not run yet.

```mermaid
flowchart LR
  p0["ideate"]:::done
  p1["proposal"]:::done
  p2["design"]:::done
  p3["handover"]:::waived
  p4["verdict"]:::waived
  p5["initiate"]:::done
  p6["build"]:::done
  p7["devops"]:::blocked
  p8["test"]:::notstarted
  p9["security"]:::notstarted
  p10["launch"]:::notstarted
  p0 --> p1
  p1 --> p2
  p2 --> p3
  p3 --> p4
  p4 --> p5
  p5 --> p6
  p6 --> p7
  p7 --> p8
  p8 --> p9
  p9 --> p10
  classDef live fill:#e7f6ec,stroke:#1f8a4c,color:#0b2e19
  classDef done fill:#e7f6ec,stroke:#1f8a4c,color:#0b2e19
  classDef waived fill:#eef0ff,stroke:#5b63c9,color:#1d2160,stroke-dasharray:4 3
  classDef pending fill:#ffe9d6,stroke:#c25e00,color:#3d1d00
  classDef blocked fill:#ffe9d6,stroke:#c25e00,color:#3d1d00
  classDef notstarted fill:#f1f1f1,stroke:#9a9a9a,color:#444
```

| Phase | Status | What happened |
|---|---|---|
| `/ideate` | ✅ Complete | Run on 6 Dec for Planning mode: docs/research.md. |
| `/proposal` | ✅ Complete | Run on 6 Dec: docs/proposal.md and five design options (design-options.html). |
| `/design` | ✅ Complete | Your spec and acceptance criteria imported on 29 Nov (bring-your-own-plan): spec.md, acceptance.feature. |
| `/handover` | ⏭️ Waived | Judge panel skipped by you on 29 Nov; the OpenAI seat had no credit. |
| `/verdict` | ⏭️ Waived | Waived with handover; recorded as a waiver in pipeline.json. |
| `/initiate` | ✅ Complete | docs/backlog.md: every slice names the scenarios that prove it. |
| `/build` | ✅ Complete | 41 slices, each closed by pk slice done on a green full suite. |
| `/devops` | 🟠 Blocked, needs you | Vercel target and one staging deploy recorded; CI workflow and tagged release wait for you. |
| `/test` | ⚫ Not started | Gate not run: no test report yet. |
| `/security` | ⚫ Not started | Gate not run: no threat model or secret scan of history recorded by pk ship. |
| `/launch` | ⚫ Not started | No production release by pk; the live site is the staging target, updated on every push to north. |

| Skill | Used for NORTH | How |
|---|---|---|
| `/pipeline` | Yes | State, next step, mode (yolo) and budget |
| `/ideate` | Yes | Planning mode research |
| `/proposal` | Yes | Planning mode scope and five options |
| `/design` | Yes | Spec and acceptance imported, then extended per slice |
| `/handover` | No | Waived |
| `/verdict` | No | Waived |
| `/remediate` | No | Not needed without a judge round |
| `/initiate` | Yes | Backlog of slices |
| `/build` | Yes | pk slice start / done, 41 times |
| `/devops` | Yes | Vercel target, staging deploy record; CI not installed |
| `/test` | No | Not run yet |
| `/security` | No | Not run yet |
| `/launch` | No | Not run yet |
| `/graph` | No | Not used for NORTH |

**What the gates enforced.** Every one of the 38 slices was opened with `pk slice start N` and closed with `pk slice done N`, which runs the typecheck, the web build, unit and server tests, the phone-size end-to-end suite and `npm audit`, and refuses to close the slice on any failure. Acceptance scenarios in [`acceptance.feature`](../acceptance.feature) are named in tests; [`traceability.md`](../traceability.md) maps them.

**What has not been enforced yet.** The live site is the Vercel staging target and updates on every push to `north`, outside `pk ship`; only one deploy is recorded in `pipeline.json`. `/test`, `/security` and `/launch` have not run, so there is no tagged release, no recorded secret scan of the history and no rollback drill against production. Running them is the next Project Kit step.

## Related documents

- [`architecture.md`](../architecture.md): keys and trust, what is stored where, every server route, failure behaviour
- [`spec.md`](../spec.md) and [`acceptance.feature`](../acceptance.feature): requirements and executable scenarios
- [`backlog.md`](../backlog.md): the 38 slices
- [`adr/`](../adr/): the 21 decisions
- [`runbooks/`](../runbooks/): deploy, Vercel, iPhone
