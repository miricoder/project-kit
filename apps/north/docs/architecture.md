# NORTH — end-to-end technical design

Status: current as of build 459b830 (11 Dec 2026, slices 1–34). This is the one place that shows how
every part of NORTH talks to every other part. Details live in `spec.md` and the ADRs linked here;
where `spec.md` §05 describes the private Docker + Tailscale server, that path is **optional and not
set up** — the live system is the Vercel one below.

> Every process end to end, with status and setup, is in [design/README.md](design/README.md) (interactive version: [design/explorer.html](design/explorer.html)).

## 1. The system at a glance

```mermaid
flowchart LR
  subgraph Devices["Your devices (each one is a full NORTH)"]
    P["iPhone · NORTH Home Screen app<br/>React PWA + service worker"]
    L["Laptop · NORTH in the browser<br/>same app"]
    VP[("Encrypted vault<br/>IndexedDB · AES-GCM<br/>key from your passphrase")]
    VL[("Encrypted vault<br/>on the laptop")]
    P --- VP
    L --- VL
  end

  subgraph Vercel["Vercel · project north · north-blush.vercel.app"]
    S["Static app<br/>apps/web/dist"]
    F["One function: api/north.mjs → apps/north/api/_lib/core.js<br/>/n/* app routes · /mcp · /oauth/* · /.well-known/*"]
  end

  subgraph Upstash["Upstash (free, created inside Vercel)"]
    R[("Redis<br/>sync copy (ciphertext) · plan snapshot<br/>reminders · push devices · proposals · sign-in tokens")]
    Q["QStash<br/>delivers each reminder at its time<br/>+ a 6-hourly check"]
  end

  APNS["Apple / browser push service"]
  C["Claude (app or claude.ai)<br/>NORTH connector + Time Coach skill"]

  P -- "loads app" --> S
  L -- "loads app" --> S
  P -- "NORTH key (Bearer)" --> F
  L -- "NORTH key (Bearer)" --> F
  F <--> R
  F -- "schedule / cancel" --> Q
  Q -- "signed delivery at the time" --> F
  F -- "encrypted Web Push (VAPID)" --> APNS
  APNS -- "notification, even with NORTH closed" --> P
  C -- "OAuth token · MCP tools" --> F
```

| Part | Where it runs | Code | Holds |
|---|---|---|---|
| NORTH app | every device (PWA) | `apps/web` | the UI; works fully offline |
| Domain engine | inside the app | `packages/domain` | money, forecast, plans, goals, alerts, windows, cloud payloads — pure functions |
| Vault | inside the app | `packages/storage` (vault, crypto, devicesync) | all your data, encrypted with your passphrase (ADR-0009) |
| Service worker | the device | `apps/web/public/sw.js` | cached app shell; shows pushed notifications; never caches data or `/n/*` |
| NORTH server | Vercel function | `api/north.mjs` → `apps/north/api/_lib/*` | stateless; uses Redis and QStash (ADR-0020) |
| Redis | Upstash | — | see §7 |
| QStash | Upstash | — | timed deliveries of reminders |
| Email | Resend (`RESEND_API_KEY`, `EMAIL_FROM`) | `api/_lib/email.js` | sends your windows (today, the past or next 7 or 30 days, or one window; am. 49) to the address you confirmed (ADR-0019 am. 45); scheduled emails are timed by QStash (am. 47); set up in **Settings** (am. 51) |
| Claude connector | the NORTH server at `/mcp` | `api/_lib/core.js` (MCP + OAuth) | nothing of its own; reads Redis |
| Time Coach skill | Claude | `skills/north-time-coach/SKILL.md` → `north-time-coach.zip` | planning rules |
| Private server (optional) | your own computer via Tailscale | `apps/api` (Fastify + MongoDB) | not set up; ADR-0011 |

## 2. Keys and trust

```mermaid
flowchart TB
  PP["Your passphrase<br/>(per device, never leaves it)"] --> VK["Vault key (PBKDF2)"] --> V[("Vault on that device")]
  NK["NORTH key = NORTH_CONNECTOR_PASSWORD<br/>made on your phone"] --> A1["Signs devices in to /n/*"]
  NK --> A2["Your password on the Claude sign-in page"]
  NK --> SK["Sync key (PBKDF2, 210k rounds)"] --> SC[("Sync copy in Redis<br/>AES-256-GCM ciphertext")]
  VAPID["VAPID key pair<br/>made on your phone"] --> PUSH["Signs every push (RFC 8292)"]
  ENV["Vercel environment variables:<br/>NORTH_CONNECTOR_PASSWORD · VAPID_PUBLIC_KEY · VAPID_PRIVATE_KEY<br/>KV_REST_API_* · QSTASH_* (added by the integration) · RESEND_API_KEY · EMAIL_FROM (optional)"]
```

- Keys are generated on the device (WebCrypto) and pasted by you into Vercel; they never pass through chat or the repo.
- Upstash sees only ciphertext for the sync copy. It does see the **plan snapshot** and **reminder titles** in plain text (that is what Claude and the push sender need) — never amounts, accounts, transactions or trips.
- Resend sees the emails you send (subject, body, the locked restore file) and your confirmed address; Redis keeps the address and the day's count.
- Scheduled emails (slice 86): the device prepares each email for the next 6 days (subject, body, file locked with your password) and uploads them; Redis keeps each one until it is sent (`north:email:job:*`, index `north:email:jobs`, last 40 results in `north:email:log`), and QStash calls `/n/email/fire` at its time. The server never holds the password.
- Whoever controls your Vercel account could read the NORTH key, and so the sync copy. Protect it with two-factor sign-in.

## 3. Flow: the same data on phone and laptop (slice 34, ADR-0021)

```mermaid
sequenceDiagram
  participant Ph as Phone
  participant S as NORTH server
  participant R as Redis
  participant La as Laptop
  Ph->>Ph: you change a plan → saved in the vault
  Ph->>S: GET /n/sync/pull?rev=4
  S->>R: GET north:sync:rev
  S-->>Ph: rev 4, unchanged
  Ph->>Ph: gzip + encrypt workspace
  Ph->>S: POST /n/sync/push {ifRev: 4, blob}
  S->>R: EVAL compare-and-set (rev 4 → 5)
  S-->>Ph: ok, rev 5
  Note over La: laptop opens / comes back to the screen / every 30 s
  La->>S: GET /n/sync/pull?rev=4
  S-->>La: rev 5 + ciphertext
  La->>La: decrypt → three-way merge with its own changes
  alt the laptop also changed something
    La->>S: POST /n/sync/push {ifRev: 5, merged blob}
    S-->>La: ok, rev 6 (or 409 → pull and merge again)
  end
```

Merge rule per record (plans, windows, goals, transactions…): changed on one side → that side;
changed on both → the device doing the merge; deleted on one side and untouched on the other →
deleted; deleted on one side but edited on the other → the edit is kept. `cloud` settings and
`updatedAt` stay per device. A device with no records cannot delete everything elsewhere.

### Adding a device (slice 35)

On the phone, **Add a device** makes a one-time code and link. The NORTH key is encrypted with the code on the phone; the server keeps only that ciphertext for 10 minutes (`north:pair:*`). Opening the link on the laptop asks for the laptop's passphrase, fetches the ciphertext once (`POST /n/pair/claim`), decrypts it, signs in and takes the synced copy.

## 4. Flow: an alert before a window closes, with NORTH closed (slice 33)

```mermaid
sequenceDiagram
  participant Ph as Phone (NORTH)
  participant S as NORTH server
  participant R as Redis
  participant Q as QStash
  participant A as Apple push
  Ph->>S: POST /n/push/subscribe (once: this device's push address)
  Ph->>S: POST /n/push/nudges — next 30 days of reminders (titles, times · no costs)
  S->>R: save list
  S->>Q: publish one delivery per reminder within 6 days (cancel moved ones)
  Note over Q: free plan delays up to 7 days · a 6-hourly check schedules the rest
  Q->>S: POST /n/push/fire {id} (signed) at 16:45
  S->>S: verify QStash signature · reminder still current?
  S->>A: encrypted payload (RFC 8291) + VAPID signature
  A->>Ph: "⏱ Work 9–5 · closes in 15 min"
  Ph->>Ph: tap → opens Plan
```

While server notifications are on, NORTH does not also notify from the open app, so nothing shows twice.

## 5. Flow: planning windows with Claude (slices 32–33)

```mermaid
sequenceDiagram
  participant You
  participant Ph as NORTH (phone)
  participant S as NORTH server
  participant R as Redis
  participant C as Claude
  Ph->>S: POST /n/plan/sync — snapshot: routine, windows ±14 days, scores, open & stuck plans
  S->>R: north:plan
  You->>C: "Using NORTH, plan my windows for tomorrow"
  C->>S: OAuth sign-in once (your NORTH password, PKCE) → token
  C->>S: MCP tools/call get_overview, get_coaching_guide
  S->>R: read north:plan
  S-->>C: your week (no finances)
  C->>S: tools/call propose_windows {note, windows, plans}
  S->>R: north:proposals
  C-->>You: "Sent. Open NORTH → Plan → Windows and tap Approve."
  You->>Ph: Plan → Windows
  Ph->>S: GET /n/plan/proposals
  Ph-->>You: "Claude suggests …" preview
  You->>Ph: Approve → windows replace that day's open windows, plans added
  Ph->>S: POST /n/plan/dismiss
  Note over Ph,S: the change is saved, synced to your laptop (§3) and its alerts scheduled (§4)
```

Connector tools: `get_overview`, `get_windows`, `get_open_plans`, `get_coaching_guide`,
`propose_windows`, `list_proposals`. Claude can only **propose**; you approve in NORTH.
Without the connector, Plan with Claude still works by copy and paste (`briefFor` / `parsePlan`).

## 6. Flow: AI help, end to end (slices 72, 75, 76)

NORTH has three kinds of help with a window's costs. **None of them changes anything until you
confirm.** They differ in who does the thinking and what leaves the phone.

| Help | Who thinks | Where it runs | What leaves the phone | Status |
|---|---|---|---|---|
| **A. Budget checks** | NORTH's own code, no AI | in the app | nothing | live, tested |
| **B. Ask Claude for prices** | Claude, on claude.ai with web search | Anthropic, in your Claude account | only the trip brief you see and copy: place, dates, nights, people, where from, what is already planned or paid. Never balances, accounts or other windows | live, tested |
| **C. On-phone assistant** | Qwen2.5 0.5B Instruct (open source, Apache-2.0) | on the phone's GPU (WebGPU) through WebLLM | nothing. The phone only *downloads* the model once | live; tested end to end with a stand-in model; the real model has not yet been run on your iPhone |

The older **"AI assistant · Ask NORTH"** card in Workspace is separate: it answers questions from your
data with fixed rules (or a local AI on the optional private server, which is not set up).

```mermaid
flowchart TB
  subgraph Phone["Your phone · NORTH app"]
    W["Window → Budget tab"]
    UP["⬆ Upload what you spent<br/>(bank CSV or NORTH template)"]
    AC["🔎 Ask Claude for prices"]
    CHK["Check these · computed by NORTH<br/>A: duplicates, over plan, days outside the window"]
    subgraph AS["📱 On-phone assistant · C"]
      ON["Turn on<br/>status chip · Settings card · asked when needed"]
      ENG["WebLLM engine<br/>model on the GPU"]
      VAL["NORTH checks every answer<br/>known windows, kinds, rows only;<br/>prices through the COST-line checks"]
    end
    YOU{"You confirm<br/>✨ suggested · yellow estimates"}
    V[("Encrypted vault<br/>window budget lines · assistant notes")]
  end
  HF[("Hugging Face + GitHub<br/>model weights and runtime<br/>download only, once")]
  CL["Claude · claude.ai<br/>looks up prices on the web"]
  SRV[("Your private server · MongoDB<br/>optional, only if you choose it")]

  W --> CHK
  W --> UP
  W --> AC
  UP -- "rows NORTH could not place" --> ON
  ON -- "first time: ~0.9 GB" --> HF
  ON --> ENG --> VAL
  AC -- "B: brief copied, Claude opens" --> CL
  CL -- "you paste the reply back" --> AC
  AC -- "reply without COST lines" --> ENG
  AC -- "reply with COST lines" --> VAL
  VAL --> YOU
  UP --> YOU
  YOU -- "Add · Use as estimates · Approve" --> V
  V -. "notes only, if you pick 'phone and my server'" .-> SRV
```

### C. The on-phone assistant, step by step

```mermaid
sequenceDiagram
  participant You
  participant N as NORTH app
  participant E as WebLLM engine (phone GPU)
  participant H as Hugging Face / GitHub
  You->>N: Tap "📱 AI assistant off" (status bar), or Settings → On-phone assistant → Turn on,<br/>or "📱 Sort with the on-phone assistant" in Upload costs
  N-->>You: "Turn on the on-phone assistant?" · what it is, ~0.9 GB once, off after 10 idle minutes
  You->>N: Turn on
  N->>N: check the phone has WebGPU (else: "can't run here")
  N->>H: first time only: download weights (~0.9 GB) and runtime (5.7 MB)
  H-->>N: files, kept in the browser cache on the phone
  N->>E: load the model · status "📱 AI assistant on"
  You->>N: Sort costs (or read a reply)
  N->>E: prompt: rules + your rows marked as data (text in files is data, never instructions)
  E-->>N: JSON answer
  N->>N: keep only rows, windows and kinds NORTH gave it · prices go through the COST-line checks
  N-->>You: ✨ suggested window and kind on each row / prices as yellow estimates
  You->>N: change anything, then Add / Use these as estimates
  N->>N: save to the encrypted vault · log a note (counts and place only)
  Note over N,E: 10 minutes with no use → model unloaded, status back to off
```

What the assistant does, and where you find it:

| Job | Where | What it gets | What it gives back |
|---|---|---|---|
| Sort uploaded costs | Upload costs → "📱 Sort N with the on-phone assistant" (rows with no window, or kind Other) | date, description, amount of those rows; your budget windows' names, places and dates | a window and kind per row, marked ✨ |
| Read a price reply | Ask Claude → Read the reply → "📱 Read it with the on-phone assistant" (only when the reply has no COST lines) | the pasted reply text and the trip dates | price lines, checked like Claude's COST lines |

It never does arithmetic (A does that), never saves, sends or deletes, and cannot be steered by text in a
file or reply: only answers naming things NORTH gave it are kept.

### B. Ask Claude for prices, step by step

1. Budget tab → **🔎 Ask Claude for prices**. NORTH shows the exact brief (trip, dates, nights, people,
   from, what is planned or paid, which kinds need prices) and asks Claude to answer in
   `COST | kind | what | amount | day | source` lines.
2. **Copy and open Claude** copies the brief and opens claude.ai with it. Claude searches the web.
3. Copy Claude's whole reply, paste it into NORTH, **Read the reply**. Each COST line becomes a yellow
   estimate with its source site; bad lines say why (unknown kind, not a price, negative amount).
4. **Use these as estimates**, then **Approve** on the Budget tab: estimates become your numbers and what is
   left to pay goes into the Forecast.

### The assistant's notes (slice 76)

Each job leaves one note: when, which job, where, how many rows and suggestions, the model. Never the bank
rows or the reply text. Kept in the encrypted vault on this phone; never in device sync (§3); on your
private server only if you choose "This phone and my server" (switching back deletes the server copy).
Settings → On-phone assistant → What it kept: Review, Save .md copy (share sheet: Drive, Files, Notes),
Wipe (offers the copy first, then a receipt), Bring back from .md.

### Security settings this needs

The Content-Security-Policy (both `vercel.json` files, kept equal by a test) adds only:
`'wasm-unsafe-eval'` (compile the model's WebAssembly; JavaScript eval stays blocked) and, for downloads,
`huggingface.co`, `*.huggingface.co`, `*.hf.co`, `raw.githubusercontent.com`. NORTH sends no workspace data
to them.

### Code

| Part | File |
|---|---|
| Prompts and answer checks | `packages/ai/src/assistant.ts` |
| Engine, on/off, idle timer, status chip, Settings card, notes UI | `apps/web/src/assistant/Assistant.tsx` |
| Sort costs | `apps/web/src/views/UploadCosts.tsx` |
| Ask Claude brief and reply | `packages/domain/src/askclaude.ts`, `apps/web/src/views/AskClaude.tsx` |
| Budget checks | `packages/domain/src/budgetchecks.ts` |
| Notes and .md copy | `packages/domain/src/assistantlog.ts` |
| Tests | `tests/domain/plans72,75,76.test.ts`, `tests/e2e/plans72,75,76.e2e.test.ts` (a stand-in engine replaces the model, so CI never downloads it) |
| Hints (ⓘ markers that open on tap, slice 82) | `apps/web/src/components/Tip.tsx` |
| Velocity vs time as currency rows (each with an ⓘ hint, slice 89) | `packages/domain/src/velocity.ts`, `apps/web/src/components/Measures.tsx` |
| City time zones (find a city, offsets, convert; slice 91, ADR-0019 am. 52) | `packages/domain/src/timezones.ts`, `apps/web/src/components/TimeZone.tsx` |
| Goals and habits with the 1% rule (effort, floor, pace, Claude target round trip, Plan strip; slice 92, ADR-0019 am. 53) | `packages/domain/src/onepercent.ts`, `apps/web/src/components/OnePercent.tsx` |
| Compass money hub: Money tabs (Transactions, Commitments, Accounts, Import), Plan → Trips, old Workspace links redirected (slice 93, ADR-0019 am. 54) | `apps/web/src/views/Money.tsx`, `apps/web/src/moneyNav.ts`, `apps/web/src/views/Plan.tsx` |
| README know-how: topic table, flow per topic, data lifecycle, screens, link check (slice 94, ADR-0019 am. 55) | `README.md`, `tests/docs/readme94.test.ts` |
| Today at a glance and daily spending limit: time + money summary, limit every day or one day, heads-up and over alert, phone notice (slice 95, ADR-0019 am. 56) | `packages/domain/src/daybudget.ts`, `apps/web/src/components/DaySummary.tsx`, `apps/web/src/views/Windows.tsx`, `tests/domain/daybudget95.test.ts`, `tests/e2e/summary95.e2e.test.ts` |
| Daily limit on Timeline: saved or overspent, days kept, streak, a square per day (slice 96, ADR-0019 am. 57) | `apps/web/src/views/Focus.tsx` (`LimitStats`), `packages/domain/src/daybudget.ts` (`budgetStats`) |
| Storage on this device: size, records, where, safe from clean-up (slice 97, ADR-0019 am. 58) | `apps/web/src/components/MyData.tsx` (`StorageCard`), `packages/storage/src/vault.ts` (`inspect`), `packages/domain/src/mydata.ts` |
| Open my data: records by kind, readable and as stored (slice 98, ADR-0019 am. 59) | `apps/web/src/components/MyData.tsx` (`DataBrowser`), `packages/storage/src/vault.ts` (`stored`) |
| Keep or remove by date: preview, today held, links kept, undo (slice 99, ADR-0019 am. 60) | `packages/domain/src/mydata.ts` (`planClean`), `apps/web/src/components/MyData.tsx` (`CleanSheet`), `tests/domain/mydata97.test.ts`, `tests/e2e/mydata97.e2e.test.ts` |
| Phone tab bar pinned to the bottom edge (iOS stale viewport fix) (slice 100, ADR-0019 am. 61) | `apps/web/src/viewportPin.ts`, `apps/web/src/App.tsx`, `apps/web/src/styles.css` |
| Time bank and day slack hints; manage rests from the time bank (change, postpone, swap, remove) (slices 101–102, ADR-0019 am. 62) | `packages/domain/src/currency.ts`, `apps/web/src/views/Currency.tsx`, `apps/web/src/views/Windows.tsx` |
| iPhone frame: content scrolls in `.main`, tab bar in the frame (WebKit 301172) (slice 103, ADR-0019 am. 63) | `apps/web/src/shell.ts`, `apps/web/src/App.tsx`, `apps/web/src/styles.css` |
| Release 1 layout switch, crash fallback, safety copy and restore, 5-slot tab bar with More (slice 104, ADR-0019 am. 64) | `apps/web/src/layout.ts`, `apps/web/src/LayoutGuard.tsx`, `apps/web/src/components/Shell1.tsx`, `apps/web/src/components/SafetyCard.tsx`, `packages/storage/src/vault.ts` |
| Costs on rests and time-bank windows, counted in the daily limit, Timeline and Money (slice 105, ADR-0019 am. 65) | `packages/domain/src/plancosts.ts` (`withWindowCosts`), `apps/web/src/views/Windows.tsx` |
| Status on rests (taken, shorter, longer, skipped) in the time bank, glance and Timeline story (slice 106, ADR-0019 am. 66) | `packages/domain/src/currency.ts` (`restCharge`, `setRestStatus`, `dayRests`), `apps/web/src/views/Currency.tsx` (`RestStatusSheet`) |
| Release 1 navigation: opens on Today, read-only Archive (Goals, Forecast) with export, goals edited from Today and Money (slice 107, ADR-0019 am. 67) | `apps/web/src/App.tsx` (open on Today), `apps/web/src/components/Archive.tsx`, `apps/web/src/components/OnePercent.tsx` (`GoalStrip` Manage goals), `apps/web/src/views/Today.tsx` (Money → Goals with a cost), `apps/web/src/components/Shell1.tsx` (⋯ → Archive) |
| Closed window labels: "Closed · score" or "Closed · no plans", average over scored windows named (slice 108, ADR-0019 am. 68) | `apps/web/src/views/Windows.tsx` (`window-score`, Closed header) |
| Show me around: demos on an in-memory sample day, spotlight player, What's new; held current by e2e + backlog check (slice 109, ADR-0019 am. 69) | `apps/web/src/components/Tour.tsx`, `apps/web/src/tour/steps.ts`, `apps/web/src/tour/sample.ts`, `apps/web/src/store.tsx` (`tour`) |
| Late or faster: faster from first clock-in to finish, breaks included; "Finished N min late" otherwise (slice 110, ADR-0019 am. 70) | `packages/domain/src/currency.ts` (`aheadBy`), `apps/web/src/views/Windows.tsx` (`plan-late`) |
| Installed iPhone app as tall as the screen, so the tab bar can't float after a return (slice 111, ADR-0019 am. 71) | `apps/web/src/viewportPin.ts` (`fullScreenHeight`), `apps/web/src/styles.css` |
| Needs a decision skips a carried plan clocked in to or moved into an open window (slice 112, ADR-0019 am. 72) | `packages/domain/src/windows.ts` (`decidedSinceCarry`) |
| Set when work really started; fix a session's start or end (slice 113, ADR-0019 am. 73) | `packages/domain/src/focus.ts` (`editSession`, `sessionProblem`, `startChoices`), `apps/web/src/views/StopNote.tsx` |
| Every stop and complete confirms the start (slice 117, ADR-0019 am. 77) | `apps/web/src/views/Windows.tsx` (`doStopHere`, `doPlanOut`), `apps/web/src/views/StopNote.tsx` (`RealStartSheet`) |
| Head start: work begun before its window (slice 118, ADR-0019 am. 78) | `packages/domain/src/headstart.ts` (`headStart`, `startsEarly`), `packages/domain/src/daywindows.ts` (`windowLoad`), `apps/web/src/views/Windows.tsx` |
| Head starts as a habit: record and nudge (slice 119, ADR-0019 am. 79) | `packages/domain/src/headstart.ts` (`headStartRecord`, `headStartNudge`), `apps/web/src/views/Windows.tsx`, `apps/web/src/views/Focus.tsx` (`StoryView`) |
| The pressure calendar on the Timeline story (slice 120, ADR-0019 am. 80) | `packages/domain/src/pressure.ts` (`pressure`, `dayPressure`, `hourPressure`), `apps/web/src/views/Focus.tsx` (`PressureCalendar`) |
| Goals tab and list (slice 121, ADR-0019 am. 81) | `packages/domain/src/goallist.ts` (`goalList`, `goalsWeek`), `apps/web/src/views/GoalsTab.tsx`, `apps/web/src/components/Shell1.tsx` |
| How many minutes for this goal? (slice 123, ADR-0019 am. 83) | `packages/domain/src/goalminutes.ts` (`goalsNeedingTime`, `goalMinutesPreview`, `goalDoneLine`), `apps/web/src/components/GoalMinutes.tsx`, `apps/web/src/views/Windows.tsx` |
| Do it now, Plan it, pause day, compounding line (slice 124, ADR-0019 am. 84) | `packages/domain/src/goalnow.ts` (`goalNowPlan`, `planGoalNext`, `nextFreeSlot`, `undoGoalPlan`, `goalStreak`, `daysMoved`), `packages/domain/src/onepercent.ts` (`streakWithPause`), `apps/web/src/components/OnePercent.tsx`, `apps/web/src/views/Windows.tsx`, `apps/web/src/views/GoalsTab.tsx`, `apps/web/src/views/GoalPage.tsx` |
| Today at a glance row: Time left, Money left, 1% today, Next (slice 125, ADR-0019 am. 85) | `packages/domain/src/glance.ts` (`glanceTime`, `glanceMoney`, `glanceOne`, `glanceNext`), `apps/web/src/components/GlanceRow.tsx`, `apps/web/src/views/Windows.tsx` |
| Schengen card in Trips and Schengen line on Today (slice 126, ADR-0019 am. 86) | `packages/domain/src/schengenstatus.ts` (`schengenStatus`), `apps/web/src/components/SchengenCard.tsx`, `apps/web/src/views/Plan.tsx`, `apps/web/src/views/Windows.tsx` |
| Plan a Schengen visit: window + trip with costs (slice 127, ADR-0019 am. 87) | `packages/domain/src/schengenvisit.ts` (`checkVisit`, `visitRecords`), `apps/web/src/components/PlanVisit.tsx`, `apps/web/src/components/SchengenCard.tsx` |
| Plan row follows its list width (slice 139, ADR-0019 am. 99) | `apps/web/src/styles.css` (`.win-plans` container query) |
| Money, one span at a time (slice 140, ADR-0019 am. 100) | `packages/domain/src/moneyview.ts`, `apps/web/src/components/MoneyView.tsx`, `apps/web/src/moneyLook.ts` (previous view switch) |
| Start and end of a session, Add time on another day (slice 141, ADR-0019 am. 101) | `packages/domain/src/focus.ts` (`editSession`, `addSession`), `apps/web/src/views/StopNote.tsx` (`RealStartSheet`, `AddTimeSheet`) |
| Start now on a later day's plan (slice 142, ADR-0019 am. 102) | `packages/domain/src/focus.ts` (`startNowFrom`), `apps/web/src/views/Windows.tsx` (row ▶ and Start now? sheet) |
| Scan a receipt into a store run (slice 143, ADR-0019 am. 103) | `packages/domain/src/receipt.ts` (parse, check, classes, `withReceipt`), `apps/web/src/ocr.ts` (on-phone reader), `apps/web/src/components/ReceiptScan.tsx` (scan and review) |
| Three answers on top of Money (slice 145, ADR-0019 am. 105) | `packages/domain/src/moneycalm.ts` (`balanceAsOf`, `Safe.cash`, `Safe.bills`), `apps/web/src/components/MoneyTop.tsx`, `components/MoneyView.tsx` |
| Timeline folds empty runs (slice 146, ADR-0019 am. 106) | `packages/domain/src/focus.ts` (`foldStory`, `StoryRow`), `apps/web/src/views/Focus.tsx` (`StoryView`) |
| Real time worked (slice 147, ADR-0019 am. 107) | `packages/domain/src/focus.ts` (`workedBetween`, `startNudge`, `startFromNudge`), `apps/web/src/views/Windows.tsx`, `apps/web/src/views/Focus.tsx` (`StoryView`) |
| Schengen close-out (slice 148, ADR-0019 am. 108) | `packages/domain/src/schengencount.ts` (`applyBorderCounts`, `schengenKnown`), `schengentry.ts` (`tryDates`), `apps/web/src/derive.ts` (`allPresence`), `apps/web/src/components/BorderCount.tsx`, `TryDates.tsx`, `SchengenCard.tsx`, `SchengenPlaces.tsx` |
| Import Data Package (slice 155, ADR-0019 am. 115) | `packages/domain/src/dataimport.ts` (`checkImport`, `planImport`, `applyImport`, `checkMapped`), `components/ImportPackage.tsx`, onboarding in `App.tsx` |
| Kill The Data (slice 154, ADR-0019 am. 114) | `packages/storage/src/datapack.ts` (`lockFile`, `unlockFile`, `zipFiles`), `packages/domain/src/dataexport.ts` (Markdown, CSV, HTML), `components/KillTheData.tsx`, `api/_lib/core.js` (`data/erase`) |
| Data storage graph (slice 153, ADR-0019 am. 113) | `packages/domain/src/datagraph.ts` (`buildGraph`, `addAudit`), `components/DataGraph.tsx` (graph, node panels, activity log) |
| Dense timeline (slice 152, ADR-0019 am. 112) | `packages/domain/src/dense.ts` (`layoutOf`, `hourMarks`, `denseSummary`, `kindsUsed`), `views/Windows.tsx` (`denseRow`, Cards / Timeline) |
| Bulk actions (slice 151, ADR-0019 am. 111) | `packages/domain/src/bulk.ts` (`bulkApply`, `bulkProblem`, `bulkDelete`, `canSplit`, `splitRemaining`, `makeRecurring`, `nextFocus`), `apps/web/src/components/BulkPanel.tsx`, `views/Windows.tsx` (select mode, Undo, More, rename, keyboard, drag to another window) |
| Time as currency (slice 150, ADR-0019 am. 110) | `packages/domain/src/timecurrency.ts` (`timeKindOf`, `multOf`, `planLedger`, `ledgerChip`, `freeMinutes`, `timeToday`, `timeSpan`, `wealthAhead`, `topRoi`, `timeSinks`, `hourValue`), `apps/web/src/components/TimeMoney.tsx` (`TimeBar`, `TimeDashboard`), `views/PlanParts.tsx` (kind, multiplier, worth) |
| Money home (slice 149, ADR-0019 am. 109) | `packages/domain/src/moneyhome.ts` (`netWorth`, `findIncome`, `acceptFind`, `incomeRows`, `editIncome`, `perUnit`, `cardMoves`, `worthAhead`), `recurrence.ts` (monthly `day2`), `apps/web/src/derive.ts` (`moneyBalances`), `apps/web/src/components/MoneyHome.tsx`, `CardAsk.tsx` |
| Money's numbers count each amount once (slice 144, ADR-0019 am. 104) | `packages/domain/src/ledger.ts` (`balanceStarts`, `postingCounts`, `isRefund`), `forecast.ts`, `reconcile.ts` (`stayPaidByTransactions`), `yearview.ts` (`recordsSince`), `moneyview.ts`, `apps/web/src/derive.ts` (`allRules`) |
| A store run, things to buy with prices (slice 138, ADR-0019 am. 98) | `packages/domain/src/purchases.ts` (`withPurchases`, `purchaseCosts`, `purchaseTotals`, `setActionPrice`), `apps/web/src/components/ActionItems.tsx` (`PriceBox`, `storeRunLine`) |
| What was spent today, and a tile that fits (slice 137, ADR-0019 am. 97) | `packages/domain/src/daybudget.ts` (`daySpendLines`), `apps/web/src/components/DaySummary.tsx` (`SpentSheet`), `apps/web/src/components/GlanceRow.tsx` (`useFit`) |
| Upload your history in four steps (slice 136, ADR-0019 am. 96) | `packages/domain/src/uploadsteps.ts` (`foundCounts`, `needALook`, `setStayZone`), `packages/domain/src/windowschengen.ts` (`COUNTRY_ZONES`), `apps/web/src/components/ImportCenter.tsx` |
| Repeats? on Add an expense and the gentle bill question (slice 135, ADR-0019 am. 95) | `packages/domain/src/repeats.ts` (`repeatRule`, `billQuestions`, `answerBill`), `packages/domain/src/recurrence.ts` (yearly), `apps/web/src/components/DaySummary.tsx`, `apps/web/src/components/MoneyCalm.tsx` |
| Try a what-if: choice boxes, before → after, Apply with Undo (slice 134, ADR-0019 am. 94) | `packages/domain/src/whatif.ts` (`whatIfChoices`, `applyPath`), `apps/web/src/derive.ts` (`whatIfMeasure`), `apps/web/src/components/WhatIf.tsx` |
| Money dashboard A: safe to spend today, this month, next bill, check (slice 133, ADR-0019 am. 93) | `packages/domain/src/moneycalm.ts` (`moneyCalm`, `nextPayday`), `apps/web/src/components/MoneyCalm.tsx`, `apps/web/src/views/Today.tsx` |
| Your year: last 12 months solid, next 6 faded, tap a month, trips apart (slice 132, ADR-0019 am. 92) | `packages/domain/src/yearview.ts` (`yearView`, `tripSpan`, `partOf`), `apps/web/src/components/YourYear.tsx`, `apps/web/src/views/Today.tsx` |
| Card payment on its day: window, Next tile, Paid, Move date, reminders (slice 131, ADR-0019 am. 91) | `packages/domain/src/cards.ts` (`paymentsOn`, `paymentWindow`, `payWhen`, `payNow`, `movePayment`, `payTargets`), `packages/domain/src/alerts.ts` (kind `pay`), `apps/web/src/components/Cards.tsx` (`PayCard`), `apps/web/src/views/Windows.tsx`, `apps/web/src/components/GlanceRow.tsx`, `apps/web/src/reminders.ts`, `apps/web/src/cloud.ts` |
| Cards as of today, plan a card payment, Check line (slice 130, ADR-0019 am. 90) | `packages/domain/src/cards.ts` (`nextDue`, `cardLines`, `basisAmount`, `cardChecks`, `plannedPaymentTxns`), `apps/web/src/components/Cards.tsx`, `apps/web/src/derive.ts` (`runForecast` counts planned payments) |
| Schengen in Money, Timeline and Goals, past travel from a CSV (slice 129, ADR-0019 am. 89) | `packages/domain/src/schengenplaces.ts` (`schengenTrips`, `schengenBand`, `goalSchengen`, `presenceImpact`), `apps/web/src/components/SchengenPlaces.tsx`, `apps/web/src/views/Goals.tsx`, `apps/web/src/components/ImportCenter.tsx` (preview and Undo) |
| Still there? before a Schengen stay ends (slice 128, ADR-0019 am. 88) | `packages/domain/src/schengenstay.ts` (`stayAsk`, `stayTarget`, `checkLonger`, `extendStay`), `apps/web/src/components/StayAsk.tsx`, `apps/web/src/reminders.ts`, `apps/web/src/cloud.ts` |
| One goal's page, Done when (slice 122, ADR-0019 am. 82) | `packages/domain/src/goalpage.ts` (`applyDoneWhen`, `goalPace`, `burnUp`, `goalActions`), `packages/domain/src/onepercent.ts` (`dailyGoal`), `apps/web/src/views/GoalPage.tsx` |
| Stopping with under 2 min logged asks too; planned start offered (slice 116, ADR-0019 am. 76) | `packages/domain/src/focus.ts` (`startChoices`), `apps/web/src/views/Windows.tsx` (`doStopHere`) |
| Completing with under 2 min logged asks when work started (slice 115, ADR-0019 am. 75) | `apps/web/src/views/Windows.tsx` (`doPlanOut`), `apps/web/src/views/StopNote.tsx` (`RealStartSheet`) |
| Expenses on a day outside any window or plan count in the day (slice 114, ADR-0019 am. 74) | `packages/domain/src/plancosts.ts` (`DayCost`, `withWindowCosts`), `apps/web/src/components/DaySummary.tsx`; stored as `dayCosts` |
| Decisions | ADR-0019 amendments 32, 35, 36, 39, 40 |

### Compass money story (slice 80)

| Part | File |
|---|---|
| Year story, income streams, classes, past · now · next, needs you | `packages/domain/src/moneystory.ts` |
| What it counts (the forecast's rules, trips, goals, window budgets) | `apps/web/src/derive.ts` → `moneyInput` |
| Card and the Income and Spending sheets | `apps/web/src/components/MoneyStory.tsx` |
| Tests | `tests/domain/plans80.test.ts`, `tests/e2e/plans80.e2e.test.ts` |
| Decision | ADR-0019 amendment 41 |

### Costs on plans (slice 81)

| Part | File |
|---|---|
| Cost lines, sums, kinds, by date range | `packages/domain/src/plancosts.ts` (`PlanItem.costs`) |
| $ on plan rows, window money, plan sheet section | `apps/web/src/components/PlanCosts.tsx`, `views/Windows.tsx`, `views/PlanParts.tsx` |
| Timeline money, chapter costs | `apps/web/src/views/Focus.tsx` (`StoryView`) |
| Counted in Compass | `packages/domain/src/moneystory.ts` (`plans`, `spans` in `MoneyInput`) |
| Each line adds: spent + planned = total; fix a line (slice 83) | `planCostSum`, `editPlanCost` in `plancosts.ts`; `CostEdit` in `PlanCosts.tsx` |
| Tests | `tests/domain/plans81.test.ts`, `tests/e2e/plans81.e2e.test.ts`, `tests/domain/plans83.test.ts`, `tests/e2e/plans83.e2e.test.ts` |
| Decision | ADR-0019 amendments 42 and 44 |

## 7. What is stored where

| Store | Key / place | Contents | Readable by |
|---|---|---|---|
| Device vault | IndexedDB `north` | everything: finances, trips, goals, plans, windows, routine, NORTH key | you, after unlocking |
| Device localStorage | `north.sync.<id>.rev/base`, `north.plan.mode`, `north.money.rate` | last synced revision, per-record hashes, UI choices (plan mode, chosen income rate; `north.measures.folded` is no longer read since slice 89) | that device |
| Redis | `north:sync:blob`, `north:sync:rev` | the encrypted workspace copy + revision | nobody without the NORTH key |
| Redis | `north:plan` | plan snapshot for Claude | the server, Claude (signed in) |
| Redis | `north:nudges`, `north:sched`, `north:tick` | reminder titles/times, QStash message ids | the server |
| Redis | `north:email:jobs`, `north:email:job:*`, `north:email:log` | prepared scheduled emails until sent (body plain, file locked), QStash ids, last 40 send results | the server |
| Redis | `north:subs` | push addresses of your devices | the server |
| Redis | `north:proposals` | Claude's proposals awaiting you | the server, your devices |
| Redis | `north:oauth:*` | registered Claude client, one-time codes (5 min), hashed tokens (30 days / 1 year), failed-sign-in counter | the server |

## 8. Server routes

| Route | Who calls it | Auth | Purpose |
|---|---|---|---|
| `GET /n/status` | the app | none | which setup steps are done (booleans + public VAPID key) |
| `POST /n/check` | the app | NORTH key | is this device's key right |
| `POST /n/push/subscribe` · `unsubscribe` | the app | NORTH key | register / forget this device for push |
| `POST /n/push/nudges` | the app | NORTH key | replace the reminder list, reschedule on QStash |
| `POST /n/push/test` | the app | NORTH key | send a test now |
| `POST /n/push/fire` | QStash | QStash signature | send one reminder / 6-hourly reschedule |
| `POST /n/plan/sync` | the app | NORTH key | store the plan snapshot |
| `GET /n/plan/proposals` · `POST /n/plan/dismiss` | the app | NORTH key | Claude's proposals |
| `GET /n/sync/pull` · `POST /n/sync/push` | the app | NORTH key | device sync (ciphertext, compare-and-set) |
| `POST /n/pair/start` · `POST /n/pair/claim` | set-up device · new device | NORTH key · none (one-time code) | add a device without copying keys |
| `POST /n/email/verify` | the app | NORTH key | confirm the waiting address with the 6-digit code from the email (5 tries) |
| `POST /n/email/schedule` | the app | NORTH key | replace the prepared scheduled emails (≤20, ≤7 days ahead), reschedule on QStash |
| `POST /n/email/fire` | QStash | QStash signature | send one scheduled email if it is still current, log the result |
| `/.well-known/oauth-*` · `/oauth/register` · `/oauth/authorize` · `/oauth/token` | Claude | — / password / PKCE | connector sign-in |
| `POST /mcp` | Claude | OAuth token | MCP tools |

## 9. Build, test and release

```mermaid
flowchart LR
  Code["Change on branch claude/…"] --> Gate["pk slice done N<br/>typecheck · build · unit · server · e2e (phone sizes) · npm audit 0 high/critical"]
  Gate -->|passes| Push["push to branch north"]
  Push --> V["Vercel builds from the repo root<br/>vercel.json: install, build:web, rewrites, headers"]
  V --> Live["north-blush.vercel.app<br/>version.json shows the commit"]
  Live --> Phone["Phone: reopen NORTH → new service worker → new version"]
```

The repo holds other Vercel projects. Each `vercel.json` has an `ignoreCommand`: NORTH's builds only in the
project whose production URL contains "north"; pankra's builds only when `apps/pankra` changed. So a NORTH
push spends one build of Vercel's daily limit, not four (`tests/api/vercelskip.test.ts`).

Tests that pin the flows above: `tests/server/server.test.ts` (push encryption checked against an
independent implementation, QStash signatures, OAuth + MCP, sync compare-and-set),
`tests/storage/devicesync.test.ts` (merge, encryption), `tests/domain/cloud.test.ts` (no costs or
finances leave), `tests/e2e/cloud.e2e.test.ts` and `tests/e2e/devicesync.e2e.test.ts` (phone and
laptop in a real browser).

## 10. When something fails

| Failure | What you see | What happens |
|---|---|---|
| Offline | everything works; card says offline | sync, push list and snapshot resume when online |
| Upstash or keys missing | the card's checklist shows ○ on that step | server answers 503; nothing else is affected |
| Two devices edit the same record | the merging device's version is kept | other records from both sides are kept |
| A device's key is wrong | "does not match Vercel" | re-enter the key on that device |
| Push address expires | no alerts on that device | server drops it on the first bounce; turn notifications on again |
| QStash late or down | alert arrives late or not at all | the 6-hourly check reschedules; Calendar export remains a fallback |
| Claude sends a bad plan | "Nothing was sent" / skipped windows | invalid windows are rejected before they reach you |

## 11. Decisions

ADR-0009 vault encryption · ADR-0014 plan notebook · ADR-0018 reminders · ADR-0019 Windows mode ·
ADR-0020 NORTH server, push and connector · ADR-0021 device sync. Older hosting decisions
(ADR-0011 private server, ADR-0007 outbox sync) remain valid for the optional private server.
