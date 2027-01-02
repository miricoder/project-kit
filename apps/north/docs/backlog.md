# Backlog: north

> From docs/spec.md and docs/acceptance.feature. Judge gate WAIVED by the owner on 2026-11-29
> ("skip the judge panel and proceed directly to build"). Order is build order. A slice is
> done when its scenarios pass. Security regression suites start in slice 1 and stay in the
> test command for every later slice.

## Slice 1: Ledger core and release gate
- **Delivers:** exact money and double-entry ledger (checking, cash, card debt, net liquidity), plus the deterministic release-evidence checker that every later slice runs
- **Proposal phase:** 1 Local core
- **Scenarios:** Reconcile a card repayment; Charge a purchase to a card; Store money as integer minor units; Block deployment on missing security evidence; Deploy only the artifact tested in staging
- **Touches:** packages/domain (money, ledger), tests/release-gate, root test command
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 2: Forecast engine
- **Delivers:** month/quarter/arbitrary-period forecast from recurring rules, income schedules, FX and reserves
- **Proposal phase:** 1 Local core
- **Scenarios:** Forecast arbitrary periods; Forecast only the unfulfilled remainder of a commitment; Schedule a three-paycheck month; Report a funding gap instead of a negative balance; Convert currency with a dated rate
- **Touches:** packages/domain (plaindate, recurrence, forecast, fx)
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 3: Travel and Schengen
- **Delivers:** trips/stays linked to costs, optional trips, rolling 90/180 calculator
- **Proposal phase:** 2 Travel & migration
- **Scenarios:** Link accommodation cost to dates; Compute rolling Schengen presence; Evaluate Schengen boundary dates; Toggle an optional trip
- **Touches:** packages/domain (travel, schengen)
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 4: Web shell — Today, Forecast, Workspace
- **Delivers:** the NORTH desktop and mobile PWA with the 30-second story, forecast table, workspace modules
- **Proposal phase:** 1 Local core
- **Scenarios:** Show the 30 second story; Fit every primary view at phone width; Reach every primary action by keyboard; Add a bounded custom module
- **Touches:** apps/web, packages/design, packages/test-fixtures
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 5: Encrypted offline store
- **Delivers:** local-first encrypted IndexedDB with durable outbox; works offline after install
- **Proposal phase:** 1 Local core
- **Scenarios:** Edit offline and restart; Encrypt the web offline store; Keep sync off until the owner enrolls a device
- **Touches:** packages/storage, apps/web service worker
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 6: Imports and living rates
- **Delivers:** bank CSV and journey-v8 import with preview, dedupe, transfer pairing, hostile-file rejection, safe CSV export, daily rate derivation
- **Proposal phase:** 2 Travel & migration
- **Scenarios:** Import legacy data without duplication; Reject hostile import content; Import a bank CSV with a saved column mapping; Pair a transfer between own accounts; Reject an oversized or disguised import file; Neutralize spreadsheet formulas on export; Derive a daily living rate from calendar days
- **Touches:** packages/domain (imports, rates), apps/web import center
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 7: Private API, auth and Mongo security
- **Delivers:** Fastify /v1 API with single-owner auth, isolated north_<env> databases, input policy
- **Proposal phase:** 3 Private sync
- **Scenarios:** Enforce API ownership and input policy; Deny access to another owner's records; Reject a state-changing request without a CSRF token; Ignore mass-assigned server fields; Throttle repeated authentication attempts; Keep personal data out of logs and bundles; Block outbound requests to private addresses
- **Touches:** apps/api, packages/contracts
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 8: Sync
- **Delivers:** idempotent push/pull with conflict review and replay protection
- **Proposal phase:** 3 Private sync
- **Scenarios:** Synchronize idempotently after reconnect; Resolve conflicting financial edits; Reject a replayed operation from a revoked session
- **Touches:** apps/api sync, packages/storage outbox
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 9: AI gateway (local Ollama / Qwen)
- **Delivers:** provider-independent AI explanations and proposals with policy gate and owner approval
- **Proposal phase:** 5 AI
- **Scenarios:** Reject direct and indirect prompt injection; Confirm an AI proposal with revision checking; Use the same AI interface for any provider; Keep remote AI off by default; Reject malformed model output; Render model output as inert text; Refuse an AI-initiated wipe or export; Bound AI resource use; Degrade gracefully when model or database is unavailable
- **Touches:** packages/ai, apps/api, apps/web AI panel
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 10: Backup, restore, screenshots and wipe
- **Delivers:** encrypted .north archives, redacted screenshots, full wipe with receipt and epoch fence
- **Proposal phase:** 3 Private sync
- **Scenarios:** Restore a portable backup; Restore without overwriting the live workspace; Export a redacted screenshot; Wipe data without stale resurrection; Resume an interrupted wipe
- **Touches:** packages/storage, apps/api wipe jobs, apps/web data center
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 11: Release, rollback and supply chain
- **Delivers:** Docker/Tailscale deployment, CI with required security jobs, rollback
- **Proposal phase:** 6 Release
- **Scenarios:** Roll back a failed release; Fail the release on a high-severity dependency
- **Touches:** infra/, .github workflow (north-scoped), tests/release-gate
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 12: Native iPhone
- **Delivers:** Expo native shell installable from Xcode with the free Personal Team, PWA fallback
- **Proposal phase:** 4 Native iOS
- **Scenarios:** Handle expired iOS personal provisioning
- **Touches:** apps/mobile, docs/runbooks/ios.md, scripts/install-ios.sh
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 13: Import existing data and enter real data
- **Delivers:** a NORTH CSV template (and ChatGPT prompt) covering accounts, transactions, recurring rules, trips and Schengen history; Account and Category columns in bank CSVs; card payments matched across imports; editors for opening balances, recurring commitments, trips and past Schengen stays
- **Proposal phase:** 2 Travel & migration (added by owner request 2026-11-29)
- **Scenarios:** Import a NORTH template with every record type; Import one file that covers several accounts and categories; Pair a card payment across separate imports; Set opening balances for a new workspace; Create, edit and delete a recurring commitment; Plan a trip with a flight and a stay
- **Touches:** packages/domain (imports, template), apps/web (Workspace editors, import center), docs/import-template.md
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 14: Connect the app to the private server
- **Delivers:** sign in to the owner's server from the app, link devices, two-way sync with offline queue and conflict choice, AI through the server's local model with approval, and erase-everything with a receipt
- **Proposal phase:** 3 Private sync (added by owner request 2026-11-29)
- **Scenarios:** Sign in to the private server from the app; Link a second device and sync both ways; Upload offline edits after reconnecting; Resolve a sync conflict in the app; Ask the local AI through the server and approve its proposal; Erase everything from the app with a verifiable receipt
- **Touches:** apps/web (server card, sync engine, assistant, erase flow), packages/storage (link metadata), apps/api (bootstrap), tests/e2e (real API + MongoDB)
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 15: Travel days and optional costs from real imports
- **Delivers:** Schengen presence derived from the sequence of flights (land in → leave), import warnings for travel entered only as costs, `optional` honoured on cost rows, clearer preview counts and a stricter ChatGPT prompt
- **Proposal phase:** 2 Travel & migration (owner's first real import, 2026-12-02)
- **Scenarios:** Count Schengen days between flights; Warn when travel is entered only as a cost; Switch off an optional one-time cost from an import
- **Touches:** packages/domain (travel, template), apps/web (derive, import preview, template text)
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 16: Importing an updated file
- **Delivers:** "Replace my previous import" so an updated file swaps out earlier template data while keeping hand-entered records; tolerant column names; warning for recurring rows without a frequency
- **Proposal phase:** 2 Travel & migration (owner request 2026-12-06)
- **Scenarios:** Re-import an updated file without double counting; Accept renamed and reordered template columns
- **Touches:** packages/domain (template), apps/web (import center)
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 17: Workspace name and import completion
- **Delivers:** an editable workspace name shown across the app; an "Import complete" summary with counts, items to check, review shortcuts and "Mark as reviewed"
- **Proposal phase:** 2 Travel & migration (owner feedback 2026-12-06)
- **Scenarios:** Name and rename the workspace; See when an import is complete and what to review
- **Touches:** packages/test-fixtures (workspace shape), apps/web (store, App, Workspace, import center, sync doc keys)
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 18: Plan Notebook (Planning mode v1)
- **Delivers:** a Plan view with notebook pages (Week, Board, Priority matrix, Lined); pen, highlighter, eraser and draw-and-hold shape snapping; notes and tasks; one item shown on its day and on boards; labelled connectors; live NORTH cards; undo/redo; share a page as an image; reminders on Today, notifications while open, and "Send to iPhone Reminders"
- **Proposal phase:** Planning mode Phases 0–2 (owner chose design 6 on 2026-12-06; ADR-0014)
- **Scenarios:** Undo the last change; A dated card shows on its day and on the board; Add a live NORTH card; A reminder appears on Today when it is due; Send a card to iPhone Reminders; Share a page as an image; Planning stays encrypted on this device
- **Touches:** packages/domain (plan), packages/test-fixtures (workspace shape), apps/web (Plan view, Today reminders, store/sync arrays, service worker), apps/api (entity types)
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 19: Day planner and easier scrolling (owner feedback on Plan v1)
- **Delivers:** tap a day to open it full size; typed plans with priority, deadline time, reminder, duration, category and notes, sorted by priority and time, with a done list and a day summary; clear typed text on cards instead of handwriting font; Select as the default tool, a one-row toolbar, no inner scroll box, two-finger scrolling while drawing, and the status strip hidden on Plan on phones
- **Proposal phase:** Planning mode (owner feedback 2026-12-06)
- **Scenarios:** Open a day and plan it with priorities and deadlines; Scroll the notebook overview with one finger
- **Touches:** packages/domain (plan: priority, sortPlans, daySummary), apps/web (Plan day view, editor, toolbar, App status strip, styles)
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 20: Focus, move, progress statuses and carry-over (owner feedback on Plan v2)
- **Delivers:** a Focus bar (All, This week, Today, a picked day) that hides cards outside it, with a focused day filling the Week page; moving selected or all unfinished plans to another day, and Today/Tomorrow/Next Monday shortcuts in the editor; a status per plan (Committed, In progress, TBD, Done) grouped in the day view; a once-a-day prompt, a banner and a Today notice for unfinished plans from earlier days, each moved, marked done or left
- **Proposal phase:** Planning mode (owner feedback 2026-12-06)
- **Scenarios:** Plans saved before this update keep working; Focus on this week or one day; Move plans to different days; Track each plan as Committed, In progress, Done or TBD; Decide where unfinished plans go on a new day
- **Touches:** packages/domain (plan: status, movePlans, carryOver, focusRange), apps/web (Plan focus bar, day view, editor, carry-over sheet, Today notice)
- **Data:** new fields `status` and `stayed` are optional; no migration; `done` stays authoritative for Done
- **Done when:** its scenarios pass as automated tests; `pk qa -C .` still passes

## Slice 21: Reschedule any time, a different day per plan (owner feedback)
- **Delivers:** one Reschedule sheet with a choice per plan (keep, today, tomorrow, a picked day, done) and "all at once" shortcuts; opened by the daily prompt, from a day ("Move plans to other days…") or from the notebook ("Reschedule…") at any time
- **Scenarios:** Move plans to different days; Decide where unfinished plans go on a new day
- **Touches:** apps/web (Plan view)
- **Done when:** its scenarios pass as automated tests

## Slice 22: Reminders without setup (owner feedback: "Shortcut missing")
- **Delivers:** "Add to Reminders" uses the share sheet (choose Reminders), no Shortcut needed; "Add to Calendar with alert" creates a calendar event with an alert that fires even when NORTH is closed; the Shortcut stays as an optional one-tap path with setup steps
- **Scenarios:** Send a card to iPhone Reminders; Add a plan to Calendar with an alert
- **Touches:** packages/domain (plan: calendarFile), apps/web (Plan editor)
- **Done when:** its scenarios pass as automated tests

## Slice 23: Import is obvious on an empty workspace (owner report)
- **Delivers:** a "Bring in your data" card on Today for an empty workspace (import, restore, add accounts, add a transaction); Workspace puts Import and Data & privacy first while empty and has an "Import data" button at the top
- **Why it was missed:** slice 13 put import at the bottom of Workspace; tests reached it directly and the walkthroughs used the demo workspace, so no test looked at an empty workspace from Today on a phone
- **Scenarios:** An empty workspace offers import first
- **Touches:** apps/web (Today, Workspace, scrollTo)
- **Done when:** its scenarios pass as automated tests

## Slice 24: Bug 20261207-NORTH-001, travel cost rows reconciled with their trip
- **Delivers:** no false "travel entered only as a cost" warning when the trip has flights or stays; a double-count warning when flights also carry fares. (Its one-off preview buttons were replaced by general row editing in slice 25.)
- **Scenarios:** A travel cost with matching flight rows is not flagged; A travel cost with no itinerary still gets a useful warning; A flight with no cost row is valid; Purchase date drives the forecast and flight dates drive Schengen; A cost priced twice is flagged as double-counted; Link a travel cost to a trip from the import preview
- **Touches:** packages/domain (template), apps/web (ImportCenter)
- **Record:** docs/bugs/20261207-NORTH-001.md

## Slice 25: Correct any import in the preview (owner feedback on slice 24)
- **Delivers:** a Review rows list for every NORTH template and bank CSV import: each row with its status (ready, to check, not imported, already imported, left out), a filter for rows needing attention, Edit (every column of the file, with suggestions, re-checked live), Leave out / Include, Add a row, "Looks right" for a warning, Download corrected file, Undo all changes. Every change runs the import's own validation again on the whole file
- **Why:** slice 24 answered one warning with two special-purpose buttons. The general need is to correct the data itself, for any row type, column or problem
- **Scenarios:** Edit a row during import and see it re-checked; Leave a row out of an import; Add a missing row during import; Confirm a warning without changing the row; Download the corrected file and re-import it; Fix a bank CSV row before importing
- **Touches:** packages/domain (importEdits), apps/web (ImportReview, ImportCenter, dialog and grid layout on phones)
- **Decision:** ADR-0015

## Slice 26: Bug 20261207-NORTH-002, trip costs reconciled on evidence
- **Delivers:** one reconciliation engine used by import, forecast, Today, trip totals and Workspace; duplicate suggestions only when purpose, place, amount and dates agree; Same expense / Keep both / Cost only / Refund / Unlink decisions stored on the payment; a Workspace card to review, link and unlink at any time; a Today notice while something is undecided
- **Why:** the slice 24 check called any payment and priced item of one trip a duplicate
- **Scenarios:** Same trip, different cities, no duplicate warning; Same city, same dates, same amount is a likely duplicate; One airfare payment for several flights; Partial payments, deposit and balance pay for one stay; A refund of a stay nets correctly; A zero-price stay with a separate payment is counted once; An event fee and a hotel in one trip are not duplicates; Change a relationship after import; Reconciliation never changes Schengen days; Resolve a likely duplicate trip cost during import; Change a trip cost relationship after import
- **Touches:** packages/domain (reconcile, template, importEdits, travel, recurrence), apps/web (derive, ImportReview, ImportCenter, Reconcile card, Today, trips editor)
- **Decision:** ADR-0016

## Slice 27: Simpler Plan, Ask NORTH answers the question, honest reserve sentence (owner feedback)
- **Delivers:** the drawing toolbar is gone (pen, highlighter, eraser, shapes, arrows were not used); Board pages get an Add note button and Undo/Redo appear after a change; existing drawings and arrows still show and old drawings can be removed in Page options. A focused day on the Week page ends just after its last plan. With no AI model connected, Ask NORTH answers the question asked from the workspace (trips, Schengen, balances, spending, bills, income, reserve, forecast) and says when it cannot. Today says when checking is already below the reserve
- **Why:** owner feedback 2026-12-07 with screenshots (toolbar unused; day card too tall; template AI answer; reserve sentence)
- **Scenarios:** Plan without drawing tools; Undo the last change; Focus on this week or one day; Ask NORTH a specific question without a model; Say so when a question cannot be answered without a model; Today says when checking is already below the reserve
- **Touches:** apps/web (Plan, answer, Workspace assistant, derive)
- **Decision:** ADR-0014 amendment 3 (drawing tools retired); the scenarios for pen, eraser, shape snapping and drawn arrows are retired with them

## Slice 28: Bug 20261207-NORTH-003, clearing data keeps plans unless asked
- **Delivers:** "Clear data…" with "Finance data only — keep my plans" as the default; "Everything, including plans" lists what is lost and needs a backup acknowledgement; lock screen warning names plans
- **Why:** the owner cleared the device and lost every plan without warning
- **Scenarios:** Clear finance data and keep my plans
- **Touches:** apps/web (Workspace Data & privacy, lock screen)

## Slice 29: Goals — planned, costed, decided or not, the latest (owner request)
- **Delivers:** a Goals tab and Today card; goals with decision, priority, five cost lines, dates, decide-by, waiting-for, notes, linked trip and history; drag, up/down/top and by-date ordering; Going / Not going; count-in-forecast switch feeding the shared forecast; what-if for open goals; goals CSV import; Ask NORTH answers about goals; backups merge plans and goals
- **Why:** the owner's planner page made each race and trip's cost and status clear; NORTH did not
- **Scenarios:** Review my goals at a glance on a phone; Rearrange my goals and keep the order; Decide on a goal and see the latest change; Rearrange goals in my own order; See what is decided and what still needs a decision; Record what changed last on a goal; Count a goal in the forecast only when I switch it on; Living while away replaces daily living at home; A linked trip's priced flights are not counted twice; Import goals from a file; Ask NORTH about a goal; Restore plans and goals from a backup
- **Touches:** packages/domain (goals, forecast), packages/storage (archive), packages/test-fixtures, apps/web (Goals, Today, App, derive, answer, store, sync)
- **Decision:** ADR-0017


## Slice 30: Reminders before each deadline, in NORTH's style (owner request)
- **Delivers:** several reminders per plan and per goal, picked from presets or a custom "N minutes/hours/days/weeks before", with a preview of exactly when each fires; goals also remind before their decide-by day; every reminder has NORTH wording (⚑ goal, ◆ plan, ? decision, time left, status and cost, a motivation line); "Add to Calendar" adds one alert event per reminder so the iPhone notifies with NORTH closed; "All goals to Calendar"; while NORTH is open it notifies each reminder once and a tap opens the goal or plan
- **Why:** the owner wants to be notified before each planned item's deadline, choosing how many times and at what intervals, with a NORTH look
- **Scenarios:** Choose how many reminders a plan gets and when; A goal reminds me before it starts and before I must decide; Each reminder reaches my phone with NORTH closed, in NORTH's style; NORTH notifies each reminder once while open; Set several reminders for a goal and add them to Calendar
- **Touches:** packages/domain (alerts, plan, goals), apps/web (Alerts picker, Plan sheet, Goals, reminders, service worker)
- **Decision:** ADR-0018

## Slice 31: One clear place for notifications (owner feedback: "Plan reminders is not available for me to find")
- **Delivers:** a Notifications card at the top of Goals and in Workspace showing On, Off, Blocked or Not available here, with the exact next step for each (Turn on, iPhone Settings path, or open NORTH from the Home Screen icon) and a test notification
- **Why:** the only switch was a button deep in Today's Plan reminders card, shown only in the Home Screen app, with no explanation
- **Scenarios:** Find and turn on notifications in one place
- **Touches:** apps/web (Alerts, Goals, Workspace, PlanReminders)

## Slice 32: Windows mode — time windows with success criteria (owner request)
- **Delivers:** Plan gets a Notebook / Windows switch; must-haves by weekday (sleep, 9–5, workout + travel, chores + cooking, meals) build each day, with waking gaps cut into growth windows of a chosen length; each window has a goal, success criteria (tick or count to a target), plans, and alerts before it closes (in NORTH while open, Calendar file while closed); a live NOW window with time left; close-out marks each criterion Met / Partly / Missed, rates focus and sends every unfinished plan to the next window, later today, tomorrow or drop, recorded on the plan with a carry count; windows that ended without a close-out are offered; analysis for today and 7 days against 85% (criteria met, planned vs closed time by kind, sleep a night, best hours, carry-over rate, plans carried 3+ times with Give it a window / Drop); planning styles (Recovery-first, Timebox, Deep work, 12-week score) shape the days built; a what-if compares the day with a compressed one and warns under 7 h of sleep; Plan with Claude copies a brief (no finances) and applies Claude's north-plan block after a preview
- **Why:** the owner wants to manage time in windows with success criteria, progress analysis at the end of each window, practices from successful people, alerts before windows close, and plans that carry instead of only being crossed out
- **Scenarios:** Build my day in windows around my must-haves; Close a window and decide where unfinished plans go; See how I did against the 85% bar; Compare my day with a compressed one; Alerts before a window closes; Plan my windows with Claude and bring the plan back; Run a window on my phone from plan to close-out; Choose a planning style and test a compressed day; Bring a plan back from Claude
- **Touches:** packages/domain (windows, alerts, plan), packages/storage (archive), packages/test-fixtures, apps/web (Windows view, Plan mode switch, reminders, store, sync, Workspace wipe)
- **Decision:** ADR-0019

## Slice 33: Notifications from NORTH and the Claude connector (owner request)
- **Delivers:** NORTH's own server on Vercel (one function, Upstash Redis and QStash through the Vercel integration): Workspace → Notifications & Claude checks each setup step, makes the VAPID key pair and the NORTH key on the device for the owner to paste into Vercel, signs other devices in with the NORTH key, and turns on Web Push; the phone sends its plan, goal and window reminders (no costs) and QStash delivers each at its time, so alerts arrive with NORTH closed; a server test notification; a plan snapshot (routine, windows ±14 days, scores, open and stuck plans — never finances) for Claude; the NORTH connector (MCP over HTTP at /mcp, OAuth sign-in with the NORTH key, PKCE, Claude-only redirects, lockout after repeated wrong passwords) with tools get_overview, get_windows, get_open_plans, get_coaching_guide, propose_windows, list_proposals; Claude's proposals wait in Plan → Windows with a preview and Approve / Dismiss; the NORTH Time Coach skill is built into north-time-coach.zip
- **Why:** the owner wants notifications from NORTH itself before each deadline and window close, and to plan windows with Claude on the phone without copy and paste
- **Scenarios:** Window alerts arrive from NORTH while it is closed; The NORTH app must sign in with the NORTH key; Claude signs in to NORTH with the connector password; Claude reads my week and proposes windows I approve in NORTH; Reminders sent to the server carry no costs; Claude's snapshot holds plans, windows and scores only; Set up notifications from NORTH and Claude on my phone
- **Touches:** api (Vercel function), vercel.json, skills/north-time-coach, packages/domain (cloud), packages/test-fixtures, apps/web (Notifications & Claude card, cloud client, reminders, service worker push, Windows proposals, build)
- **Decision:** ADR-0020

## Slice 34: Sync between devices through NORTH's server (owner priority)
- **Delivers:** each device's encrypted workspace is kept in step through NORTH's Vercel server: Workspace → Notifications & Claude → Sync between your devices links a device once (start from this device, use the synced copy, or merge); then NORTH pulls, merges record by record against what it last synced, and pushes on top of the revision it saw — on open, on return to the screen, every 30 seconds and after each change; the copy is gzipped and AES-256-GCM encrypted on the device with a key derived from the NORTH key, so Upstash holds only ciphertext; a stale device is refused and merges again; edits on two devices both survive, deletions follow, an edit beats a deletion, and a device that lost its data cannot wipe the others
- **Why:** the owner's laptop did not show what they changed on their phone: each device kept its own copy and the private-server sync was never set up
- **Scenarios:** Changes on my phone reach my laptop and back; Edits on both devices are kept and deletions follow; The synced copy is encrypted with the NORTH key; My laptop shows what I changed on my phone
- **Touches:** api (sync routes), packages/storage (devicesync), packages/test-fixtures, apps/web (devicesync, Notifications & Claude card, App)
- **Decision:** ADR-0021

## Slice 35: Add a device with a link — no keys to copy (owner request)
- **Delivers:** on a set-up device, Workspace → Notifications & Claude → Add a device makes a one-time code and link (10 minutes, works once); the NORTH key is encrypted with the code on the phone, so the server never sees the key or the code; opening the link on a new device asks only for that device's passphrase (Add this device), then signs it in and takes the synced copy; the code can also be typed on the card; guessing is cut off after 20 tries; pasting the NORTH key stays as a fallback
- **Why:** the owner should not have to copy keys between devices to keep them in sync
- **Scenarios:** A code from my phone signs my laptop in once; My laptop shows what I changed on my phone
- **Touches:** api (pair routes), apps/web (pairing, Notifications & Claude card, setup screen, main)
- **Decision:** ADR-0021 (amended)

## Slice 36: Sync where you are — prompt after the passphrase, banner, status chip (owner request)
- **Delivers:** after the passphrase NORTH checks sync and, when this device is not syncing, opens a short "Sync this device" sheet once per session (Not now to skip): a device with the NORTH key gets one button (Turn on sync, or Sync this device — taking the other device's copy when this one is empty or demo, otherwise combining both); a device without it gets the code box; a banner on every screen says "Your iPhone has data this device does not" or "Not synced yet" with one Sync button; the status strip's sync chip shows Synced time / Syncing / Not synced and opens Sync now and Add a device; Notifications & Claude moves to the top of Workspace
- **Why:** the owner should not have to scroll Workspace to find sync; NORTH should notice unsynced data and fix it in one tap
- **Scenarios:** Set up notifications from NORTH and Claude on my phone; My laptop shows what I changed on my phone
- **Touches:** apps/web (SyncPrompt, App status strip, Workspace order, Cloud card)
- **Decision:** ADR-0021 (unchanged)

## Slice 37: Devices button and two-step setup (owner request)
- **Delivers:** a Devices button in the top bar on every screen opens one sheet: Add a device (code and link), Sync now, Turn on sync, or type a code; after the passphrase, Turn on sync goes straight to step 2, which shows the code for the laptop at once; the code box on a new device points to Devices, not Workspace
- **Why:** the owner should never scroll Workspace to add a device
- **Scenarios:** Set up notifications from NORTH and Claude on my phone; My laptop shows what I changed on my phone
- **Touches:** apps/web (SyncPrompt, Cloud, App top bar)
- **Decision:** ADR-0021 (unchanged)

## Slice 38: Plan timeline: one board by day, week, month and year (owner request)
- **Delivers:** Plan gets a third mode, Timeline, beside Notebook and Windows: Day / Week / Month / Year over every plan, with ‹ › and Today; hover a note (laptop) or focus it for its status, when, priority, category, window, reminders and description; tap or click it for the same details, status buttons and Edit in Notebook; plans with no date are listed apart
- **Why:** the Notebook shows each date on its own; the owner wants to see the whole board over time and read a note's details without opening it
- **Scenarios:** See every plan by day, week, month and year and tap one for its details; Hover a note on the laptop to see its details
- **Touches:** packages/domain (timeline.ts), apps/web (views/Timeline, Plan mode switch)
- **Decision:** no new stored data: Timeline is a view over planItems, and status changes use the existing status field, so Notebook, Windows, sync and reminders are unchanged

## Slice 39: Windows v2: day blocks, start-now windows, roll-over, time as currency; Board removed (owner request)
- **Delivers:** Windows opens on a dashboard (live window and time left, windows set, plans done, rolled over, time earned) instead of auto-built growth windows; general settings set the default window length (30 min to 4 h) and day blocks (e.g. Night 00–08 rest, Morning 3 h, Afternoon 2 h, Evening 1 h), each cut into its own windows; Start a window now (any length) or Rest until a time; each plan in a window has a planned start and finish and rolls to the next window (or back to the tray) when it is not done by its finish; a label is suggested when skipped; a tray lists Notebook plans to drag (laptop) or tap (phone) into a window or free slot; Timeline gets Time as currency (1D / 1W / 1M / 1Y / 5Y: share of planned time earned, up or down vs the period before, scrub for any point); Notebook day rows show the window a plan is in; Board pages are removed (their notes stay in the plan list)
- **Why:** the owner sets windows by hand around sleep and work, wants plans to roll over on their own, wants to see productivity trend like a stock chart, and does not use Board pages; Notebook, Timeline and Windows must update each other
- **Scenarios:** Lay out my day in blocks with their own window lengths; Start a rest window at midnight, then a 3-hour window at 8 with timed plans that roll over; Labels suggested when I skip them, and plans ready to drop into a window; See time earned against time planned, and the change from the period before; Set my own windows in blocks, with timed plans that roll over; Drag a Notebook plan into a window on the laptop; Board pages are removed and their notes are kept
- **Touches:** packages/domain (daywindows.ts, windows.ts, plan.ts), apps/web (views/Windows, views/Timeline, views/Plan)
- **Decision:** ADR-0019 amendment 1; ADR-0014 amendment 4. One plan record serves all three views (windowId, start, time, done), so no copy can drift; existing windows and plans are kept; old empty growth windows are only hidden

## Slice 40: Timeline board: Now, Next, Later; plans with no window placed on their own (owner request, design C)
- **Delivers:** Timeline opens on one board under Time as currency: Now (today's windows as cards with progress, and "N plans have no window. They go into … at HH:MM" with Assign), Next (the next six days as tiles; tap one to plan it in the Notebook) and Later (plans with no date: add one in a line, tap it to give it a day); a List button shows the earlier Day / Week / Month / Year list; today's plans with no window go by themselves into the next window or free slot when it starts (a 2 h window by default; on/off in Windows settings); the Notebook plan sheet has a Window choice for the plan's day
- **Why:** the owner wants one bird's-eye view of what is planned, what is next and what is undecided, without scrolling, with a list when wanted, and plans that land in a window even if they skip choosing one
- **Scenarios:** Plans I leave without a window go into the next 2-hour window when it starts; See now, next and later on one board, and place plans with no window
- **Touches:** packages/domain (daywindows.ts: unplaced, autoTarget, autoPlace), apps/web (views/Timeline Lanes, Plan clock, CardSheet window choice, Windows settings)
- **Decision:** ADR-0019 amendment 2. Plans stay free to drag until the target window or slot starts (or within its first 15 minutes); a plan that just rolled out of a running window is not put back into it

## Slice 41: Planning inside Windows; the Notebook folded in (owner request)
- **Delivers:** Plan has two tabs, Timeline and Windows. Windows is where a day is planned: one quick-add line read as you type (a time or range, a length, !high / !low, #category, tomorrow, a weekday, later), a focus card for the running window (the plan to do now, the one after, Done), plans listed inside each window with checkboxes, their times and a planned-vs-length meter (over shows in red), + Plan on a window to type straight into it, free slots as one compact line, plans with no window waiting beside the day (they go into a window by themselves), the plan sheet (priority, day, window, deadline, reminders, Reminders and Calendar, notes, status), Move plans to other days and the daily prompt about unfinished plans; Timeline opens a day in Windows
- **Why:** every plan lives in a window, so a separate Notebook was a second place to keep up; one place to plan and run the day is clearer
- **Scenarios:** Type a plan in one line with its time, length, priority, category and day; Plan my day inside windows without a Notebook; Focus on the plan that matters now; Clear finance data and keep my plans; A reminder appears on Today when it is due; Send a card to iPhone Reminders; Move plans to different days; Track each plan as Committed, In progress, Done or TBD; Decide where unfinished plans go on a new day; Run a window on my phone from plan to close-out; Drag a plan into a window on the laptop
- **Retired:** Notebook pages (Week, Priority matrix, Lined paper), Undo / Redo, NORTH live cards, Share page as image, Focus filter; their scenarios are removed from acceptance.feature. Saved plans are unchanged; saved pages stay in the vault, unused
- **Touches:** packages/domain (quickadd.ts), apps/web (views/Plan, views/Windows, views/PlanParts, views/Timeline)
- **Decision:** ADR-0014 amendment 5; ADR-0019 amendment 3

## Slice 42: Move, follow up, repeat and snooze (owner feedback)
- **Delivers:** one Move sheet for any plan, from the plan row (⇢), the focus card, the window sheet, the tray, the plan sheet and Timeline: later today, tomorrow, the next six days by name, next week, a date or Later; an optional time (its planned length is kept); "Waiting on someone" with what it waits on (new status Waiting ⧗, shown as "Waiting on … · follow up Mon, Mar 8 10:00"); a reminder at the new time; it goes into the window that covers that time. The window sheet gains a Day field (moves the window and its plans) and Move / details buttons per plan. The plan sheet gains Starts, Finish or deadline, Repeat (every day, weekday, week, month) and Waiting on. Repeating plans add their next one when done. Today's due reminders gain Snooze 1 h and Tomorrow 09:00. Quick add reads dates (dec 20, 20 dec, 12/20, 2027-05-04), next week, next tue and every day / weekday / week / month / fri. A plan with its own start time is no longer swept into an earlier window (and its time cleared) by auto-placement
- **Why:** a plan in a window could only change its times, not its day; following up later needed several screens and lost the label
- **Analysis (limits found and fixed):** window plan rows had times only; no waiting / follow-up state; no planned start in the plan sheet; no way to move a window to another day; no repeats; no snooze; quick add knew weekdays only; auto-placement moved timed future plans early and rollover then wiped their times; Timeline could not move a dated plan
- **Scenarios:** Move a plan to another day and time and follow up on it; A timed plan waits for the window that covers its time; Repeat a plan and snooze a reminder; Move a window and its plans to another day
- **Touches:** packages/domain (followup.ts, plan.ts, quickadd.ts, daywindows.ts), apps/web (views/Windows, views/PlanParts, views/Timeline, views/Plan, components/PlanReminders)
- **Decision:** ADR-0019 amendment 4

## Slice 43: Whole-app audit; Give it a window fixed (owner bug report)
- **Delivers:** "Give it a window" (How I did → Needs a decision) always finds or makes a window (the one running with 15 min or more left, else the earliest of the next window and the next free slot today, else a later window, else tomorrow's first slot) and says where, next to the button; the plan leaves Needs a decision (its carry count starts again; the log keeps the history). A close-out no longer pulls plans out of the window they rolled into. The goal sheet's History can be tapped on a phone (the sticky Save bar covered it). Every screen now opens at its top: moving focus to the page on a tab change used to scroll it about 400 px down on a phone, hiding the top of the screen and leaving buttons under the bottom bar. Nothing is wider than the phone any more: status chips with long text, the Goals filter chips and, on 320 px phones, the quick add and Timeline board made the page zoom out so taps landed beside buttons. Clear data no longer mentions notebook pages. A whole-app audit test opens every screen and every sheet a button opens, clicks each button once, and fails when a click changes nothing, cannot be tapped or throws
- **Why:** the button placed the plan but it stayed listed, and with no window ahead its message showed out of sight and pointed at a removed feature; no test had clicked it
- **Scenarios:** Give a stuck plan a window from How I did; Closing an ended window keeps plans that rolled into the next one; Every button on every screen does something visible; Every screen fits the phone's width
- **Touches:** packages/domain (daywindows.ts giveWindow, windows.ts closeWindow), apps/web (views/Windows, views/Goals, views/Workspace), tests/e2e/audit.e2e.test.ts
- **Decision:** ADR-0019 amendment 5

## Slice 44: Focus windows, clock in and the Timeline story (owner design pick A + E)
- **Delivers:** Windows opens on the window you are in (design A): a path Year › Month › Week › Day › window, each step with a pace dot; the window's burndown line (dashed ideal, coloured actual: green on or ahead of pace, yellow behind but at least half of what is due, red under half); one sentence on pace; the plan to do now with Done and Move; the day's other windows as rows with a small line and %. A plan typed at the bottom bar goes into the window you are in, with a warning when it no longer fits. Tapping Week, Month or Year shows that level the same way (its line, a strip of days, a calendar of the month or twelve month tiles, its windows and its unscheduled plans) and drills down on tap; a week, month, year or custom span can be a window of its own that holds plans (a timed window holds no windows). A new window starts at the current local time (time zone shown), 2 h by default, and is named "Window N · HH:MM" until renamed. Windows set for later are clocked in: a reminder 10 min before, nudges 5 and 15 min after the start, early or late clock-in that keeps the end or shifts the window (with a clash check), skip, a wrap-up alert, clock out (with +15 / +30 min) and the pace line starting when you clocked in. Give it a window asks where the plan goes (the window now, the next one, the day without a time, or a new window at a time you pick). Timeline opens on the story of the day, week or month (design E): time earned, lost and left, and a line through the windows with a caption where the pace changed. Swipe the window card to change day; levels open with a transition and the back button returns
- **Why:** owner feedback 2026-12-13: Give it a window dropped plans without asking; too many widgets; window management and the data did not tell the story; windows for the hour, day, week, month and year with a burndown line; clock in and out with reminders
- **Scenarios:** Start a window from the current hour and name it; A window's line shows its pace; See the week, month and year and drill down; Get reminded to clock in and to clock out; Give a stuck plan a window from How I did; The Timeline tells the day as a story; Add a plan to the window I am in
- **Touches:** packages/domain (focus.ts, windows.ts, daywindows.ts, alerts.ts, cloud.ts, plan.ts), apps/web (views/Windows, views/Focus, views/Timeline, reminders.ts, styles.css), tests
- **Decision:** ADR-0019 amendment 6

## Slice 45: Clock in and out of plans, not windows (owner testing feedback)
- **Delivers:** You clock in to a plan inside a window and clock out when it is done (clocking out marks it done at that minute; clocking in to another plan clocks out of the running one without marking it done). Clocking in after the window started says how late you are and how long is left before you clock out. Each window shows when you first clocked in (on time, early or how late), when you clocked out (early or over) and the minutes won; the day counts the time won. The window-level clock-in panel and the "Clock in now" label on Start a window are gone. Starting a window fills the start with the current minute (no rounding), which you can change
- **Why:** owner feedback 2026-12-13: clock in on the window and at the top made no sense; clock in per plan, see late or on time, clocked out early or not, and time won as currency; the start did not take the current time
- **Scenarios:** Start a window from the current hour and name it; Clock in and out of a plan in a window; Get reminded to clock in and to clock out; The window shows when I clocked in and out and the time won
- **Touches:** packages/domain (focus.ts, daywindows.ts, plan.ts), apps/web (views/Windows, views/Focus), tests
- **Decision:** ADR-0019 amendment 7

## Slice 46: The 2-minute start (Atomic Habits)
- **Delivers:** A plan can have a 2-minute start (asked the first time you clock in, with three suggestions; kept for next time; skippable). Clocking in opens a ring with only that first step on screen: 2 minutes, or the level's minutes for a repeating plan. At the end NORTH says you showed up, shows the week, vibrates and notifies, and offers Keep going (the clock runs on) or Stop here (clocked out, the plan stays open, the show-up counts). Any clock session of 2 minutes or more is a show-up. Repeating plans level up 2 → 10 → 25 min → the full plan after 5 show-ups in 7 days, when you choose (or stay for a week); the level and show-ups carry to the next repeat. After a missed day a repeating plan says "Never miss twice" and offers just the 2-minute version. Show-ups count on the window line and the day line
- **Why:** owner request 2026-12-13: add the 2-minute rule before or during clock in so habits are adopted and further exposure is unlocked for consistency
- **Scenarios:** Set a 2-minute start when I add a plan; Show up with the 2-minute ring; Stop at two minutes and it still counts; Unlock the next level after five show-ups; Never miss twice
- **Touches:** packages/domain (habits.ts, focus.ts, plan.ts, followup.ts), apps/web (views/Windows, views/Focus, styles.css), tests
- **Decision:** ADR-0019 amendment 8


## Slice 47: Plans: length, order, priority and how I did
- **Delivers:** Plans hold up to 2,000 characters (the add box and the window's New plan box grow as you type; Enter adds, Shift+Enter is a new line; line breaks are kept). Plan rows keep the text readable: three lines at full width with the details underneath, and ▶ ⇢ under the text on a phone. The 2-minute start is set when a plan is added (+ 2-min start with three ideas, in the add box, the window sheet and the plan's details); clocking in no longer asks. Inside a window you set the order by dragging the ⋮⋮ handle, and tap the dot to change priority (high → medium → low). Do now follows that order, then priority, then start time. Completion is weighted by priority (high 3, medium 2, low 1) in each window's % and in How I did. How I did opens on Today with the date shown, counts only windows that have started, and scores an ended window from its plans without a close-out. docs/data-flow.md explains how data is stored, used and synced
- **Why:** owner requests 2026-12-13/14: How I did seemed to contain past data; where is the end-to-end flow of data; plans need at least 1,200 characters; prioritise plans in a window by drag or priority with priority-weighted completion; long plan text was squeezed to one letter a line; set the 2-minute start when a plan is added, not at clock in
- **Scenarios:** Write a plan of 1,200 characters; A long plan stays readable in its row; How I did counts only what has happened; Order plans in a window by dragging; Change a plan's priority with one tap and completion weighs it
- **Touches:** packages/domain (quickadd.ts, plan.ts, windows.ts), apps/web (views/Windows, views/Focus, views/PlanParts, styles.css), docs/data-flow.md, tests
- **Decision:** ADR-0019 amendment 9

## Slice 48: Several plans at once, long words and updates
- **Delivers:** Any number of plans can be clocked in at the same time; each is clocked out on its own and the window line says "on N plans". Long words with no spaces wrap inside plan rows, the window card and the Do now card, and chips end in "…", so the page never gets wider than the phone. NORTH checks for a newer version when it comes back on screen and every 10 minutes, and shows Reload to update (a Home Screen app kept running its old version)
- **Why:** owner report 2026-12-14 (screenshot: text one letter a line in a window; "why are you only allowing a single task to be clocked in at a time")
- **Scenarios:** Clock in to several plans at once; Long words never widen the page; A new version reaches the Home Screen app
- **Touches:** packages/domain (focus.ts), apps/web (views/Windows, install.tsx, styles.css), tests
- **Decision:** ADR-0019 amendment 10

## Slice 49: Plans running in several windows at once
- **Delivers:** Plans can be clocked in across any windows today at the same time, including a window that has not started yet. A "Running now" list on the Windows dashboard shows every running plan with its window, since when and for how long, with Stop and ■ clock out on each. A window with a running plan stays open so its ▶/■ is always in reach. Roll over never moves a plan you are still clocked in to, even after its window ends. Each window keeps its own clock line (late or early, "on X since …")
- **Why:** owner feedback 2026-12-14 ("if user is able to clock in for multiple plans within a single window, why can't the user clock in for multiple plans in multiple windows?")
- **Scenarios:** Clock in to plans in several windows at once
- **Touches:** packages/domain (focus.ts runningNow, daywindows.ts rollOver), apps/web (views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 11

## Slice 50: A plan ticked done is never running
- **Delivers:** Marking a plan done any way (checkbox, Timeline, plan sheet, reminder) clocks it out at that minute and stops its 2-minute ring. A done plan never shows in Running now, never counts in "on N plans", and its row shows "clocked 13:47–14:10 · 23 min". Plans already ticked done with an open clock are read the same way
- **Why:** owner report 2026-12-14 (screenshot: three ticked plans still listed in Running now and "on 4 plans")
- **Scenarios:** Ticking a running plan done clocks it out
- **Touches:** packages/domain (plan.ts withStatus, focus.ts isClockedIn), apps/web (views/Windows, Timeline, PlanParts, PlanReminders), tests
- **Decision:** ADR-0019 amendment 12

## Slice 51: Overlapping windows: warn, label, combine
- **Delivers:** Windows that overlap, sit inside another, or start under 15 min after one are named while you type the times (Start a window and the window sheet) and labelled on each row, always with words and a colour: amber "⚠ Overlaps X · 30 min", orange "◧ Inside X / Holds X", blue "↔ 5 min after X". Saving is never blocked. "Combine?" opens a preview (the one window, every plan in order, the numbers) and combines into the earlier window: from the earliest start to the latest end, plans moved in order with their priority, 2-minute start and clock, criteria and alerts joined, earliest clock-in kept; Undo puts both back. "Keep both" keeps the label and drops the suggestion. Window time is counted once where windows overlap
- **Why:** owner request 2026-12-14 (designs O1 on the Windows design canvas)
- **Scenarios:** Overlapping windows are labelled, never blocked; Combine two overlapping windows; Overlapping time counts once
- **Touches:** packages/domain (currency.ts: windowRelations, canCombine, combineWindows, keepApart, unionMinutes; windows.ts types), apps/web (views/Currency, views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 13

## Slice 52: Time as currency: the time wallet, offers, rewards and the end of the day
- **Delivers:** A time wallet on the Windows dashboard (design A): the time bank and four numbers (planned, done and behind, left today, day slack), each explained on tap. In the window you are in, with 10 min or more of slack, one offer: "Finish this window's plans by 16:20 and earn 50 min" (time freed × rate; rate 1 + 0.25 for 3 on-time days in a row + 0.25 when every high-priority plan due so far is done, most 1.5×; at most 60 min a window). Say yes and choose what you'll do with it, when (as soon as I finish, a time today, or keep it in the bank) and optionally add it to the phone's calendar; the reward sits in the day, locked, and unlocks when the window's plans are done. Finish late and you earn what you freed; miss it and nothing is taken away. One nudge 15 min before the target. "Use my time" spends minutes from the bank. When the day's last window ends, an end-of-day summary leads with what went right: done, earned, spent, carried to tomorrow (up to 2 h), on-time days in a row and the week, and Plan tomorrow
- **Why:** owner request 2026-12-14 (designs T0–T2 on the Windows design canvas; design A chosen)
- **Scenarios:** See what's planned, done and left in minutes; Earn free time by finishing a window early; Finish late and earn what you freed; Keep earned time in the bank and use it later; End the day with a summary
- **Touches:** packages/domain (currency.ts: ledger, acceptOffer, declineOffer, settleOffers, spendBank, dayBank, carryInto, streakBefore, dayOver; windows.ts: reward windows kept out of scores and close-outs), apps/web (views/Currency, views/Windows, views/Plan, styles.css), tests
- **Decision:** ADR-0019 amendment 13

## Slice 53: A window shows only the plans it holds
- **Delivers:** A plan that rolls on, is moved or is put in another window belongs to that window only. The window it left no longer lists it, counts it in "done", scores it, asks to close it out or counts it twice in the day's total. A closed window keeps the plans done in it and those it sent back to the day's list. A window that is closed or over no longer shows "Overlaps" with the window the plan went to.
- **Why:** owner bug report 2026-12-14: a plan taken out of one window and added to another still showed as part of the first and as overlapping with the second
- **Scenarios:** A plan that moved to another window is no longer shown in the window it left; A closed window keeps the plans done in it and those it sent back to the day; A window that is closed or over shows no overlap
- **Touches:** packages/domain (windows.ts: heldBy, windowScore, stats; currency.ts: windowRelations ignores closed and ended windows), apps/web (views/Windows, views/Timeline, views/Currency), tests
- **Decision:** ADR-0019 amendment 14

## Slice 54: Plans that share time are counted once
- **Delivers:** A window's "planned" line counts clock time once: plans whose times overlap (08:30–09:30 and 09:20–12:30) share it, so a window whose plans all sit inside it is never "over". Plans with no time still add their length. A plan that starts before or ends after its window is named ("BCF runs outside the window"). The "window is full" check when adding a plan uses the same count. In a plan's sheet, a length that matched its start and finish follows them when either time changes; a length typed by hand stays.
- **Why:** owner bug report 2026-12-14: a window said "4 h 10 min of 4 h planned · over" although every plan in it was inside its time, after a plan's finish was pulled back from 14:30 to 12:30
- **Scenarios:** Plans whose times overlap inside the window are not over
- **Touches:** packages/domain (daywindows.ts: windowLoad), apps/web (views/Windows, views/PlanParts), tests
- **Decision:** ADR-0019 amendment 15

## Slice 55: The clock line says the day
- **Delivers:** A window's clock line and its plans' rows show the weekday with any clock time on another day than the window's: "Clocked in Mon 15:47 · 16 h 43 min early", "● in Mon 15:47". Times on the window's own day stay short.
- **Why:** owner request 2026-12-14, after "Clocked in 15:47 · 16 h 43 min early" on a window for the next morning
- **Scenarios:** Clocked in the day before a window says which day
- **Touches:** packages/domain (focus.ts: clockTime, windowClock), apps/web (views/Windows), tests
- **Decision:** ADR-0019 amendment 15 (display only)

## Slice 56: Done ahead of time, never "outside"
- **Delivers:** A done plan is never warned about as outside its window, and a plan still to do is pointed out only when it runs past the window's end, or starts before a window that has not started yet. A plan done ahead of time shows a green badge on its row: "✓ 19 min early" (done before its planned finish) or "✓ 30 min faster" (clocked for less than its planned length), whichever is larger, at most its length. The time bank banks the same minutes.
- **Why:** owner bug report 2026-12-14: a plan planned 15:00–15:39, clocked 15:38–15:47 and done, in a window started later, was shown in red as "runs outside the window"; plans concluded ahead of time should stand out instead (owner chose: early or faster; a badge on the plan's row)
- **Scenarios:** A plan done ahead of time is marked, and is never outside its window
- **Touches:** packages/domain (currency.ts: aheadBy, bankedOn; daywindows.ts: windowLoad), apps/web (views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 16

## Slice 57: A notification says which window and opens it
- **Delivers:** A window's notifications say its day and times and its plans now ("Mon Dec 14 · 15:03–19:03 · 1 plan left · 1 done"); at its end it says "ended". Tapping a window, clock-in or plan notification opens Plan → Windows on that window's day: an ended window opens its close-out, otherwise the quick update (slice 58). The "ended without a close-out" card says the window's day and times and can show the window. The address carries only a random id, cleared once read; NORTH's server and service worker accept only that form.
- **Why:** owner bug report 2026-12-14: a notification about a window that ended did not say which window or take the owner to it
- **Scenarios:** A window's notification names it and opens it
- **Touches:** packages/domain (windows.ts: windowTarget, windowWhen, openRoute; alerts.ts; focus.ts: clockTarget; cloud.ts), apps/web (route.ts, reminders.ts, views/Plan, views/Windows, public/sw.js), api/_lib/core.js, tests
- **Decision:** ADR-0019 amendment 17

## Slice 58: Update a plan from its notification
- **Delivers:** The quick update a notification opens: each plan with Done, In progress (finished by 15 min, 30 min, 1 h, 2 h or a time) and Postpone (in 1 hour, the next window, tonight 20:00, tomorrow 09:00, or a day and time). An ended window also offers its close-out; "Show window" goes to it. This is option A of the notification research: iPhone web apps cannot show buttons on a notification.
- **Why:** owner request 2026-12-14 (notification actions research, option A)
- **Scenarios:** Mark a plan done, in progress with a finish time, or postpone it
- **Touches:** packages/domain (followup.ts: inProgressBy, postponeChoices), apps/web (views/QuickUpdate, views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 17

## Slice 59: A plan stays in its window
- **Delivers:** A plan never leaves a window that is still running, even past its own planned finish. Once the window ends, unfinished plans roll on to the next window if there is one; with none ahead they stay in the ended window for its close-out, which decides where they go. They no longer drop to "no window" while NORTH is closed. Week, month and year windows are unchanged.
- **Why:** owner bug report 2026-12-15: plans dropped out of their window into "No window assigned" after leaving and reopening the app
- **Scenarios:** A plan stays in its window until the window ends, and never drops to no window
- **Touches:** packages/domain (daywindows.ts rollOver), tests (slice 39 roll-over expectations), docs
- **Decision:** ADR-0019 amendment 18

## Slice 60: "Outside the window" is true and says which
- **Delivers:** The "runs outside the window" warning only counts plans whose planned times really fall outside: a morning plan in an evening window is no longer read as the next day, and a plan moved into a window (placed from the tray, auto-placed, close-out's next window or added in the window sheet) no longer keeps planned times from where it was before: times wholly outside its new window are cleared and its length kept. The footer names the plans ("A and B run outside the window"), and each one shows on its row with its times ("⚠ 17:00–18:00 is outside 08:00–10:00"), its window's plans shown.
- **Why:** owner bug report 2026-12-15: "2 plans run outside the window" was false, and did not say which
- **Scenarios:** Only plans really outside the window are warned about, and each is named
- **Touches:** packages/domain (daywindows.ts windowLoad, fitTimes, dropTimes; windows.ts assignToWindow, closeWindow), apps/web (views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 19

## Slice 61: Closed windows below, plans that fit, multitasking wins
- **Delivers:** A closed window leaves the day's timeline for a "Closed" section below it (count and average score, Hide/Show), folded to one line with Show/Hide plans. Every window's plans can be hidden again (the "Hide plans" chip did nothing while no window was running). Plans in the window sheet are cards: the name on its own line, start and finish below with Move and details, so long names no longer squeeze into one letter per line; inputs in sheets match the app's fields. Two windows that share time and both get every plan done are a multitasking win: "⚡ Multitasked with X · 40 min together" on both, and a count in How I did.
- **Why:** owner request 2026-12-15 (changes 1–3: closed windows block the view, the window sheet's plans do not fit, overlap completed as multitasking)
- **Scenarios:** Closed windows move below the day and their plans can be hidden; Plans fit in the window sheet; Overlapping windows both done are a multitasking win
- **Touches:** packages/domain (currency.ts multitaskWins, multitaskWith), apps/web (views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 20

## Slice 62: Plan ahead
- **Delivers:** A "Plan ahead" button under the day in Windows opens a full-height sheet: the next seven days in one tap (Tomorrow, then weekdays; a dot marks days already planned), and Pick a date with Next week, Next month, In 3 months, Next year or any date. The chosen day shows only its windows (with their plans) and free time; a free slot or a window opens the window sheet NORTH already has, and a box adds a plan to that day (a time typed puts it in that day's window). "Coming up" lists only days ahead that have windows or plans, nearest first ("In 3 months · Sat, Jun 12 · 1 plan"); tapping one opens it. Ordinary windows and plans: nothing new is stored.
- **Why:** owner request 2026-12-15 (plan windows and plans for tomorrow, Friday, or weeks, months and years ahead; modern and uncluttered; mock-up approved)
- **Scenarios:** Plan a window and plans for a day ahead; Jump weeks, months or a year ahead and see what is coming up
- **Touches:** packages/domain (ahead.ts), apps/web (views/PlanAhead, views/Windows, components/ui, styles.css), tests
- **Decision:** ADR-0019 amendment 21

## Slice 63: Start, Stop and Complete a plan
- **Delivers:** A running plan has two buttons instead of one: ⏸ Stop and ✓ Complete (in its row, the Do now card and Running now). Only Complete marks it done and crosses it out. Stop ends the session and records when it started and stopped; the plan stays in its window as In progress, and a short sheet asks why it stopped, what is next and when it should be complete (chips: in 1 hour, tonight, tomorrow 09:00, or a day and time). Every answer is optional; "Later" leaves "⏸ Stopped 15:40, not complete · add a note" on the plan until a note is saved. ▶ starts it again; every session is kept, the row shows "2 sessions · 50 min worked", and the plan sheet has a work log of each start, stop and note. A completion time on the plan's own day becomes its finish time.
- **Why:** owner bug report 2026-12-15 (clocking out crossed a plan out as done; stopped plans must only record start and stop and remind for notes)
- **Scenarios:** Stop a plan without completing it and leave a note; Complete a plan to cross it out, and resume a stopped one
- **Touches:** packages/domain (plan.ts, focus.ts), apps/web (views/StopNote, views/Windows, views/PlanParts, styles.css), tests
- **Decision:** ADR-0019 amendment 22

## Slice 64: Windows over several days
- **Delivers:** The window sheet has "One day / Several days". Several days asks for a first and last day as well as start and end times (e.g. Mar 10 09:00 to Mar 15 18:00) and saves a span window that keeps those times. Every day it covers shows a banner above that day's windows ("Day 3 of 6", its name, range and plans done) that opens the same sheet; Plan ahead shows it on each of its days, and Coming up lists it on its first day ("Hyrox Glasgow · 6 days · 2 plans"). Its plans keep their own days. A span can be switched back to one day. Week, month and year windows are unchanged, and a span is still kept out of timed roll-over, load, clock-in and scores.
- **Why:** owner request 2026-12-16 (plan a trip as one window with a start and end date, like times; mock-up approved)
- **Scenarios:** Plan a window over several days with times; Each day of a several-day window shows it
- **Touches:** packages/domain (focus.ts, ahead.ts), apps/web (views/Windows, views/PlanAhead, views/SpanBanner, views/Focus, styles.css), tests
- **Decision:** ADR-0019 amendment 24

## Slice 65: Pick days from the calendar
- **Delivers:** Year, Month and Week have ‹ › to move to the previous or next period, with no year limit, and a "This year/month/week" chip to come back. "+ Window" now asks you to tap the first and last month (Year), day (Month, or a week number for the whole week) or day (Week); a bar shows the range ("Wed, Mar 10 – Mon, Mar 15 · 6 days") with Make window, Clear and "Whole <period>". Make window opens the window sheet with the days filled in, Whole days or Set times, and plans that can be added with their own day. Days covered by a several-day window are underlined on Month and Week, and the Year names them on their months. Past and future periods say "ended" or "starts in N days". Normal taps still open the period. A Calendar button in Windows and in Plan ahead opens it, with Week, Month and Year tabs; from Plan ahead it is ready to pick, and a range can cross months and years.
- **Why:** owner feedback 2026-12-16 (making a trip from the day view was too long; the year was stuck on 2026; journey mock-up approved)
- **Scenarios:** Move between years, months and weeks; Make a window by tapping its first and last day
- **Touches:** apps/web (views/Focus, views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 25

## Slice 66: A window's days: tasks and budget on each day
- **Delivers:** A new window (made with New window from slice 67) asks only for a name, the days, where (optional) and whether it has a budget. It opens as one page that lists every day it covers; each day has its own tasks (tick them off) and, with a budget, its own costs (what for, amount, kind). Things for no one day sit under Whole window. The top shows tasks done, the budget total and the day ("in 84 days", "day 3 of 6", "ended"). The day banner, the calendar's window list and Plan ahead open this page; Edit opens the existing window sheet.
- **Why:** owner feedback 2026-12-16 (select several days as one window, each day with its tasks and budget; end-to-end design approved)
- **Scenarios:** Create a window from the calendar and plan each day; Each day of the window keeps its own tasks and costs
- **Touches:** packages/domain (budget.ts, windows.ts), apps/web (views/WindowPage, views/Focus, views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 26

## Slice 67: New window: year and month, start day, how long
- **Delivers:** "📅 New window" (in Windows, Plan ahead and + Window on Year, Month and Week) opens one flow: a row of years (any year) and all twelve months by name, each with how many several-day windows it has; the chosen month's days to tap the start day; then Hours, Days, Weeks or Months with − and + (and a start time for hours), showing exactly when it ends ("Wed, Mar 10 → Tue, Mar 23 · 2 weeks · 14 days"), a name, where and a budget. Up to 24 hours is an ordinary window on that day; longer opens the window's page of days. Tapping a first and last day (slice 65) is replaced by this flow.
- **Why:** owner feedback 2026-12-16 (pick a month from a list for a year, then how many hours, days or weeks; flow approved)
- **Scenarios:** Pick the year and month, the start day and how long; A window of hours
- **Touches:** packages/domain (newwindow.ts), apps/web (views/NewWindow, views/Focus, views/Windows, views/PlanAhead, styles.css), tests
- **Decision:** ADR-0019 amendment 27

## Slice 68: Change a window ahead at any time; one Plan ahead entry
- **Delivers:** On a window's page, tap a task to change its words or move it to another day (or the whole window), or delete it; tap a cost to change what it is for, the amount, the kind or the day, or delete it; Delete window (after a yes) removes the window with its tasks and costs. Plan ahead and New window are one entry, Plan ahead: + New window first, then every window still ahead (soonest first, with its days, tasks done and budget; tap to open and change it), then plan a day ahead, free times, quick add and Coming up.
- **Why:** owner feedback 2026-12-16 (update a future window's tasks and costs any time; one entry for everything ahead instead of two)
- **Scenarios:** Change a window ahead's tasks and costs at any time; Delete a window ahead; Plan ahead has New window and every window ahead
- **Touches:** packages/domain (budget.ts, ahead.ts), apps/web (views/WindowPage, views/PlanAhead, views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 28

## Slice 69: A plan with no window: move, edit or delete it
- **Delivers:** Tapping a plan under "No window yet" opens a sheet with Move, Edit and Delete at the top (Delete asks once), then the windows and free times to put it in. A day ahead no longer lists plans dated for a later day than today (a plan for tomorrow does not show on the days after it as "from …"); today's unfinished plans still show ahead because they roll forward.
- **Why:** owner testing 2026-12-16 (a plan added to the wrong day could not be moved or removed)
- **Scenarios:** A plan with no window can be moved, edited or deleted
- **Touches:** apps/web (views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 29

## Slice 70: The budget tab and Approve
- **Delivers:** A window with a budget has Days and Budget tabs. Budget shows each kind (Event, Flights, Stay, Food & living, Local travel, Other) with Plan, Spent and Left, and the total; estimates are yellow until approved. Add a cost there (any day or the whole window) and tick "Already paid" for money spent; paid lines count as Spent, not Plan. "Approve · add $X to Forecast" puts what is left of each kind into the Forecast once, on the first day it is planned; Undo takes it out.
- **Why:** owner request 2026-12-16 (end-to-end design approved)
- **Scenarios:** Plan, spent and left for each line of the budget; Approve adds what is left to the Forecast
- **Touches:** packages/domain (budget.ts), apps/web (views/WindowPage, derive.ts, styles.css), tests
- **Decision:** ADR-0019 amendment 30

## Slice 71: Upload costs and the template
- **Delivers:** "Upload costs" on Compass (Window costs card) and in a window's Budget tab ("Upload what you spent"). A bank CSV (date, description, amount; minus is money out, money in is skipped; day-first dates when any day is over 12) or the NORTH template (date, description, amount, window, day, kind; "Download template"). Each cost goes to its window as Spent: by the window column, else by its date falling in exactly one window with a budget; the kind comes from the words (easyJet → Flights, TESCO → Food & living). Costs with no window wait for you to pick one or "Not a window cost"; rows already added, or twice in the file, are skipped; bad rows (no date, markup) say why. Nothing is saved until "Add N costs".
- **Why:** owner request 2026-12-16 (end-to-end design approved)
- **Scenarios:** Upload the template and bank costs to their windows; Costs with no window wait, and duplicates are skipped
- **Touches:** packages/domain (costupload.ts, budget.ts), apps/web (views/UploadCosts, views/WindowPage, views/Windows, views/Today, styles.css), tests
- **Decision:** ADR-0019 amendment 31

## Slice 72: Ask Claude for prices
- **Delivers:** "🔎 Ask Claude for prices" in a window's Budget tab. It shows exactly what will be shared (place, dates, nights, people, travelling from, what is already planned or paid, which kinds need prices; never balances, accounts or other windows), copies it and opens Claude, which looks up prices on the web. The owner pastes Claude's reply; every "COST | kind | what | amount | day | source" line becomes a yellow estimate with its source site, and bad lines say why. Approve (slice 70) makes them the owner's numbers.
- **Why:** owner request 2026-12-16 (Claude/Perplexity-style price research; end-to-end design approved)
- **Scenarios:** Ask Claude with a brief that shares only the trip; Claude's reply lands as estimates until approved
- **Touches:** packages/domain (askclaude.ts), apps/web (views/AskClaude, views/WindowPage, styles.css), tests
- **Decision:** ADR-0019 amendment 32

## Slice 73: Velocity and Compass
- **Delivers:** Every window over several days has a Velocity tab: the plan dashed (each task by its day, each cost on its day) against tasks done and money spent up to today (solid), with one sentence: "Behind by 1 task, $537 under plan so far. Do "Check in" next." or "Starts in 7 days…". Compass lists every window still ahead with On track / Behind / Ahead or "in N days", tasks done, money spent of planned and the next task; it flags budgets to approve and keeps Upload costs. Tapping a window opens its page.
- **Why:** owner request 2026-12-16 (end-to-end design approved)
- **Scenarios:** Velocity shows the plan against what is done and spent; Compass lists every window with its velocity and money
- **Touches:** packages/domain (velocity.ts), apps/web (views/WindowPage, views/Today, views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 33

## Slice 74: Schengen days in a window
- **Delivers:** A Schengen tab on every window over several days. "Where" says the country (Glasgow, United Kingdom → outside; Barcelona, Spain → in; the owner can correct it). With every other stay NORTH knows (trips, presence, other windows) the 90-in-180 rule shows the days free on its first day, what it uses, what is left on its last day, the Schengen stays in the 180 days up to it, and "Over 90 days on …" when it would break the rule. Planning aid, not legal advice.
- **Why:** owner request 2026-12-16 (end-to-end design approved)
- **Scenarios:** Schengen days for a window from where it is; A window that would go over 90 days is flagged
- **Touches:** packages/domain (windowschengen.ts, windows.ts), apps/web (views/WindowPage, views/Windows, styles.css), tests
- **Decision:** ADR-0019 amendment 34

## Slice 75: The on-phone assistant
- **Delivers:** An open-source model (Qwen2.5 0.5B Instruct, Apache-2.0, about 0.9 GB downloaded once) that runs inside NORTH on the phone's GPU with no internet use. Off by default; NORTH asks before turning it on and it turns off after 10 idle minutes. In Upload costs it suggests a window and kind for costs NORTH could not place (marked ✨, the owner confirms); in Ask Claude it reads a reply that has no COST lines, and its lines go through the same checks. The Budget tab shows checks computed by NORTH, not the model: lines listed twice, kinds spent over plan, lines outside the window's days. Workspace has an On-phone assistant card (on/off, when to offer it) and the status strip shows it.
- **Why:** owner request 2026-12-16 (end-to-end design approved)
- **Scenarios:** The assistant asks first and turns off when idle; Sort uploaded costs with the on-phone assistant; Text in files cannot steer the assistant; Read a free-form reply with the on-phone assistant; Budget checks are computed by NORTH
- **Touches:** packages/ai (assistant.ts), packages/domain (budgetchecks.ts, askclaude.ts), apps/web (assistant/Assistant.tsx, views/UploadCosts, views/AskClaude, views/WindowPage, views/Workspace, App, main, styles.css), vercel.json (CSP), tests
- **Decision:** ADR-0019 amendment 35

## Slice 76: The assistant's data
- **Delivers:** Workspace → On-phone assistant → "What it kept": a note of each job (when, sorted costs or read a reply, where, how many suggestions; never the bank rows or reply text), kept on this phone only (default) or also on the owner's private server (MongoDB) once linked. Review the notes, save a .md copy through the share sheet (Drive, Files, Notes) or as a download, wipe with a receipt (offered the .md copy first), and bring notes back from a .md copy. Notes never go into device sync; choosing phone only deletes the server's copy.
- **Why:** owner feedback 2026-12-16 (end-to-end design approved)
- **Scenarios:** Notes stay on the phone unless I choose my server; Save a .md copy, wipe with a receipt and bring the notes back; A damaged or edited .md is refused
- **Touches:** packages/domain (assistantlog.ts), packages/storage (devicesync.ts), packages/test-fixtures, apps/web (assistant/Assistant.tsx, sync.ts, store.tsx, views/UploadCosts, views/AskClaude, styles.css), tests
- **Decision:** ADR-0019 amendment 36

## Slice 77: Action items on plans and windows
- **Delivers:** Every plan and window can hold action items: points to bring up, ideas and next steps, as a checklist. Add one or paste a list (one per line), tick, tap to edit, ✕ to remove. In a plan's sheet they sit under its text, and "Turn these lines into action items" converts existing notes (bullets, numbers and [x] understood). Quick view without opening the editor: 📝 on a plan row, the Do now card lists the open items of the plan you are doing, 📝 on each window, and on a window ahead. Reminders gets the open items; Calendar gets them all. Timeline shows them.
- **Why:** owner request 2026-12-17
- **Scenarios:** Add action items to a plan and see them while doing it; Turn notes into action items; Action items on a window ahead; Action items on a window
- **Touches:** packages/domain (actions.ts, plan.ts, windows.ts), apps/web (components/ActionItems.tsx, views/PlanParts, views/Windows, views/WindowPage, views/Timeline, styles.css), tests
- **Decision:** ADR-0019 amendment 38

## Slice 78: In-app tips
- **Delivers:** Short 💡 tips where a choice or a number needs explaining, each with "Got it" (hidden on this device) and Workspace → Data & privacy → "Show tips again". Budget tab: which help to use (Ask Claude finds prices online; the 📱 on-phone assistant sorts uploaded costs or a pasted reply offline; Check these is NORTH's rules, no AI). Upload costs and Ask Claude say the same from their side. The On-phone assistant card says what it can see (only what is uploaded or pasted in Budget, not Compass, plans or saved costs) and where to turn it on. Workspace's "AI assistant" card is renamed "Ask NORTH" with a tip, so it is not confused with the 📱 assistant. (The velocity and time-as-currency tip is replaced by slice 79.)
- **Why:** owner feedback 2026-12-17 ("the app is lacking hints for users")
- **Scenarios:** Tips say which AI help to use (the boxes, "Got it" and "Show tips again" are replaced by slice 82)
- **Touches:** apps/web (components/Tip.tsx, views/WindowPage, views/UploadCosts, views/AskClaude, views/Focus, views/Workspace, assistant/Assistant.tsx, styles.css), tests
- **Decision:** ADR-0019 amendment 39

## Slice 79: Velocity and time as currency side by side
- **Delivers:** One card, "💡 Velocity vs time as currency", on a window's Velocity tab and on Timeline. Two columns side by side: what each counts (tasks, each 1, and money for one window; planned minutes across all windows), the question it answers (on track for this trip or event?; using my time well?) and its number now. On the Velocity tab: this window's status, tasks and money, and its plans' minutes earned of planned. On Timeline: the trip and event windows counted by status, and the story's headline. The column for the page you are on is outlined. The heading folds the card, remembered on this device. Velocity does not change what it counts.
- **Why:** owner feedback 2026-12-17 ("present them side by side with summarization"; no minutes in velocity)
- **Scenarios:** Velocity and time as currency side by side
- **Touches:** packages/domain (velocity.ts), apps/web (components/Measures.tsx, views/WindowPage, views/Focus, styles.css), tests
- **Decision:** ADR-0019 amendment 40

## Slice 80: Compass money story (design option 1)
- **Delivers:** At the top of Compass, "The story of <year>" (this year or next; in December next year first): "You keep $X, about $Y a day" (or how much more goes out), income against spending bars, and **Needs you** (checking under its reserve, one-off costs due within 30 days, a funding gap). **Income:** an Hour/Day/Week/Month/Year switch (remembered on this device) with the total and each stream; **Streams ›** shows every rate per stream and in total, sets each stream's type (W-2, C2C, 1099, Business, Side hustle, Rental, Other) and adds a stream (amount per hour, week, 2 weeks, month, year or project; after tax, or before tax with a % set aside), which adds its income rule so Forecast counts it too. **Spending, most to least** in classes (Day-to-day, Trips & events, Rent & home, Car, Insurance, Phone & data, Subscriptions, Taxes, Other) under Most (a sixth or more), Medium (3% or more) and Least; tapping a class or **All ›** opens the sheet for the year, past (this year so far), now (the rest of this month) and next (next year), each class opening to what makes it up (trips grouped by trip) and maybe items kept apart. **Past · now · next** tiles, the next two trips or events with their cost, and cash & checking, cards owed and net liquid. **Not counted yet** asks for daily living per day and offers Add rent when either is missing, since imported files often lack them.
- **Why:** owner chose design option 1 on 2026-12-17 ("Income vs Liabilities view… tell the story quickly… drill into them")
- **Scenarios:** The money story says what you keep this year; Income streams show their type and every rate; Spending past, now and next
- **Touches:** packages/domain (moneystory.ts), packages/storage (vault.ts, devicesync.ts, archive.ts), packages/test-fixtures (Workspace.incomeStreams), apps/web (components/MoneyStory.tsx, views/Today, derive.ts, store.tsx, sync.ts, styles.css), tests
- **Decision:** ADR-0019 amendment 41

## Slice 81: Costs on plans (Eat, Work…), shown in windows, Timeline and Compass
- **Delivers:** Every plan can carry costs: what it cost (Spent) or will cost (Planned), with a kind guessed from the plan (Eat → Food, Work → Work, Gym → Health) and changeable. Add them from the **$** button on each plan row in a window (it shows "+$" until there is a cost, then the amount) or from the plan's sheet (💵 Cost). A planned line can be marked Spent ✓. Each window shows its plans' costs in its footer (since slice 83: **💵 $X spent + $Y planned = $Z**); tap it for each plan and the total. Timeline shows **Money · plan costs** beside time as currency for the day, week or month, and each chapter shows its costs. A trip or event window shows what was spent on plans on its days. Compass counts plan costs once: in Day-to-day as "Plans · <name>" (part of daily living on a day, not on top of it), in Trips & events on a trip window's days, and not again when that window's approved budget already counts the trip.
- **Why:** owner feedback 2026-12-17 ("why can't I associate a cost with Eat or Work"; "windows show associated costs")
- **Scenarios:** Add a cost to a plan in a window; Plan costs add up on Timeline and in Compass
- **Touches:** packages/domain (plancosts.ts, plan.ts, moneystory.ts), apps/web (components/PlanCosts.tsx, views/Windows, views/PlanParts, views/Focus, views/WindowPage, derive.ts, styles.css), tests
- **Decision:** ADR-0019 amendment 42

## Slice 82: Hints as ⓘ markers
- **Delivers:** Hints no longer take room. Each is a small ⓘ marker beside what it explains, some with a short question ("Which help to use?"). Tapping it opens the hint in a bubble over the page that follows the marker as you scroll; tapping the marker again, anywhere else, or Escape closes it (Escape closes the hint before the sheet under it). Markers: Budget tab, Upload costs, Ask Claude, the Ask NORTH and 📱 On-phone assistant headings, and Compass's story (what it counts) and spending tiers. "Got it" and "Show tips again" are gone, as nothing is shown until asked.
- **Why:** owner feedback 2026-12-17 ("an indicator… if you click this there will be a hint")
- **Scenarios:** Hints open only when tapped
- **Touches:** apps/web (components/Tip.tsx, views/WindowPage, views/UploadCosts, views/AskClaude, views/Workspace, assistant/Assistant.tsx, components/MoneyStory.tsx, styles.css), tests
- **Decision:** ADR-0019 amendment 43

## Slice 83: Cost lines add up; fix a line's amount and Spent / Planned
- **Delivers:** Every cost line on a plan is its own cost. A plan's cost is what is spent plus what is still planned, shown as **$4 spent + $25 planned = $29** on the plan, its window and Timeline; the row's $ shows the total, and Compass counts both (it used to drop planned lines once anything was spent). **Spent ✓** on a planned line asks what it really cost, starting from the planned amount. Tapping any line opens it to change the amount or switch Spent / Planned. The add button says what the new line will be ("Add spent cost" / "Add planned cost").
- **Why:** owner bug 2026-12-18 (a planned meal and a spent taxi on one plan read "$4.06 spent of $25.00"; "when I label spent or planned that doesn't actually get assigned the amount")
- **Root cause:** slice 81 treated a plan's planned lines as its budget and its spent lines as spending against it, but lines are separate costs, nothing links them, so the sum compared unrelated amounts and totals kept only the spent part. Spent ✓ changed the label without asking the amount, and a line could not be fixed after adding it.
- **Scenarios:** Each cost line adds to the plan's total; Mark a planned cost spent with what it really cost
- **Touches:** packages/domain (plancosts.ts, moneystory.ts), apps/web (components/PlanCosts.tsx, views/Windows, views/WindowPage, styles.css), tests (plans81 updated, plans83 new)
- **Decision:** ADR-0019 amendment 44

## Slice 84: Email my windows
- **Delivers:** **✉ Email windows** on Plan → Windows (and **✉ Email this window** on a window) opens one sheet: pick This window, Today, 7 days or 30 days; see exactly what is sent (To, subject such as "NORTH windows · Wed 3 Mar – Tue 9 Mar", and the body: each day, each window with its time and d/n done, its plans in priority order with status, open action items, and the window's own open actions). Plan costs stay out unless **Include plan costs** is ticked. A **restore file** (`north-windows-<date>.north`) is attached, locked on the device with a password of 10+ characters you choose (remembered on this device if you like); the server and the email service only see the locked file. **Send to <address>** sends it from NORTH's server through Resend; **Send with my Mail app** uses the phone's share sheet or a download and a mail draft. No windows in the range: nothing to send. **Workspace → Email** sets the one address NORTH emails: it sends a confirmation link, and only a confirmed address gets email; at most 10 emails a day; every email has a one-tap Stop link (List-Unsubscribe). `EMAIL_FROM` sets the sender once a domain is verified.
- **Why:** owner request 2026-12-18 ("Email Windows… sent directly to my Gmail… realistic for all types of end users")
- **Scenarios:** Email my windows for the next 7 days to my confirmed address; The email lists plans in priority order with status and open action items; Plan costs stay out of the email unless I include them; No windows in the range means nothing to send; The emailed restore file is locked and restores today; NORTH only emails an address I confirmed, at most 10 a day; Email that cannot go out says why in one line
- **Touches:** packages/domain (emailwindows.ts), packages/test-fixtures (CloudLink.emailPass), api/_lib (email.js, core.js), apps/web (components/EmailWindows.tsx, views/Windows, views/WindowPage, views/Workspace, public/email-page.css, styles.css), tests
- **Later (public launch):** pause sending to an address that bounces or marks spam (Resend webhooks); a verified sending domain so any address can be confirmed (until then Resend's test sender only delivers to the Resend sign-up address).
- **Decision:** ADR-0019 amendment 45

## Slice 85: Restore windows from an emailed file
- **Delivers:** **Workspace → Data & privacy → Restore windows from an email** (and **Restore windows from an email** on the empty start screen of a new or wiped device). Enter the password chosen when sending (remembered if this device sent it), pick the attached `north-windows-<date>.north`, and see **Before anything changes**: the file, when it was sent, "checked, not changed since", and how many windows and plans it adds and how many windows are already here, each listed as Add or Already here. **Add what's missing** is the main button and never changes a window or plan already here; a plan added to a window already here joins it. **Replace with the emailed version…** asks first and puts the windows and plans in the file back as emailed; nothing outside the file changes. **Undo** puts windows and plans back as they were. The same file twice says "Everything in this file is already here". A wrong password or a file changed after it was sent, another app's file, a newer NORTH's file or a full backup changes nothing and says why in one line. Only windows and plans change: Compass, Forecast and settings never do. The full-backup Restore now refuses an emailed windows file, which before this slice could have replaced the whole workspace with only windows and plans.
- **Why:** owner request 2026-12-18 ("use emailed windows as reupload"), PBI 2
- **Scenarios:** Restore every window and plan from an emailed file into an empty workspace; The preview counts what will be added and what is already here; Restoring the same file twice adds nothing; A changed, foreign or newer file changes nothing and says why; Replace with the emailed version, then Undo; Plan costs come back with their plans; Restore never touches Compass, Forecast or settings
- **Touches:** packages/domain (emailrestore.ts, emailwindows.ts footer), packages/storage (archive.ts: newer-format reason), apps/web (components/EmailRestore.tsx, views/Workspace, views/Today, styles.css), tests
- **Decision:** ADR-0019 amendment 46

## Slice 86: Ask after a window change, and schedule emails
- **Delivers:** After I change a window (time, title or plans) and leave it, or after 2 quiet minutes, a bar asks "<window> updated. Email yourself a copy?" with **Now**, **Later** and **Not now**. It asks once per burst of changes, never after every edit, and a bulk change across more than 2 windows does not ask. **Now** opens the email for that window. **Later** offers In 1 hour, Tonight (21:00, until 20:45), Tomorrow (07:00) or Pick a time, and what to send: This window, That day or Next 7 days. **Workspace → Scheduled emails** lists what is coming up in the next 6 days with Change and Cancel, holds repeating routines (every day or a weekday, at a time, that day or the next 7 days) and the Ask after changes toggle; **Don't ask after changes again** on the Later sheet turns the bar off. NORTH prepares each scheduled email while it is open (plans as of the last time NORTH was open), with the file locked by the saved password, and the server sends it at its time without ever unlocking it. A scheduled email that could not be sent shows "1 scheduled email is waiting" with Send now and Dismiss, and why.
- **Why:** owner request 2026-12-18 ("schedule emails"), PBI 3
- **Scenarios:** After I change a window NORTH asks once, not after every change; Now opens the email for that window; Later offers In 1 hour, Tonight and Tomorrow; A Later email is listed and sent at its time with the latest plans; A daily routine emails every day until cancelled; A scheduled email carries the locked file and the server never unlocks it; A scheduled email NORTH could not send waits for me; Don't ask again stops the bar, and the setting turns it back on
- **Touches:** packages/domain (emailschedule.ts), packages/test-fixtures (CloudLink.emailPlan), api/_lib (email.js: email/schedule, email/fire, status; core.js route), apps/web (components/EmailFollowUp.tsx, components/EmailWindows.tsx, App.tsx, views/Windows, views/Workspace, styles.css), tests
- **Decision:** ADR-0019 amendment 47

## Slice 87: Confirm my email with a code when the link cannot be tapped
- **Delivers:** The confirmation email now carries a 6-digit code as well as the **Confirm my email** button. While NORTH waits, **Workspace → Email** shows "Link does nothing? Type the 6-digit code from the email", a **Confirm** button and a Spam hint. A wrong code says how many tries are left, and five wrong codes end that link and code. Coming back to NORTH after tapping the link shows the address confirmed without tapping Check.
- **Why:** owner bug 2026-12-19: "the Confirm my email button in the confirmation email does nothing". Root cause: the email is sent from Resend's shared test sender (`onboarding@resend.dev`), so Gmail files it in Spam or marks it untrusted, and Gmail turns off every link there, so the button cannot be tapped. The server link itself works (checked live). Confirming used to depend only on that link.
- **Scenarios:** A confirmation code works when the link in the email cannot be tapped; A wrong code is refused, and five wrong codes end it; Coming back to NORTH after tapping the link shows the address confirmed
- **Touches:** api/_lib (email.js: code in email/start, email/verify; core.js route), apps/web (components/EmailWindows.tsx, styles.css), tests
- **Decision:** ADR-0019 amendment 48

## Slice 88: Email the past 7 or 30 days, not only the days ahead
- **Delivers:** The Email windows sheet offers **Today**, **Past 7 days**, **Next 7 days**, **Past 30 days** and **Next 30 days** (plus **Window** from a window). It opens on Past 7 days, which ends today. The summary line shows the exact dates before sending. Scheduled emails keep "Next 7 days".
- **Why:** owner bug 2026-12-19: on 19 Dec, picking **7 days** sent only 19 Dec; the windows of 17 and 18 Dec were left out. Root cause: `emailSelection` counted "7 days" and "30 days" forward from today (today to today + 6), so no day before today could ever be picked, and the label "7 days" did not say which way it counted.
- **Scenarios:** Emailing the past 7 days includes the days before today; Next 7 days and scheduled emails still look ahead
- **Touches:** packages/domain (emailwindows.ts), apps/web (components/EmailWindows.tsx, styles.css), tests
- **Decision:** ADR-0019 amendment 49

## Slice 89: Velocity vs time as currency as compact rows with ⓘ hints
- **Delivers:** On Timeline and a window's Velocity tab, Velocity and Time as currency are two compact rows: the name, an ⓘ marker, what it covers and its number now. What each counts and the question it answers open from the ⓘ marker in a bubble, like every other hint. Rows stack on a phone and sit side by side when there is room. The 💡 box and its fold are gone.
- **Why:** owner bug 2026-12-19: the way the Velocity vs time as currency hint is displayed and reached. Root cause: slice 82 turned every hint into an ⓘ marker, but the slice 79 card was never moved to that pattern. It stayed a 💡 box, open by default, mixing help text with the live numbers in two fixed columns that wrap every few words on a phone.
- **Scenarios:** Velocity and time as currency show their numbers with the explanation behind a hint marker; Tapping a measure's hint marker opens its explanation and tapping away closes it
- **Touches:** apps/web (components/Measures.tsx, views/Focus.tsx, views/WindowPage.tsx, styles.css), tests (slice 79 test follows the new layout)
- **Decision:** ADR-0019 amendment 50

## Slice 90: Settings tab
- **Delivers:** A sixth tab, **Settings** (gear icon), holds everything the rest of NORTH uses: Email, Scheduled emails, Sync, devices and Claude (the NORTH key, add a device, phone alerts, the Claude connector), **Keys and connections** (which features use the NORTH key and whether each is ready, never the key itself), Notifications, the On-phone assistant, Data & privacy (restore windows from an email, backup and restore, wipe this device) and Appearance and about (theme, NORTH version). A row of section chips at the top jumps to each one. The private server and sync conflicts cards move there too. Workspace keeps only the records: transactions, commitments, trips, accounts, presence, modules, import and reconcile, and the Ask box. Every "Set up email", "Restore a backup", "Restore windows from an email" and "Set up in Settings" link opens Settings at the right section.
- **Why:** owner bug 2026-12-19 (bug 3): app-wide settings (email, scheduled emails, keys, syncing) were mixed in with the records at the bottom of Workspace. Root cause: each feature since slice 33 added its setup card to Workspace's data row, so Workspace grew into both the record keeper and the settings page.
- **Scenarios:** Settings holds email, scheduled emails, sync, keys, notifications, assistant, data and appearance; A key entered once in Settings is used by email and scheduled emails; Setting up email from a window opens Settings at the email section
- **Touches:** apps/web (views/Settings.tsx, views/Workspace.tsx, App.tsx, route.ts, views/Today.tsx, views/Windows.tsx, components/Cloud.tsx, EmailWindows.tsx, EmailFollowUp.tsx, SyncPrompt.tsx, PlanReminders.tsx, styles.css), tests (earlier tests open Settings instead of Workspace for setup cards)
- **Decision:** ADR-0019 amendment 51

## Slice 91: Notice a city in another time zone and use its time
- **Delivers:** When a window or a plan names a city whose clock differs from this device's (for example "Dinner in Rome" on a phone set to New York), NORTH says so: "Rome is 6 h ahead of you. Use Rome time for this window?" with **Use Rome time**, **Keep my time** and **Not a place**. The question shows in the window editor and the plan editor, and opening **Plan → Windows** shows it for the first window or plan from today on that needs it. Using the city's time reads the times given as that city's clock; the window then shows both clocks ("Rome 19:00–20:00 · your 13:00–14:00"), its time fields say "(Rome)", and its alerts, reminders and scheduled emails fire at the right moment because the times are still stored in the device's clock. Plans in that window follow its time unless they name their own city. **Use my time** undoes it. Keep my time or Not a place stays quiet for that item. A city in the same zone never asks. The city list is built in, so nothing is sent anywhere, and it works offline.
- **Why:** owner request 2026-12-19 (Task 2 in ADO/tasks-2026-12-19.md): windows and plans tied to a city in another time zone should be noticed automatically, flagged, and given the right time zone.
- **Scenarios:** A window naming a city in another time zone asks and uses that city's time; Keep my time stays quiet, and a city in my own time zone never asks; Opening Windows notices a plan naming a city in another time zone
- **Touches:** packages/domain (timezones.ts, windows.ts, plan.ts), apps/web (components/TimeZone.tsx, views/Windows.tsx, views/PlanParts.tsx, styles.css), tests
- **Decision:** ADR-0019 amendment 52

## Slice 92: Goals and habits with the 1% rule
- **Delivers:** Goals gets a **1% a day** card. A goal (for example "Learn quantum computing" by Aug 31, 180 h) or a short-term label (for example "Mother's housing") has a target effort, set by hand or from Claude. Each day it should move at least 1% of that target forward, counted only from finished plans linked to it (or, for a label, plans with that category). Each row shows today's minutes against the 1% floor with met ✓, the pace needed to finish by the deadline beside it (with a note when that is more than 1%), done so far, the streak and the status (on pace, ahead, behind, past the deadline); Day, Week (7%), Month (30%) and Year views. **Ask Claude for a target** writes a copy-ready message holding only the goal's name, dates and hours; the owner pastes Claude's `NORTH-TARGET v1` reply back, sees a preview and approves it; a broken or edited reply is refused with the reason and nothing changes. Approved first plans are added for today, linked to the goal. Past the deadline: Extend a week, Re-plan or Close. A label can become a goal and keeps its done minutes. Habits (repeating plans) aim 1% better than last week. Plan → Windows shows a **Goals today** strip under the date crumbs: goals still due today first, the rest folded behind "+N more"; one tap on **+** adds a linked plan for today sized to the 1% (or the pace, when more is needed). The plan editor has **Counts toward** to link any plan. Money goals and the forecast are unchanged.
- **Why:** owner request 2026-12-19 (Task 4 in ADO/tasks-2026-12-19.md): combine goals and habits with the 1% rule and keep them in view in Plan mode; decisions 2026-12-20: 1% of the target effort, met on the 1% floor with pace shown, habits 1% better than last week, the strip shows today's goals with the rest folded.
- **Scenarios:** A goal shows the 1% to move today, and only a finished plan counts; Claude sets a goal's target from a pasted reply, and a bad paste changes nothing; A short-term label counts its plans and can become a goal
- **Touches:** packages/domain (onepercent.ts, goals.ts, plan.ts), apps/web (components/OnePercent.tsx, views/Goals.tsx, views/Windows.tsx, views/PlanParts.tsx, views/Today.tsx, answer.ts, App.tsx, styles.css), tests
- **Decision:** ADR-0019 amendment 53

## Slice 93: Retire the Workspace tab; Compass becomes the money hub
- **Delivers:** the Workspace tab is gone. Compass holds one **Money** section with a count line, an **Add income or expense** button (one tap opens Quick add) and tabs **Transactions**, **Commitments**, **Accounts** and **Import** (one Tab stop; arrow keys, Home and End move between them; 2×2 on a phone). Transactions shows the list, Show all, Delete and the trip-cost check; Import shows the import center and the import-complete summary. Compass leads with 4 key numbers (net liquidity, forecast savings, daily spend, Schengen days); checking, cash, card debt and projected liquidity fold under **More numbers**. Ask NORTH and custom modules sit under Money on Compass. Trips and past Schengen stays move to **Plan → Trips**. Every link that went to Workspace (get started, review trip costs, add rent, search results, pinned modules, quick actions) opens the right Money tab or Plan → Trips; an old `#/workspace` link opens Money on Compass. Rename the workspace moves to Settings → Data and privacy. No records, storage or sync change.
- **Why:** owner request 2026-12-19 (Task 1 in ADO/tasks-2026-12-19.md): retire the Workspace tab safely, keep adding income and expenses easy, make Compass professional and uncluttered with Plan mode central; decisions 2026-12-20: Compass is the money hub, key numbers first with the rest folded.
- **Scenarios:** Compass keeps every money record in one Money section and adds income or an expense in one tap; An old Workspace link opens Money on Compass; Trips and Schengen stays live in Plan, and search opens them there
- **Touches:** apps/web (views/Money.tsx (was views/Workspace.tsx), moneyNav.ts, views/Today.tsx, views/Plan.tsx, views/Settings.tsx, App.tsx, route.ts, components/overlays.tsx, components/MoneyStory.tsx, answer.ts, styles.css), tests (earlier tests open Compass → Money or Plan → Trips instead of Workspace)
- **Decision:** ADR-0019 amendment 54

## Slice 94: README with the full application know-how
- **Delivers:** the README opens with **How NORTH works**: a table of 12 topics (Data, Windows and plans, Goals and habits, Money and forecast, Trips and Schengen, Email, Sync and devices, Keys, Notifications, Assistant, Backup and restore, Wipe and delete), each linking to its own section with a Mermaid flow diagram and a table of what is stored, where it is read, what uses it and how to remove it. **Data** opens the data lifecycle (store → read → use → sync → back up → delete) with the code file and the `docs/data-flow.md` section for each step. A **Screens** table lists Compass (with Money), Goals and habits, Plan (Timeline, Windows, Trips), Forecast and Settings. A test fails when a README link points at a missing heading or file, when a topic loses its diagram or table, or when an example holds a real-looking address or key.
- **Why:** owner request 2026-12-19 (Task 3 in ADO/tasks-2026-12-19.md): full end-to-end know-how with tables of context, so tapping Data reaches the flow that explains how data is stored, read, used and removed; kept in step with Task 1 (slice 93).
- **Scenarios:** Every topic in the README's top table opens its own section; A README link to a missing heading or file fails the build; The README uses synthetic examples only
- **Touches:** README.md, tests/docs/readme94.test.ts
- **Decision:** ADR-0019 amendment 55

## Slice 95: Today at a glance and a daily spending limit
- **Delivers:** a **Today at a glance** card at the top of Plan → Windows (above Plan ahead) sums up the day: **Time** (minutes done of planned, how efficient the day is as a share, time banked and left) and **Money** (plan costs spent on the day, plus what is still planned). The owner sets a **daily spending limit** from the card: every day from a date on, or one day only; Remove limit takes it off. The money side shows what is left of the limit, turns amber with a heads-up when spent + planned would go over, and red with an alert when spending goes over; the phone gets one notification a day when today goes over (when notifications are on). The limit is one optional field (`dayBudget`) on the encrypted workspace, so nothing already stored changes or is lost, and it syncs and backs up like the rest.
- **Why:** owner request 2026-12-21 (ADO/tasks-2026-12-21.md, Tasks 1–3): costs on windows and plans showed only as separate totals; one summary up top for time and money, with a daily budget limit and an alert when the day goes over it.
- **Scenarios:** The day at a glance sums up time and money at the top of Windows; A daily spending limit warns before and alerts when the day goes over it; Setting a daily limit keeps every plan, window and cost already there
- **Touches:** packages/domain/src/daybudget.ts, apps/web/src/components/DaySummary.tsx, apps/web/src/views/Windows.tsx, apps/web/src/store.tsx, packages/test-fixtures/src/index.ts, apps/web/src/styles.css, tests/domain/daybudget95.test.ts, tests/e2e/summary95.e2e.test.ts
- **Decision:** ADR-0019 amendment 56

## Slice 96: Timeline shows whether the days kept to the daily limit
- **Delivers:** Timeline (Day, Week, Month) gets a **Daily spending limit** card under Money: **Saved $X** in green or **Overspent $X** in red (the limits minus what was spent over the days counted), how many days stayed within the limit, the streak of days kept in a row, and a square per day (green kept, red over). Days still to come are not counted; a period with no limit says so and where to set one.
- **Why:** owner request 2026-12-21 (ADO/tasks-2026-12-21.md, Task 4): the timeline stats show whether the daily budget limit was kept and how much was saved or not.
- **Scenarios:** Timeline shows whether each day kept to the daily limit and how much was saved or overspent
- **Touches:** packages/domain/src/daybudget.ts, apps/web/src/views/Focus.tsx, apps/web/src/styles.css, tests/domain/daybudget95.test.ts, tests/e2e/summary95.e2e.test.ts
- **Decision:** ADR-0019 amendment 57

## Slice 97: Settings shows how much is stored on this device and where
- **Delivers:** Settings → Data & privacy gets a **Storage on this device** card: the size of your encrypted data and the number of records, what the browser holds for NORTH in all (with the offline app) and how much it allows, the biggest kinds of data, the device (iPhone Home Screen, iPhone Safari, Android or computer), where the data lives (the browser database `north-vault` for this site), how it is locked (AES-256-GCM with your passphrase), what removes it, and whether the device may clear it when space runs very low, with **Protect my data from clean-up** to ask the browser not to.
- **Why:** owner request 2026-12-21 (ADO/tasks-2026-12-21.md, Task 6): an indicator of how much data is stored and where.
- **Scenarios:** Settings shows how much NORTH stores on this device and where
- **Touches:** packages/storage/src/vault.ts (`inspect`), packages/domain/src/mydata.ts, apps/web/src/components/MyData.tsx (`StorageCard`), apps/web/src/store.tsx, apps/web/src/views/Settings.tsx, apps/web/src/styles.css, tests/domain/mydata97.test.ts, tests/e2e/mydata97.e2e.test.ts
- **Decision:** ADR-0019 amendment 58

## Slice 98: Open my data: every record, readable and as stored
- **Delivers:** **Open my data** lists the data by kind with counts and sizes; a kind lists its records, and a record shows **Readable** (the decrypted fields, secrets such as keys and passwords hidden) or **As stored on this device** (the record id, version, IV and ciphertext exactly as the vault holds them). Read only.
- **Why:** owner request 2026-12-21 (Task 7): click through to where the data is and see it myself. A web app cannot open the phone's own storage folder, so the app shows the same records itself.
- **Scenarios:** Open my data shows each record readable and as it is stored
- **Touches:** packages/storage/src/vault.ts (`stored`), apps/web/src/components/MyData.tsx (`DataBrowser`), apps/web/src/store.tsx, tests/e2e/mydata97.e2e.test.ts
- **Decision:** ADR-0019 amendment 59

## Slice 99: Keep or remove records by date
- **Delivers:** **Keep or remove by date** picks the kinds (plans, windows, plan costs, transactions, goals and habits, Schengen stays, assistant notes) and a period (older than 1 year, 6 months, 30 days, or two dates), then **Remove what is in this period** or **Keep only this period**. A live preview counts what would go per kind with examples; records dated today or later stay unless that is ticked; links stay whole (a removed plan leaves its window, a removed window frees its plans); a warning names device sync when it is on, with a link to the encrypted backup; **Undo** puts everything back.
- **Why:** owner request 2026-12-21 (Task 8): pick and choose what to keep or remove for a given time period.
- **Scenarios:** Keep or remove records by date, with a preview, today kept safe and undo
- **Touches:** packages/domain/src/mydata.ts (`planClean`), apps/web/src/components/MyData.tsx (`CleanSheet`), apps/web/src/views/Money.tsx (backup anchor), tests/domain/mydata97.test.ts, tests/e2e/mydata97.e2e.test.ts
- **Decision:** ADR-0019 amendment 60

## Slice 100: The phone tab bar stays on the bottom edge
- **Delivers:** on the iPhone the bottom tab bar (and the + button) stay on the bottom edge of the screen while scrolling up and down. When the phone lays them out against a stale, shorter screen (seen after the keyboard closes), NORTH measures the gap and moves them back down. While typing or zoomed in nothing is moved.
- **Why:** owner bug report 2026-12-22 (ADO/tasks-2026-12-22.md, Bug 1): the tab bar floated mid-screen and moved with scrolling.
- **Scenarios:** The tab bar stays on the bottom edge while scrolling up and down; The tab bar goes back to the bottom edge when the phone lays it out too high
- **Touches:** apps/web/src/viewportPin.ts, apps/web/src/App.tsx, apps/web/src/styles.css, tests/domain/viewportpin100.test.ts, tests/e2e/tabbar100.e2e.test.ts
- **Decision:** ADR-0019 amendment 61

## Slice 101: Hints on the time bank and day slack
- **Delivers:** a small ⓘ marker beside "Your time bank today" and a "What is day slack?" ⓘ under the wallet tiles. Tapping one opens a bubble that says what it is for: the bank is time already earned to spend on yourself (and how it fills, carries and comes back); day slack is spare room left in today's windows, never saved or spent.
- **Why:** owner request 2026-12-24 (ADO/tasks-2026-12-24.md, Task 1): the two numbers were confused.
- **Scenarios:** Tap the hint to learn what the time bank and day slack are for
- **Touches:** apps/web/src/views/Currency.tsx, apps/web/src/styles.css, tests/e2e/rests102.e2e.test.ts
- **Decision:** ADR-0019 amendment 62

## Slice 102: Manage rests from the time bank
- **Delivers:** each rest made from the time bank (or a reward) has a "Change · postpone · remove" chip, and tapping the block opens the same sheet. In it: swap the activity (ideas or your own words), change the start and the minutes (up to what the bank holds), postpone by 15 min, 30 min or 1 h, swap times with another rest that day, or remove it. Removing a time-bank rest gives its minutes back to the bank; removing a reward keeps its minutes in the bank. A rest stays on its day and never runs past midnight.
- **Why:** owner request 2026-12-24 (ADO/tasks-2026-12-24.md, Task 2): rests from the bank could not be modified, dropped, postponed or swapped.
- **Scenarios:** Change, postpone, swap and remove a rest from the time bank
- **Touches:** packages/domain/src/currency.ts, apps/web/src/views/Currency.tsx, apps/web/src/views/Windows.tsx, apps/web/src/styles.css, tests/domain/rests102.test.ts, tests/e2e/rests102.e2e.test.ts
- **Decision:** ADR-0019 amendment 62

## Slice 103: On iPhone the page never scrolls under the tab bar
- **Delivers:** on iPhone and iPad NORTH is a screen-sized frame. The content scrolls inside it and the tab bar sits in the frame below the content, so it is no longer a fixed layer the phone can draw in the wrong place. Each tab opens at its top, the + button stays above the bar, and goal dragging scrolls the frame. Android phones and computers keep normal page scrolling.
- **Why:** owner bug report 2026-12-24 (ADO/tasks-2026-12-24.md, Bug 3): the tab bar still floated mid-screen and moved while scrolling after slice 100. The cause is an iOS 26 WebKit bug (301172): fixed and sticky elements are drawn out of place while the document scrolls, and the browser's own measurements do not show it, so slice 100's correction could not see it.
- **Scenarios:** On iPhone the content scrolls inside the screen and the tab bar is not a floating layer; Android phones and computers keep normal page scrolling
- **Touches:** apps/web/src/shell.ts, apps/web/src/main.tsx, apps/web/src/App.tsx, apps/web/src/route.ts, apps/web/src/styles.css, apps/web/src/views/Windows.tsx, apps/web/src/views/Goals.tsx, apps/web/src/components/ImportCenter.tsx, tests/domain/shell103.test.ts, tests/e2e/shell103.e2e.test.ts, tests/e2e/tabbar100.e2e.test.ts
- **Decision:** ADR-0019 amendment 63

## Slice 104: Release 1 safety net and tabs that never scroll
- **Delivers:**
  - **Rollback in one tap:** Release 1 ships beside the classic layout. "Use classic layout" is in ⋯ and More, and "Use the new layout" is in classic Settings. Per device, no data changes. A link ending in `?classic` forces classic. If the new layout ever crashes, NORTH switches to classic by itself.
  - **No data lost:** on the first unlock with Release 1, the vault keeps an exact encrypted copy of this device's records. Settings → Release 1 safety net shows it and restores it, and a restore can be undone.
  - **Tabs:** the phone bar has 5 fixed slots (Today, Timeline, Money, Trips, More). More holds Settings, Data, Goals and Forecast. The computer sidebar lists every tab. Header buttons are in one ⋯ menu, and the status chips sit behind the dot by the title (amber shows them inline).
  - **Interim mapping until slices 105–115:** Money opens Compass (the money hub) and Data opens Settings → Data & privacy.
- **Why:** owner approval of Release 1, 2026-12-24: "have a very quick rollback in place… make sure none of the existing data… are lost". PBI 22: tabs must not scroll sideways.
- **Scenarios:** Every tab is one tap away and nothing scrolls sideways; Go back to the classic layout in one tap without losing data; A classic link opens the classic layout; Restore the copy from before Release 1, then undo the restore
- **Touches:** packages/storage/src/vault.ts, apps/web/src/store.tsx, apps/web/src/layout.ts, apps/web/src/LayoutGuard.tsx, apps/web/src/main.tsx, apps/web/src/App.tsx, apps/web/src/components/Shell1.tsx, apps/web/src/components/SafetyCard.tsx, apps/web/src/views/Plan.tsx, apps/web/src/styles.css, tests/e2e/helpers.ts, tests/domain/layout104.test.ts, tests/e2e/r1104.e2e.test.ts
- **Decision:** ADR-0019 amendment 64

## Slice 105: Costs on rests and time-bank windows
- **Delivers:** a rest or time-bank window (for example a shop run paid for with banked time) has its own "+$ Add a cost" button beside Change · postpone · remove. Its costs are stored on the window and count like plan costs: in Today at a glance and the daily spending limit (with the over-limit alert), on Timeline (money, chapters, limit stats) and in the Compass money story. Keep or remove by date treats them as costs.
- **Why:** owner bug report, 2026-12-24: "given I have had assigned a task to complete for the slack… why can't I associate a cost with that which must be then counted towards the set budget". A rest holds no plans, so before this its spending had nowhere to go.
- **Scenarios:** Add a cost to a time-bank rest and it counts against the daily limit
- **Touches:** packages/domain/src/windows.ts, packages/domain/src/plancosts.ts, packages/domain/src/mydata.ts, apps/web/src/views/Windows.tsx, apps/web/src/views/Focus.tsx, apps/web/src/derive.ts, apps/web/src/components/PlanCosts.tsx, tests/domain/restcost105.test.ts, tests/e2e/restcost105.e2e.test.ts
- **Decision:** ADR-0019 amendment 65
- **Note:** this fix takes slice number 105, so the Release 1 slices in `docs/release-1/plan.md` move up by one (105 → 106 … 118 → 119).

## Slice 106: Status on rests and time-bank windows
- **Delivers:** each rest from the time bank and each earned reward has a status chip ("Status · upcoming" before it, "✓ Taken · set status" after it). The sheet offers Taken as planned, Shorter, Longer (with the minutes really taken) and Skipped, and shows the effect before you save. Shorter and Skipped give the unused minutes back to the time bank; Longer takes the extra from it, and any part past what the bank holds counts as lost time. The time wallet, Today at a glance ("Rest 4 min of 10 min taken · 6 min back to the bank"), the Timeline day and week/month story (lost time, with a line saying how much rest went past the bank) and the end-of-day card all follow. Clear status puts it back to taken as planned.
- **Why:** owner request, 2026-12-24: "add a status option as for the slack time option which must also factor into completion time currency as well as other math."
- **Scenarios:** Set how a rest went and the time bank, glance and Timeline follow
- **Touches:** packages/domain/src/windows.ts, packages/domain/src/currency.ts, packages/domain/src/focus.ts, apps/web/src/views/Currency.tsx, apps/web/src/views/Windows.tsx, apps/web/src/views/Focus.tsx, apps/web/src/components/DaySummary.tsx, apps/web/src/styles.css, tests/domain/reststatus106.test.ts, tests/e2e/reststatus106.e2e.test.ts
- **Decision:** ADR-0019 amendment 66
- **Note:** Release 1 slices in `docs/release-1/plan.md` now move up by two (105 → 107 … 118 → 120).

## Slice 107: Release 1 navigation (Today first, Archive read-only, goals from Today and Money)
- **Delivers:** in the Release 1 layout NORTH opens on Today (windows), also from the installed app's start address. ⋯ → Archive opens Goals and Forecast as they were, read-only (every control disabled), with Goals · Forecast switch and Export goals (JSON, saved to the device); nothing is removed. Effort goals (the 1% rule) are added and edited from Today's "Goals today · 1%" strip (Manage goals / + Add a goal sheet). Goals with a cost are added, edited and decided under Money → Goals with a cost; "Review goals" on Money opens it. More → Goals / Forecast tiles say "Archive · read-only". Classic layout unchanged.
- **Why:** Release 1 plan, PBI 5 (M1), approved by the owner 2026-12-24 ("Proceed").
- **Scenarios:** Release 1 opens on Today, also from the installed app's start address; The Archive shows Goals and Forecast read-only, with an export; Goals are edited from Today's 1% strip and from Money
- **Touches:** apps/web/src/App.tsx, apps/web/src/components/Archive.tsx (new), apps/web/src/components/Shell1.tsx, apps/web/src/components/OnePercent.tsx, apps/web/src/views/Goals.tsx, apps/web/src/views/Today.tsx, apps/web/src/styles.css, tests/e2e/r1nav107.e2e.test.ts, tests/e2e/r1104.e2e.test.ts (now waits for Today)
- **Decision:** ADR-0019 amendment 67
- **Note:** Compass is Money in Release 1 (bills, 30-day cash runway and the money story are already there), so the Archive holds Goals and Forecast. "Show me around" is not in the app yet; it comes with the demos slice (120).

## Slice 108: Closed windows all say Closed
- **Delivers:** every closed window's label starts with "Closed": "Closed · 100%" (green at 85% or more, amber below) when it has a score, "Closed · no plans" (grey) when it had nothing to score. The Closed header adds how many windows the average is over when some have no score ("avg 100% (1 scored)"). The label never covers the window's name.
- **Why:** owner bug, 2026-12-25: one closed window read "Closed" and the other "100%".
- **Scenarios:** Every closed window says Closed, with its score or no plans
- **Touches:** apps/web/src/views/Windows.tsx, apps/web/src/styles.css, tests/e2e/closedlabel108.e2e.test.ts
- **Decision:** ADR-0019 amendment 68
- **Note:** Release 1 slices in `docs/release-1/plan.md` now move up by three from the original numbers (glance is 109 … 9 demos is 121).

## Slice 109: Show me around (the in-app walkthrough, kept current by tests)
- **Delivers:** ⋯ → Show me around, More → Show me around and a Settings card open a list of short demos, as in Release 1 plan Revision 4: Plan a day, Do it and look back, Review past days, Money and budgets, Sync and devices, Plan ahead and email, Your data, Find your way, and What's new (one step per recent slice). Each demo plays 1–8 steps on a sample day held in memory only: your own data is never shown, changed or saved, and reminders and sync pause while it plays. Each step goes to its page and lights up its part (the rest is dimmed, the lit part can be tapped). Controls: ‹ Back, ▶/❚❚ Play (7 s a step), › Next, Steps (jump to any step), Demos and ✕ Exit; on a computer → ← Space and Esc. "Step N of M", ✓ on demos you've seen, Resume where you stopped. Exit puts your data and the page you were on back.
- **Why:** owner, 2026-12-25: the walkthrough must exist and always match the app, so any new user, the owner included, can learn NORTH by using it (PBI 16, planned as slice 104 and not built then).
- **Kept current:** `tests/e2e/tour109.e2e.test.ts` plays every step of every demo on phone and desktop and fails when a step's part of the screen is missing or covered; `tests/tour/tour109.test.ts` fails when this backlog has a slice newer than the walkthrough's What's new list. So every later slice must add its walkthrough step before its gate can pass.
- **Scenarios:** Every step of every demo lights up its part of the app; The walkthrough never touches my own data and puts me back where I was
- **Touches:** apps/web/src/store.tsx (tour sandbox), apps/web/src/tour/steps.ts, apps/web/src/tour/sample.ts, apps/web/src/components/Tour.tsx, apps/web/src/components/Shell1.tsx, apps/web/src/App.tsx, apps/web/src/styles.css, tests/e2e/tour109.e2e.test.ts, tests/tour/tour109.test.ts
- **Decision:** ADR-0019 amendment 69
- **Note:** demo 2 (lever and math check) joins when the lever slice is built. Release 1 slices still to build now move up by four from their original numbers (glance is 110).

## Slice 110: A plan finished late says late, not faster
- **Delivers:** "faster" is measured from a plan's first clock-in to its finish, breaks between sessions included, against its planned length. A plan that is neither early nor faster shows "Finished 15 min late, at 10:35" (amber) and banks no minutes. A plan that started late but was done quickly is still faster.
- **Why:** owner bug, 2026-12-25: Workout planned 08:00–10:20, two sessions of 1 h 53 min in all, completed 10:35, showed "✓ 27 min faster".
- **Scenarios:** A plan finished after its planned finish says late, not faster
- **Touches:** packages/domain/src/currency.ts (`aheadBy`), apps/web/src/views/Windows.tsx (`plan-late`), apps/web/src/styles.css, apps/web/src/tour/steps.ts, apps/web/src/tour/sample.ts, tests/domain/late110.test.ts, tests/domain/plans63.test.ts, tests/e2e/late110.e2e.test.ts
- **Decision:** ADR-0019 amendment 70
- **Note:** the time bank can show fewer minutes than before on days with such plans: those minutes were never earned. No stored data changes. Release 1 slices still to build now move up by five (glance is 111).

## Slice 111: The tab bar stays on the bottom after coming back to the app
- **Delivers:** in the installed iPhone app the frame is as tall as the screen, so the tab bar sits on the bottom edge even when iOS hands back a stale, shorter viewport on return from the background. The size is re-checked on return (visibilitychange, pageshow, focus) and again at 150, 500 and 1200 ms.
- **Why:** owner bug, 2026-12-25 (critical): after leaving the app and coming back, the tab bar sat mid-screen with empty space under it (slice 103's frame followed the stale viewport).
- **Scenarios:** Back in the installed iPhone app, the tab bar is on the bottom edge; On a computer the layout keeps following the window
- **Touches:** apps/web/src/viewportPin.ts (`fullScreenHeight`, `--app-h`), apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/fullscreen111.test.ts, tests/e2e/fullscreen111.e2e.test.ts
- **Decision:** ADR-0019 amendment 71
- **Note:** Safari with its toolbars, iPad windows and other devices keep sizing from the viewport. No data change. Release 1 slices still to build now move up by six (glance is 112).

## Slice 112: A carried plan I've given a window doesn't "need a decision"
- **Delivers:** a plan carried 3+ times leaves "Needs a decision" when it sits in an open window that hasn't ended and I've acted on it: clocked in to it today (before or after its last roll), marked it in progress, or moved it after its last roll. A plan that only rolled into the next window on its own still needs a decision; so does one whose window ended or closed.
- **Why:** owner bug, 2026-12-25 (critical): "Resume Fine Tuning" was in window 930 (18:30–21:30) and worked 17:14–18:20, yet How I did said "Needs a decision · carried 4× · Give it a window".
- **Reopened (same day):** the first rule only counted a clock-in after the last roll. The owner worked 17:14–18:20 in an earlier window; clocking out after that window ended rolled the plan into 930 at 18:20, so the work looked older than the roll. Work today now counts whichever came first.
- **Scenarios:** A carried plan I clock in to in its window no longer needs a decision
- **Touches:** packages/domain/src/windows.ts (`decidedSinceCarry`, `stats().stuck`), apps/web/src/tour/steps.ts, tests/domain/stuck112.test.ts, tests/e2e/stuck112.e2e.test.ts
- **Decision:** ADR-0019 amendment 72
- **Note:** derived only; no stored data changes (the carry count and history stay). Release 1 slices still to build now move up by seven (glance is 113).

## Slice 113: Set when I really started, and fix a session later
- **Delivers:** after ▶, "Started earlier? Fix the start" (and "✎ Started earlier?" on the running plan's card) opens "When did you start?": the window's start, 15, 30 or 60 minutes ago, or any time. The plan's work log has ✎ on each session to fix its start or end. A time in the future, an end before its start, or an overlap with another session is refused with the reason. The window's clock-in moves earlier with the start. A fixed session shows "edited".
- **Why:** owner, 2026-12-26 (urgent, PBI 31): work began an hour before ▶ was pressed, so 80 minutes of work counted as 35.
- **Scenarios:** I set the real start after pressing play late, and the time worked counts from it; A session's times can't be in the future, backwards or overlap another session; I forgot to press play, set the real start, and fix a session later
- **Touches:** packages/domain/src/focus.ts (`editSession`, `sessionProblem`, `startChoices`), packages/domain/src/plan.ts, apps/web/src/views/StopNote.tsx (`WorkLog`, `SessionEditor`, `RealStartSheet`), apps/web/src/views/Windows.tsx, apps/web/src/views/PlanParts.tsx, tests/domain/realstart113.test.ts, tests/e2e/realstart113.e2e.test.ts
- **Decision:** ADR-0019 amendment 73
- **Note:** adds one optional field (`edited`, when the fix was made) to a session; existing sessions are unchanged. PBI 31 part 3 (a nudge when a window runs with no plan started) is not in this slice.

## Slice 114: An expense on today with no window or plan
- **Delivers:** "+ Expense" on Today at a glance adds what it was, the amount, and spent or still to pay. It counts in the day's spending and daily limit, and in Timeline and Money totals, like a plan cost. The card lists it under "Not in a window" with ✕ to remove it.
- **Why:** owner, 2026-12-26 (PBI 30): a $69 mobile data bill paid today belongs to no window or plan, yet should count against the day's $100 alongside a $5.25 coffee in a window.
- **Scenarios:** I add a mobile data bill to today with no window or plan, and the daily limit counts it
- **Touches:** packages/domain/src/plancosts.ts (`DayCost`, `newDayCost`, `dayCostItems`, `withWindowCosts`), apps/web/src/components/DaySummary.tsx, apps/web/src/views/Windows.tsx, apps/web/src/views/Focus.tsx, apps/web/src/derive.ts, apps/web/src/store.tsx, apps/web/src/sync.ts, packages/storage/src/devicesync.ts, packages/storage/src/archive.ts, tests/domain/dayexpense114.test.ts, tests/e2e/dayexpense114.e2e.test.ts
- **Decision:** ADR-0019 amendment 74
- **Note:** a new list, `dayCosts`, stored, synced and backed up like plans; empty for every workspace until used, so nothing existing changes. Design A of the PBI 30 canvas (add from the budget card). Repeating bills (Topic 33) are not in this slice. Release 1 slices still to build move up by two more (glance is 115).

## Slice 115: ✓ right after ▶ asks when I really started
- **Delivers:** completing a plan with under 2 minutes logged (▶ then ✓ in the same minute) opens "When did you start?" with the window's start, 15, 30 or 60 minutes ago, or any time; the end stays at the minute of ✓. "Keep 0 min" leaves it as it is. A plan worked for 2 minutes or more is not asked.
- **Why:** owner, 2026-12-27 (PBI 31 reopened): after an hour of work, ▶ and ✓ in the same minute logged "22:11–22:11 · 0 min"; slice 113's offer only showed while the plan was running.
- **Scenarios:** I press play and complete in the same minute, and the app asks when I really started
- **Touches:** apps/web/src/views/Windows.tsx (`doPlanOut`), apps/web/src/views/StopNote.tsx (`RealStartSheet`), tests/e2e/realstart115.e2e.test.ts
- **Decision:** ADR-0019 amendment 75
- **Note:** no new data; uses slice 113's `editSession`. A plan already logged at 0 min can be fixed with ✎ in its work log. Release 1 slices still to build move up by one more (glance is 116).

## Slice 116: ⏸ right after ▶ asks too, and the planned start is a choice
- **Delivers:** stopping a plan (⏸, not complete) with under 2 minutes logged opens "When did you start?" before the stop note, as ✓ does (slice 115). When the plan has a planned start that day, "Planned start, HH:MM" is the first choice.
- **Why:** owner, 2026-12-27 (PBI 31 reopened again): WoD morning planned 09:00–10:30 in a window from 08:30; the workout began, ▶ and ⏸ were pressed together at 10:39, and the plan showed "worked 10:39–10:39 · 0 min". Slice 115 only covered ✓.
- **Scenarios:** I press play and stop in the same minute, and set the start to the planned start
- **Touches:** packages/domain/src/focus.ts (`startChoices`), apps/web/src/views/Windows.tsx (`doStopHere`), apps/web/src/views/StopNote.tsx (`RealStartSheet`), tests/e2e/realstart116.e2e.test.ts
- **Decision:** ADR-0019 amendment 76
- **Note:** no new data. A plan already logged at 0 min can be fixed with ✎ in its work log. Release 1 slices still to build move up by one more (glance is 117).

## Slice 117: every ⏸ and ✓ confirms when the work started
- **Delivers:** stopping (⏸) or completing (✓) a plan that was clocked in always opens "When did you start?" first: "You completed it at 22:30 after 19 min. Did you start at 22:11?" with one tap on "Yes, started 22:11", or an earlier start (planned start, window start, 15/30/60 min ago, any time). After ⏸ the stop note follows. Under 2 minutes logged keeps slice 115's wording.
- **Why:** owner, 2026-12-27 (PBI 31.12): the start should be confirmed before every pause too, not only when almost no time was logged.
- **Scenarios:** With real time logged, completing still asks and one tap confirms the start
- **Touches:** apps/web/src/views/Windows.tsx (`doStopHere`, `doPlanOut`, `closeFix`), apps/web/src/views/StopNote.tsx (`RealStartSheet`), tests/e2e/helpers.ts (`yesStarted`), the e2e tests that stop or complete a plan
- **Decision:** ADR-0019 amendment 77
- **Note:** no new data. Tests that stop or complete a plan now answer the question with "Yes, started"; their checks are unchanged. Release 1 slices still to build move up by one more (glance is 118).

## Slice 118: head start, work begun before its window
- **Delivers:** a plan that starts before its window and finishes inside it is a head start, not a warning: the plan reads "Planned to start early, 11:09 (21 min head start)" in place of ⚠, and the window's load line no longer says it runs outside. Once ▶ time before the window is real, a slim band above the window says "Head start · 11:09–11:30 · for 230". Only free time counts: minutes inside another window stay that window's. Same day only; rest, week, month, year and multi-day windows have none. The minutes count as worked for the plan, the window's clock-in reads "21 min early", and time won still needs the window to finish early (nothing counted twice).
- **Why:** owner, 2026-12-27 (PBI 34): starting a window's plan early is a good habit, but the card showed it as a mistake.
- **Scenarios:** A plan planned to start before its window is a planned head start, not a warning; Real work before the window counts as a head start, in free time only; Rest, week and multi-day windows have no head start; A plan started before its window shows as a head start, not outside the window
- **Touches:** packages/domain/src/headstart.ts (`headStart`, `startsEarly`), packages/domain/src/daywindows.ts (`windowLoad`), apps/web/src/views/Windows.tsx, apps/web/src/styles.css
- **Decision:** ADR-0019 amendment 78
- **Note:** nothing new is stored; head starts are worked out from the sessions already kept. A plan that ends before its window starts, or runs past its end, keeps the ⚠.

## Slice 119: head starts as a habit, with my own record
- **Delivers:** How I did (Today, 7 days) and the Timeline story (Day, Week, Month) count head starts and compare on-time finishes with and without one: "Windows: 3 head starts · on time 2 of 3 with one, 0 of 1 without". With 15 free minutes or more right before the next window that still has plans, and at least 3 past head starts, that window says "30 min free before W4. With a head start you finished on time 3 of 3 times." It goes once the head start begins, or under 15 free minutes.
- **Why:** owner, 2026-12-27 (PBI 34): a head start is a positive habit and should be urged with real evidence from my own history.
- **Scenarios:** Head starts are counted, with on-time finishes with and without one; Free time before the next window points to my record, only with 3 head starts and 15 free minutes; After three head starts, free time before the next window points to my record
- **Touches:** packages/domain/src/headstart.ts (`headStartRecord`, `finishedOnTime`, `headStartLine`, `headStartNudge`), apps/web/src/views/Windows.tsx (window row, How I did), apps/web/src/views/Focus.tsx (`StoryView`), apps/web/src/styles.css
- **Decision:** ADR-0019 amendment 79
- **Note:** nothing new is stored. On time means every plan of the window done by the window's end. Only windows that are over count.

## Slice 120: the pressure calendar, how busy I was and what got done under it
- **Delivers:** the Timeline story opens with a pressure calendar (PBI 37, design A, owner-approved 2026-12-27). Each day is a cell whose colour shows how busy it was (calm to busiest, against the busiest day in view) with a small ring for the share of its plans done. Day shows busy minutes hour by hour; Week shows 7 days; Month the calendar; Year 12 small months, and a month opens its calendar. Tapping a day shows its planned time and windows, % done (2 of 4 plans), what it cost against the daily limit and which goals moved, with Open day. Below it: the busiest day, "On your busiest days you finished 25% of plans; on the other days 100%.", time toward goals and days within the daily limit. The story gains a Year scale.
- **Why:** owner, 2026-12-27 (PBI 37): see the story of my day, week, month and year in one map of plans, costs and velocity, to tell when I was busiest and how much progress I made under that pressure.
- **Scenarios:** A day's busy time counts overlapping windows once and leaves rest out; The busiest days are compared with the others, and heat is against the busiest day; The pressure calendar shows busy time and what got done, by hour, week, month and year
- **Touches:** packages/domain/src/pressure.ts (`dayPressure`, `pressure`, `hourPressure`, `pressureRange`), packages/domain/src/focus.ts (`periodStory` by year), apps/web/src/views/Focus.tsx (`PressureCalendar`, `StoryView`), apps/web/src/styles.css
- **Decision:** ADR-0019 amendment 80
- **Note:** nothing new is stored. Busy is the minutes the day's timed windows cover (overlaps once; rest and day/week/month windows left out), or its plans' planned minutes when more. The busiest days are the top fifth of days with plans (at least one).

## Slice 121: Goals, a tab of its own with every goal as a card
- **Delivers:** Goals takes a slot in the phone bar (Today, Timeline, Money, Goals, More); Trips moves into More, and the computer's side list keeps both. The Goals tab lists every goal as a card: a ring for how far it is, its target ("120 h by Sun 27 Jun 2027"), its status by the 1% rule (On pace, Behind, Ahead, Past the deadline, No target yet), how much is done ("31 min of 120 h"), the last time it was worked on ("Today 11:30–12:01 in 230 · +31 min"), today's share of the 1% ("43% of today’s 1%") and bars for the last 14 days. On top: time worked toward goals this week, days you met your 1% (of 7) and goals on pace. Goals with no plan in a window yet are under "No window yet" with Set target or Plan it; finished and closed goals are under Done. + Goal adds one; tapping a goal opens it to set its target.
- **Why:** owner, 2026-12-27 (PBI 35): just call them goals; a thorough, modern list where whatever I do in Plan or Today shows on my goals.
- **Scenarios:** A goal's card counts its done sessions, and goals with no plan in a window are listed apart; The Goals tab lists each goal with its target, status, last session and last 14 days
- **Touches:** packages/domain/src/goallist.ts (`goalList`, `goalCard`, `goalSessions`, `goalsWeek`, `dayWord`, `fullDate`), apps/web/src/views/GoalsTab.tsx, apps/web/src/components/Shell1.tsx (bar, side list, More), apps/web/src/App.tsx, apps/web/src/route.ts, apps/web/src/components/OnePercent.tsx (sheets shared), apps/web/src/styles.css
- **Decision:** ADR-0019 amendment 81
- **Note:** nothing new is stored. A session is a done plan linked to the goal: its first start to last end when clocked, its window, and its worked minutes (planned minutes when never clocked), as the 1% rule already counts them. The money goals stay in Archive as "Goals (archive)".

## Slice 122: One goal's page, with Done when, pace, progress and where the time came from
- **Delivers:** tapping a goal opens its page (on the phone in place of the list, with ‹ Goals to go back; on a computer next to the list). It shows the target ("Target: 120 h by Sun 27 Jun 2027"); what is done and to go; the 1% a day and the minutes a day that keep the date; the average a day over the last 7 days; when that pace would finish, so many days early or late; a progress chart, solid for worked and dashed for needed; where the time came from: every session with its time, window, plan and planned minutes, and its share of the day's 1% ("132% · 23 min past the 1% counted"); "Done when": Hours (by a date if given), or Days, Weeks, Months, Years or By a date with so many minutes a day; and the goal's own action items. Re-plan with Claude and Close goal stay. A goal kept at day by day ("365 days of 15 min a day") is met each day by those minutes, its card reads "1 of 365 days", and it is done only when the span is over and the minutes are in.
- **Why:** owner, 2026-12-27 (PBI 36, design approved with "Start Goals"); 2026-12-28: Days, Weeks, Months and Years mean keep at it that long, and the day's target is the minutes each day.
- **Scenarios:** Done when sets the target, real minutes count past the 1%, and a goal keeps its own action items; A goal's page counts real worked minutes past the 1%, and Done when and action items change it
- **Touches:** packages/domain/src/goalpage.ts (`applyDoneWhen`, `spanEnd`, `doneWhenWords`, `goalPace`, `burnUp`, `goalActions`), packages/domain/src/onepercent.ts (`doneWhen`, `actions`, `dailyGoal`), apps/web/src/views/GoalPage.tsx, apps/web/src/views/GoalsTab.tsx, apps/web/src/styles.css
- **Decision:** ADR-0019 amendment 82
- **Note:** two optional fields are added to a goal's effort, `doneWhen` and `actions`, inside the locked vault. Goals without them read exactly as before (1% of the total a day); nothing existing is changed or removed.

## Slice 123: How many minutes for this goal? when a goal goes into a window
- **Delivers:** + Plan on a window lists the goals that need time today ("1% today: 1 h 12 min · 0 min so far"), the ones not met today first. Picking one asks "How many minutes for this goal?" with 15, the day's 1% ("72 · your 1%", or "15 · a day" for a goal kept at day by day), 30, 45, 60 and Other. The choice shows its share of today's 1% ("30 min is 42% of today’s 1% (1 h 12 min)."), when the goal would finish at that many minutes a day ("At 1 h 12 min a day you finish Thu 10 Jun, 17 days before Sun 27 Jun.") and whether it fits in the window after the other plans. "Add 30 min to 230" adds a plan for the goal. After ✓ Today says what counted: "Quantum Computing: worked 31 min (planned 30 min). All 31 count. 43% of today’s 1% · goal now 31 min of 120 h (0%)."
- **Why:** owner, 2026-12-27 (PBIs 35 and 36, design approved with "Start Goals"): adding a goal to a window asks how many minutes, and the real minutes count, over the 1% included.
- **Scenarios:** A goal's minutes in a window show the share of the 1%, the finish date and the fit, and the real minutes count after ✓; Adding a goal to a window asks how many minutes, and the real worked minutes count after ✓
- **Touches:** packages/domain/src/goalminutes.ts (`goalsNeedingTime`, `minuteChoices`, `goalMinutesPreview`, `goalDoneLine`, `dayText`), apps/web/src/components/GoalMinutes.tsx, apps/web/src/views/Windows.tsx, apps/web/src/styles.css
- **Decision:** ADR-0019 amendment 83
- **Note:** nothing new is stored: the plan is an ordinary plan with `goalId`, `durationMin` and the window, as the plan sheet already makes.

## Slice 124: Do it now, Plan it, the pause day and the compounding line (PBI 7, in PBI 36)
- **Delivers:** each goal on Today has ▶ Do it now and Plan it, and the chip says what is left ("1 h 12 min to go"). ▶ Do it now adds what is left of today's 1% to the window that is running and clocks it in; with no window running it reads "▶ Start a 1 h 12 min window" and starts a window named after the goal. Plan it puts the minutes in the next free slot: room in a shown window, else a gap between windows, today or else tomorrow ("Planned: 1 h 12 min at 14:30 today. Your next free slot is 14:30–17:30, so a window “Quantum Computing” 14:30–15:42 is in your day."). Both say what they did right under the goals, with Undo, which takes away only the plan and the window it made. The Goals tab has Plan it too. The first day missed in a Mon–Sun week keeps the streak as its pause day, shown as a dashed bar and "Tue 2 Mar was your pause day"; a second miss that week ends it. A goal's page says "Met 2 of 3 days · those 3 days moved you 2.1% of the way: 2 h 30 min of 120 h", with ⓘ How this is counted. The plan sheet's minutes box now takes any minute (it only took steps of 5, so a plan of 108 min could not be saved).
- **Why:** owner, 2026-12-28 ("Approve recommended": Do it now A, Plan it A, Pause day A, Compounding line B); PBI 7 merged into PBI 36, tasks 36.7 to 36.10.
- **Scenarios:** Do it now starts what is left of today's 1% in the window that is running, or in a new window; Plan it puts the minutes in the next free slot, today or else tomorrow; The first day missed in a week keeps the streak as its pause day; a second miss that week ends it; Met N of 14 days says what those days really moved; Do it now and Plan it start or plan today's 1%, the pause day keeps the streak, and the goal page says what the days moved
- **Touches:** packages/domain/src/goalnow.ts (`leftToday`, `goalNowMinutes`, `nextFreeSlot`, `planGoalNext`, `goalNowPlan`, `undoGoalPlan`, `goalStreak`, `daysMoved`), packages/domain/src/onepercent.ts (`streakWithPause`, `pauses`), apps/web/src/components/OnePercent.tsx, apps/web/src/views/Windows.tsx, apps/web/src/views/GoalsTab.tsx, apps/web/src/views/GoalPage.tsx, apps/web/src/views/PlanParts.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts
- **Decision:** ADR-0019 amendment 84
- **Note:** nothing new is stored: the plan and the window are ordinary ones; pause days and the compounding line are worked out from the plans' done minutes. "Move it" from the design was not built.

## Slice 125: Today at a glance row: Time left, Money left, 1% today, Next (PBI 6)
- **Delivers:** on today, in the Release 1 layout, one row of 4 tiles at the top of Today in place of "Goals today" and "Today at a glance": Time left (planned work left, "1 h 46 min" over "of 2 h 17 min planned"; "all … done" when nothing is left), Money left ("$36" over "of $60 limit"; "—" over "Set a limit" with no limit, never $0; "$8 over" in red past the limit), 1% today (a ring and "1/2" goals met, "41 min to go", or "met ✓") and Next (the next window to start, its time over its name; while one runs, the one after it; none left: "Free" over "until 22:00"). Time left and Money left open a "Today at a glance" sheet with every figure and button (+ Expense, Limit ✎); 1% today opens a "1% today" sheet with each goal, ▶ Do it now, Plan it and Manage goals; Next goes to that window. Plan ahead and Email windows move below the windows. Other days and the classic layout keep the page as it was.
- **Why:** owner, 2026-12-28 ("Approve recommended": design A, Time left = planned work left, Next = next window); PBI 6.
- **Scenarios:** The glance row shows time left, money left, today's 1% and the next window, and each tile opens its details; 1% today counts goals met and the minutes still to go
- **Touches:** packages/domain/src/glance.ts (`glanceTime`, `glanceMoney`, `glanceOne`, `glanceNext`), apps/web/src/components/GlanceRow.tsx, apps/web/src/views/Windows.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts
- **Decision:** ADR-0019 amendment 85
- **Note:** nothing new is stored: every figure is worked out from today's plans, costs, limit, goals and windows. Rollback: `?classic` brings back the old layout on that device.

## Slice 126: Schengen card in Trips and a Schengen line on Today (PBI 40, part 1)
- **Delivers:** a Schengen card at the top of Trips: a ring with the days left of 90, "X of 90 used" in the 180 days to today, and, while you are in the area, "In the Schengen area since …", your last day in (or your return flight) with the days left after it, the latest exit for this stay (day 90 if you stay on) and the first day a 30-day stay fits after you leave; outside the area, the next visit with the days left after it (or "Over 90 from …") and the next 30-day stay, plus the disclaimer. Days come from past stays, trips and windows with a place. On today, in the Release 1 layout, one line under the glance row ("Schengen 52 days left · leaving Apr 5", "Schengen visit in 26 days · 50 days left after it") only while you are in the area or a visit starts within 30 days; it opens the card.
- **Why:** owner, 2026-12-28 ("Approve my picks", deck slide 27: Schengen only on Today while in the area or within 30 days of a visit, the full card in Trips; build Schengen first); PBI 40.
- **Scenarios:** Schengen days are counted as the EU short-stay calculator counts them; The Schengen card shows days left, the planned exit, the latest exit and the next entry
- **Touches:** packages/domain/src/schengenstatus.ts (`schengenStatus`), apps/web/src/components/SchengenCard.tsx, apps/web/src/views/Plan.tsx, apps/web/src/views/Windows.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts
- **Decision:** ADR-0019 amendment 86
- **Note:** nothing new is stored: every figure is worked out from the stays, trips and windows already saved. The count is the existing 90/180 count (entry and exit days count, the 180 days end on the day checked). Planning a visit, reminders and the other tabs follow in slices 127 to 129.

## Slice 127: Plan a Schengen visit: a window and a trip with its costs (PBI 40, part 2)
- **Delivers:** "Plan a visit" on the Schengen card (in Trips and in Today's Schengen sheet): name, where, the day you enter and the day you leave, checked as they change: "✓ Allowed · Day 45 of 90 on Jul 12 · 30 days", or "Over 90 from Aug 15" with the last day this entry allows and when the same length fits; below, Enter, Leave, Latest you could stay and Full 90 again. Costs: entry fee, flights and stays (the total, shown as nights × the price a night). "Add as window + trip" saves a window over its days (with its place, counted as Schengen) and a planned trip with flights in and out, the stay and the entry fee; the trip card lists the fee and its total counts it, and the forecast counts them as estimates. Undo takes all of it away.
- **Why:** owner, 2026-12-28 ("Approve my picks"; deck slide 25: "The visit becomes a window for its days and a trip with its costs in Money"); PBI 40.
- **Scenarios:** A planned visit is checked against the 90/180 rule as its dates change; Adding the visit makes a window for its days and a trip with its costs
- **Touches:** packages/domain/src/schengenvisit.ts (`checkVisit`, `visitRecords`), apps/web/src/components/PlanVisit.tsx, apps/web/src/components/SchengenCard.tsx, apps/web/src/components/editors.tsx (fee line on the trip card), apps/web/src/styles.css, apps/web/src/tour/steps.ts
- **Decision:** ADR-0019 amendment 87
- **Note:** stored as records the app already has: a window, a trip and a one-off cost linked to the trip (marked cost-only, so it is never matched to a stay or flight). Nothing else changes. "Latest you could stay" can be after the day you reach 90 used: days from more than 180 days back drop out as you stay on, as the EU calculator counts.

## Slice 128: Still there? before a Schengen stay ends (PBI 40, part 3)
- **Delivers:** while you are in the Schengen area, Today asks "Still there?" 1 month, 1 week and 2 days before the stay's last day (the return flight or the window's last day): "Your Schengen stay in Synthport ends May 11 · in 7 days." Leaving as planned answers that reminder (the next one still asks). Staying longer offers +2 days, +1 week, +1 month or Pick a date, and checks the new last day: "✓ Allowed · Day 47 of 90 on May 18", or "Over 90 from Jul 26 · the last day you can stay is Jul 25." with Stay to that day. Stay to moves the stay's end in its trip (the stay's check-out and the return flight), window and stay records, so the card, the Today line, the trip's cost and the forecast all follow; Undo puts it back. The same three reminders come as notifications (✈ Schengen stay · ends in …), from the server too when its notifications are on.
- **Why:** owner, 2026-12-28 (PBI 40.5: "Reminders 1 month, 1 week and 2 days before a stay or return flight ends: Still there? Leaving as planned / Staying longer (+ new date)"); "Proceed with all PBIs".
- **Scenarios:** NORTH asks Still there? 1 month, 1 week and 2 days before a Schengen stay ends; Leaving as planned answers that reminder and the next one still asks; Staying longer checks the new last day and says the last allowed day when it goes over; Staying longer moves the stay's end in its trip, window and stay records and everything is counted again; Today asks Still there? before a Schengen stay ends, and staying longer is checked and moves the stay
- **Touches:** packages/domain/src/schengenstay.ts, packages/domain/src/alerts.ts (kind "stay"), packages/domain/src/cloud.ts, packages/domain/src/mydata.ts, apps/web/src/components/StayAsk.tsx, apps/web/src/views/Windows.tsx, apps/web/src/reminders.ts, apps/web/src/cloud.ts, apps/web/src/store.tsx, apps/web/src/sync.ts, packages/test-fixtures/src/index.ts, apps/web/src/styles.css, apps/web/src/tour/steps.ts
- **Decision:** ADR-0019 amendment 88
- **Note:** one new list is stored, `stayReplies` (each "Leaving as planned" answer: the last day and which reminder), synced and backed up like plans. Staying longer changes only the records of the stay you are on; a cancelled trip and stays elsewhere are left alone.

## Slice 129: Schengen in Money, Timeline and Goals, and past travel from a CSV (PBI 40, part 4)
- **Delivers:** Money lists each Schengen trip ahead: its dates, its days in the area, the days left after it (or the day it goes over 90) and its cost, counted once as in the forecast. Timeline shows a band of the last and next 180 days with your days in the area, past solid and planned faded, today's days left and the lowest ahead. A trip goal in the area (Money → Goals with a cost) shows "3 Schengen days, 47 left". A NORTH template CSV with past travel (schengen, flight and stay rows) shows in its preview what it does: "Schengen: 20 days in the area added · today 65 → 48 days left of 90"; after Approve import, Undo puts everything back as it was, until anything else changes.
- **Why:** owner, 2026-12-28 (PBI 40.4 and 40.6, deck slide 24: "Money: trip costs. Timeline: a band. Goals: a trip goal shows its days." and "Your past counts: Schengen, flight and stay rows from your CSV, with the same preview and undo."); "Proceed with all PBIs".
- **Scenarios:** Money lists each trip in the area ahead with its days and the days left after it; Timeline shows a band of days in the area, past solid and planned faded, with the lowest days left; A trip goal in the area shows its days, counted with every other stay; Past travel from a CSV shows what it does to your days before you import it; Schengen days show in Money, Timeline and a trip goal, and past travel from a CSV can be previewed and undone
- **Touches:** packages/domain/src/schengenplaces.ts, packages/domain/src/index.ts, apps/web/src/components/SchengenPlaces.tsx, apps/web/src/views/Today.tsx, apps/web/src/views/Timeline.tsx, apps/web/src/views/Goals.tsx, apps/web/src/components/ImportCenter.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts
- **Decision:** ADR-0019 amendment 89
- **Note:** nothing new is stored. The import's Undo is kept in memory for this session only; it restores accounts, transactions, recurring items, trips and stays as they were before that import. The goal-reorder test (tests/e2e/goals.e2e.test.ts) now moves out of the screen's bottom auto-scroll edge before aiming its drag, because the goal cards carrying Schengen days are taller; its steps and checks are unchanged.
## Slice 130: Cards as of today, plan a card payment, and the Check line (PBI 38, part 1)
- **Delivers:** Money shows "Cards as of today": each credit card with what you owe, its statement, due date and minimum, and the payment planned for it; each debit card says it spends straight from its checking account. Set up a credit card's statement, due day and minimum, or name a debit card on checking. "Plan a card payment" picks the amount (full, statement, minimum or own), the account it comes from, the card and the date. A credit card due within a month with nothing planned is listed in Check with "Plan $X on date?" (the statement, 2 days before the due date), with Undo. A planned payment counts like a bill on its date in the forecast (checking down, owed down). A card is never paid by itself.
- **Why:** owner, 2026-12-28 (PBI 38.1 to 38.3, deck slides 20 and 21; "Approve my picks": design A, a card due with nothing planned is listed in Check and also offers "Plan $X on date?", a card is never paid by itself); "Proceed with all PBIs".
- **Scenarios:** Each card says what it is, what you owe and when it's due; Plan a card payment of the full amount, the statement, the minimum or your own; A card due with nothing planned is listed in Check and offers a payment 2 days before; A planned card payment counts like a bill on its date and is never paid by itself; Set up a card, plan its payment from Check or the sheet, and nothing is paid by itself.
- **Touches:** packages/domain/src/cards.ts, packages/domain/src/ledger.ts, packages/domain/src/index.ts, packages/domain/src/mydata.ts, packages/test-fixtures/src/index.ts, apps/web/src/components/Cards.tsx, apps/web/src/views/Today.tsx, apps/web/src/derive.ts, apps/web/src/store.tsx, apps/web/src/sync.ts, apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/cards130.test.ts, tests/e2e/cards130.e2e.test.ts.
- **Decision:** ADR-0019 amendment 90
- **Note:** a new list, `cardPayments`, is stored, synced and backed up like plans. Card details are an optional `card` field on an account; existing accounts and transactions are unchanged. The payment card in the window, Paid and its reminders are slice 131.

## Slice 131: The card payment on its day: in its window, on the Next tile, Paid and Move date (PBI 38, part 2)
- **Delivers:** a planned card payment lands on its day as an amber card ("$ Card payment · today", "$860 → Travel card", "from Checking · due 9 Jan") on top of the first open window that day, or on top of Today when there is none; one still planned after its day stays on Today. On that day the Next tile shows it until it is paid. A note comes the day before and on the day at 09:00 (open or, with server notifications, closed). Paid records the card payment today (checking down, owed down); Move date picks another day; both say what they did, with Undo.
- **Why:** owner, 2026-12-28 (PBI 38.4 and 38.5, deck slide 21, design A: "A card payment lands on its day, and you can't miss it"; "Amber is used only for money that must leave on a date"); "Proceed with all PBIs".
- **Scenarios:** The payment lands on top of the first open window that day, or on Today if there is none; A note comes the day before and on the day; Paid records the payment, checking down and owed down, and Undo puts it back; Move date moves a planned payment and never a paid one; A card payment shows on its day in its window and on the Next tile, and Paid records it with Undo.
- **Touches:** packages/domain/src/cards.ts, packages/domain/src/alerts.ts, apps/web/src/components/Cards.tsx, apps/web/src/components/GlanceRow.tsx, apps/web/src/views/Windows.tsx, apps/web/src/reminders.ts, apps/web/src/cloud.ts, apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/cards131.test.ts, tests/e2e/cards131.e2e.test.ts.
- **Decision:** ADR-0019 amendment 91
- **Note:** nothing new is stored beyond slice 130's `cardPayments`; Paid adds one card-payment transaction. The Undo is held in memory for the session.

## Slice 132: Your year: last year and the months ahead in one view (PBI 39, part 1)
- **Delivers:** Money shows "Last year and the months ahead in one view": one bar a month of everyday, bills and trips (kept apart), the last 12 months solid and the next 6 faded, with 2026 | Next 6 months | Both (the past label is the calendar year when the 12 months sit in one, else its first and last month). A line says how much more came in than went out, with trips kept apart (how many, how much). Tap a month (a sheet on a phone) for its bills, everyday, each trip with its days, income and its biggest change. Trips are listed with their days and cost a day. Months before your first record stay empty: nothing is guessed back before it. Maybe-money is never counted.
- **Why:** owner, 2026-12-28 (PBI 39.2 and 39.3, deck slides 15 and 23; "Approve my picks": the year view shows both, past solid and ahead faded); "Proceed with all PBIs and let me test in the very end".
- **Scenarios:** The year shows twelve months back solid and six ahead faded; Everyday, bills and trips are kept apart in each month; Months before your first record stay empty; Maybe-money ahead is never counted; Trips are listed apart with their days and cost a day; See the past year solid and the months ahead faded, then open one month.
- **Touches:** packages/domain/src/yearview.ts, packages/domain/src/index.ts, apps/web/src/components/YourYear.tsx, apps/web/src/views/Today.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/year132.test.ts, tests/e2e/year132.e2e.test.ts.
- **Decision:** ADR-0019 amendment 92
- **Note:** nothing new is stored. Every figure comes from the Compass money story (`spendItems`), the same rules and transactions the forecast uses. The CSV upload steps (PBI 39.1) come with PBI 8.

## Slice 133: Money opens on one answer: safe to spend today (PBI 8, part 1, dashboard A)
- **Delivers:** Money (Release 1) opens on "Money | April" with Safe to spend today: cash as of today (checking and cash) less the bills and planned card payments due before payday, spread over the days left ("after the bills due before payday (Mon 5)"; with no payday in sight, to the end of the month; no checking account is unknown, never $0). Three lines under it: This month ("$70 ahead of what you planned to spend", from the daily limit, else the daily living rate, against everyday spending so far; it opens Your year); Next bill ("Rent (demo) $1,850 Thu 1 · from Demo Checking", on the day it's paid; it opens Commitments); Check (a balance older than two weeks, a card due with nothing planned; tap to list each with Update balance or Open cards). Everything below in Money stays as it was, and editable.
- **Why:** owner, 2026-12-28, "Approve my picks" on deck slide 19: dashboard A as the landing, Month first, a monthly bill counts on the day it's paid; "Proceed with all PBIs and let me test in the very end".
- **Scenarios:** Safe to spend today is cash less the bills due before payday, over the days left; This month compares what you planned to spend so far with everyday spending; The next bill shows on the day it is paid, and where from; Check lists a balance older than two weeks and a card due with nothing planned; Money opens on safe to spend today with three lines under it.
- **Touches:** packages/domain/src/moneycalm.ts, packages/domain/src/index.ts, apps/web/src/components/MoneyCalm.tsx, apps/web/src/views/Today.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/calm133.test.ts, tests/e2e/calm133.e2e.test.ts.
- **Decision:** ADR-0019 amendment 93
- **Note:** nothing new is stored. Today's Money screens stay below the dashboard and stay editable (the deck's pick was read-only under ⋯; read-only would take away adding transactions, the CSV import and card setup, so they stay as they are until the owner decides). Maybe-money is never counted.

## Slice 134: Try a what-if, one tap under Safe to spend today (PBI 8.2, dashboard B)
- **Delivers:** under the Money dashboard, "Try a what-if" opens "Cash on Apr 30 $6,990 if nothing changes" and "2 choices are waiting. Open one:". Each choice is a closed box: an undecided or waiting goal with a cost ("Take the Demo festival week?"), a credit card due within 31 days with nothing planned ("Pay the Travel card in full?"), and "Move $200 to savings?" when there is a savings account. Opening one shows Cash on the last day of the month it lands in and Safe to spend/day, before → after, with Keep it and Try yes (or Try no). Tried choices add up (Trying: yes) and the head shows "with your choices". Nothing real until Apply; Apply writes the path into Money and Plan (the goal counted or not, a planned card payment, a transfer to savings), with Undo.
- **Why:** owner, 2026-12-28, "Approve my picks" on deck slide 19: dashboard A as the landing, B one tap away; "Proceed with all PBIs and let me test in the very end".
- **Scenarios:** The choices waiting are open goals with a cost, a card due with nothing planned, and moving $200 to savings; Trying a path changes nothing until it is applied, then writes each choice; Each box measures cash at the end of the month the choice lands in; Try a what-if: open a box, try it, apply it, undo it.
- **Touches:** packages/domain/src/whatif.ts, packages/domain/src/index.ts, apps/web/src/derive.ts (`whatIfMeasure`), apps/web/src/components/WhatIf.tsx, apps/web/src/views/Today.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/whatif134.test.ts, tests/e2e/whatif134.e2e.test.ts.
- **Decision:** ADR-0019 amendment 94
- **Note:** nothing new is stored; Apply uses the goals, card payments and transactions already kept. The deck's third line, "Savings goal June → August", is left out: NORTH has no savings-target goal yet, so there is no date to move. Comparing two paths side by side is not built. Maybe-money is never a choice and never counted.

## Slice 135: Repeats? on Add an expense, and the gentle question for a bill (PBI 8.3)
- **Delivers:** Add an expense has "Repeats?" with Once, Weekly, Every 4 weeks, Monthly and Yearly. Once (the default) is a one-off, never spread into daily costs. Any other choice also makes a committed bill in Recurring commitments, on its real due days from the next one ("It repeats monthly, as a bill from the next due day."). When the same thing, about the same amount (within 20%), near the same day (within 6 days), shows up once in each of three months running, Money's Check asks once: "Mobile data, about $20, near the 1st, 3 months running. Make it a monthly bill?" with Monthly bill and Not a bill, and Undo. A bill already in Commitments is never asked about, and Not a bill is never asked again.
- **Why:** owner, 2026-12-28, "Approve my picks" on deck slide 14 ("You say once; it asks, never guesses"); "Proceed with all PBIs and let me test in the very end".
- **Scenarios:** Once is no bill; Repeats makes a bill on its real due days from the next one; A yearly bill lands once a year, and 29 February falls on the 28th in other years; The same thing, about the same amount, near the same day, three months running asks once; The demo has no line that looks like a new bill; I say an expense repeats, and a line three months running asks once.
- **Touches:** packages/domain/src/repeats.ts, packages/domain/src/recurrence.ts (yearly), packages/domain/src/moneystory.ts, packages/domain/src/index.ts, apps/web/src/components/DaySummary.tsx, apps/web/src/components/MoneyCalm.tsx, apps/web/src/components/editors.tsx (Yearly), apps/web/src/views/Windows.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/repeats135.test.ts, tests/e2e/repeats135.e2e.test.ts.
- **Decision:** ADR-0019 amendment 95
- **Note:** no new list is stored: a bill is a recurring rule, and "Not a bill" is kept as a paused rule (category "not a bill"), so it shows as paused in Commitments and can be edited or removed there. The deck's "Category: Bills (from the word rent)" line is not shown. The upload steps (39.1) are slice 136.

## Slice 136: Upload your history in four steps (PBI 39.1, with PBI 8.3)
- **Delivers:** Money → Import opens on four steps. Step 1 "Pick a file": "Tap to choose a CSV or drop it here", "Stays encrypted on this phone. Template ⓘ shows the columns." Step 2 "What we found": Accounts, Bills and income, Flights, Stays, Schengen stays and Spending lines. Step 3 "N need a look": the same bill twice in one month ("Same bill?" Keep one | Both) and a stay with no country ("Where was it?" Pick country). Step 4 after Approve: "Your year is ready" with the year's net, the trips kept apart, Open my year and Undo import. On a phone the steps reached show one under the other; on a computer all four sit side by side in one window. A new file of the same kind replaces the last import; what you typed by hand stays.
- **Why:** owner, 2026-12-28, "Approve my picks" on deck slide 22; "Proceed with all PBIs and let me test in the very end".
- **Scenarios:** What we found counts the file by the deck's six names; The same bill twice in one month, and a stay with no country, need a look; Pick country gives the stay that country's zone, and adds a zone column if the file has none; I upload my history in four steps and my year is ready.
- **Touches:** packages/domain/src/uploadsteps.ts, packages/domain/src/windowschengen.ts (`COUNTRY_ZONES`), packages/domain/src/index.ts, apps/web/src/components/ImportCenter.tsx, apps/web/src/components/YourYear.tsx (`pastLabel` exported), apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/upload136.test.ts, tests/e2e/upload136.e2e.test.ts.
- **Decision:** ADR-0019 amendment 96
- **Note:** nothing new is stored. Steps 2 to 4 are for the NORTH template file, which carries all these row types; a bank CSV still maps its columns and a journey-v8 JSON still previews as before, under step 1. The row-by-row review, the Schengen line and Approve / Discard stay as they were, under the steps. Step 4's year is Your year's own figure (the last 12 months), so the two always agree.

## Slice 137: Bug, what was spent today, and an over-limit tile that fits (owner, 2026-12-29)
- **Delivers:** in Today at a glance, "Spent today ›" is a button. It opens "Spent today": each cost of the day, earliest first, with its time, what it was, where it came from ("Coffee · Quantum · in Window 1", "In Window 330" for a window's own cost, or "Not in a window") and its amount; then "Still planned today"; then Spent, Limit and Over by (or Left). The lines always add up to the day's total. The glance row's money tile, over the limit, is titled "Over limit" with the amount in red and "of $130 limit" under it; from $100 it shows whole dollars (over rounds up, left rounds down), and the amount steps its size down until it fits the tile at any phone width.
- **Why:** owner bug 2026-12-29 with two screenshots: "It only shows user has gone over a certain budget without providing breakdown of what was spent on what and what time", and "$39.65 over" did not fit the tile.
- **Scenarios:** Each cost on the day is listed with its plan, its window and its time, earliest first, and adds up to the total; I tap Spent today and see each cost, where it came from and when, and the over-limit tile fits.
- **Touches:** packages/domain/src/daybudget.ts (`daySpendLines`, `SpendLine`), apps/web/src/components/DaySummary.tsx (`SpentSheet`), apps/web/src/components/GlanceRow.tsx (`useFit`), apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/spent137.test.ts, tests/e2e/spent137.e2e.test.ts, tests/e2e/glance125.e2e.test.ts (the tile's new wording).
- **Decision:** ADR-0019 amendment 97
- **Note:** nothing new is stored; the list reads the costs already kept. A cost added before this slice has the time it was saved; an imported cost with no time shows "—" and sorts last.

## Slice 138: A store run, things to buy with the price of each (owner, 2026-12-29)
- **Delivers:** any plan or window can be switched to "🛒 Store run" (in the plan sheet's action items, or the quick list from 📝). Its items are then things to buy, each with a price box. The head says "2 of 3 bought · Paid $11.24 · To buy $3.50 · Total $14.74 · 1 with no price". Each priced item is a Shopping cost of that plan or window: planned until ticked bought, spent from the time it was ticked. So it counts against the daily limit, shows under Spent today with 🛒 and its plan and window, and is in every total that reads plan costs (the daily limit, Timeline's period costs and budget stats, Compass, the window's costs). Spent today also shows the day By kind (Shopping $6.25, Food $5.00) when more than one kind was spent. The plan row shows 🛒 and how many are left to buy. Unticking keeps the price and makes it planned again; removing an item removes its cost; switching Store run off removes only the list's costs, never ones you added yourself.
- **Why:** owner, 2026-12-29, "Make a list, Purchase option": store runs were action items with a cost added to the plan later; there should be a list of things to buy with the price paid for each, counted against the budget, shown when tapping the spent figure and used in the expenditure breakdowns.
- **Note 2:** no other screen groups plan costs by kind yet; Money's own spending categories come from transactions and are unchanged.
- **Scenarios:** Each priced item on a store run counts as a Shopping cost, planned until bought, then spent; I make a store run list with prices, tick what I bought, and see it under Spent today.
- **Touches:** packages/domain/src/purchases.ts (new), packages/domain/src/actions.ts (`priceMinor`, `doneAt`; unticking keeps the price), packages/domain/src/plan.ts and windows.ts (`storeRun`), packages/domain/src/daybudget.ts (`storeRun` on a spend line), packages/domain/src/index.ts, apps/web/src/components/ActionItems.tsx, apps/web/src/components/DaySummary.tsx, apps/web/src/views/PlanParts.tsx, apps/web/src/views/Windows.tsx, apps/web/src/views/WindowPage.tsx, apps/web/src/styles.css, apps/web/src/tour/steps.ts, tests/domain/storerun138.test.ts, tests/e2e/storerun138.e2e.test.ts.
- **Decision:** ADR-0019 amendment 98
- **Note:** new optional fields only (`storeRun` on a plan or window; `priceMinor` and `doneAt` on an action item). Existing plans, windows, action items and costs are unchanged until you switch a store run on. The list's costs use ids starting "buy:" so they are made again from the list and never counted twice. Rollback: revert the slice; the extra fields are ignored and the costs already made stay as ordinary Shopping costs.

## Slice 139: Bug, plan names one letter per line in a window on a computer (owner, 2026-12-29)
- **Delivers:** in a window on a computer, each plan's buttons (+$, 📝, ⏸, ✓, ⋯) sit beside its name only when the window's plan list is at least 520 px wide; otherwise they go under the name, as on a phone. The name always keeps room for at least 12 letters beside the buttons.
- **Why:** owner screenshot 2026-12-29 (desktop): "Work" showed as "W / or / k" and "Target Run" as "T / a / r..": the buttons went beside the name whenever the screen was 560 px or wider, however narrow the window card was.
- **Scenarios:** Plan names in a window stay readable on a computer, with the buttons under them when the window is narrow.
- **Touches:** apps/web/src/styles.css (a container query on `.win-plans` in place of the screen-width rule), tests/e2e/rowfit139.e2e.test.ts.
- **Decision:** ADR-0019 amendment 99
- **Note:** layout only; no data is touched. Checked at 390, 1024, 1280 and 1600 px.

## Slice 140: The Money tab, redesigned (PBI 44, owner 2026-12-30 "Build this design")
- **Delivers:** Money shows one span at a time, picked with Today · This month · This year, and every screen has the same blocks: how much was spent (against the daily limit, or against what the month or year is expected to cost), where it went by kind (tap a row for its lines, store run items marked 🛒), what is coming up, and what you have (checking and cash, cards owed, free to payday or by Dec 31, with the formula shown). **+ Add expense** and **Set a daily limit** work right there. Records (transactions, bills, accounts, import) sit behind one button. The span is remembered on the device.
- **Why:** owner 2026-12-29: the Money tab "is not acceptable nor makes any logical sense". Design canvas "NORTH Money tab redesign" (Today, Month, Year), owner: "Build this design".
- **Scenarios:** Money shows today, this month and this year with where it went (phone and desktop); Today shows spent against the limit, where it went by kind, and the store run's lines; No limit set reads as no limit, never as $0; This month is spent so far against what the whole month is expected to cost, from the same source; This year is the whole year from the same source.
- **Touches:** packages/domain/src/moneyview.ts, apps/web/src/components/MoneyView.tsx, apps/web/src/moneyLook.ts, apps/web/src/views/Today.tsx, apps/web/src/components/DaySummary.tsx (sheets shared), apps/web/src/moneyNav.ts, styles.css, tests/domain/money140.test.ts, tests/e2e/money140.e2e.test.ts, tests/e2e/helpers.ts.
- **Decision:** ADR-0019 amendment 100
- **Rollback:** **Previous Money view** (bottom of Money) brings back the old page whole on this device; **Back to the new Money view** returns. A view choice only: nothing is stored differently and no data is moved, so nothing can be lost.
- **Not in this slice:** Scan receipt (PBI 45) is left out until it is built, rather than a button that does nothing. Goals and Schengen are not on the new page; they stay in Goals and Trips, and in the previous view.

## Slice 141: When a plan really started and ended, and time on a day that is not today (PBIs 47 and 48, owner 2026-12-30)
- **Delivers:** after ⏸ or ✓ the sheet asks **When did you start and end?** with the start and the end, each in a time box, and the time worked shown before Save. One tap, **Yes, HH:MM–HH:MM**, keeps both. A new end moves the plan's done time and the window's clock-out with it. On a day before today a plan not done shows **⏱ Add time**, which asks Started and Ended (the window's times as the guess) and logs that session.
- **Why:** owner 2026-12-30: the sheet "is only asking when started. It should instead ask when the task was actually started and ended." And: "there is no clocking button when not start and finish times are added for the plan, why?" Why: ▶ clocks in now, so it only shows on today's date; on any other day a plan had no way to log time.
- **Scenarios:** Completing asks when it started and ended; a past day's plan gets Add time (phone and desktop); Completing a plan later, I set the real end and the time worked follows it; A plan on a past day gets its time with Started and Ended, never in the future or overlapping.
- **Touches:** packages/domain/src/focus.ts (editSession end, addSession), apps/web/src/views/StopNote.tsx (RealStartSheet, AddTimeSheet), apps/web/src/views/Windows.tsx, tests/domain/startend141.test.ts, tests/e2e/startend141.e2e.test.ts, tests 113, 115, 116, 117 and helpers (new sheet wording).
- **Decision:** ADR-0019 amendment 101
- **Rollback:** revert this slice's commit; sessions saved by it are ordinary sessions and stay readable by the previous build.
- **Not in this slice:** a future day still has no ▶ or Add time (time can't be logged ahead); a closed window's plans stay read-only.

## Slice 142: Start now on a later day's plan (owner 2026-12-31 "Start now on future days")
- **Delivers:** on a day after today, a plan not done shows ▶. It asks **Start now?**, saying the plan's day, the window it will go into (the one running now) or that no window is running, and the time the clock starts. **Move to today and start** moves the plan to today the same way ⇢ does, at this minute, clocks in, and shows today. **Cancel** leaves it where it was.
- **Why:** after slice 141 a future day still had no way to start a plan; the owner chose "Start now on future days".
- **Scenarios:** A plan planned for tomorrow starts now, moving to today first (phone and desktop); Starting tomorrow's plan now moves it into the window running now and clocks in; With no window running, it moves to today without a window and still clocks in.
- **Touches:** packages/domain/src/focus.ts (`startNowFrom`, using `moveTo`), apps/web/src/views/Windows.tsx, tests/domain/startnow142.test.ts, tests/e2e/startnow142.e2e.test.ts.
- **Decision:** ADR-0019 amendment 102
- **Rollback:** revert this slice's commit; a plan started this way is an ordinary moved and clocked-in plan.

## Slice 143: Scan a receipt into a store run (PBI 45, owner 2026-12-29)
- **Delivers:** on a store run (the plan sheet or the row's 🛒 list), **📷 Scan receipt** takes a photo and reads it on the phone. Nothing is sent: the reader (Tesseract) and its English data come from NORTH's own site and stay on the phone after the first scan. Every line is listed with its price and purchase class to check and fix, plus the store, subtotal, tax and total. The lines are checked against the receipt's own subtotal (or its total less tax), and subtotal plus tax against the total; any difference is shown and **Approve** says "with the difference". Approve adds each line as bought, with its class, plus the tax, so they count in today's spending and show under Spent today. Classes start from a fixed list (Groceries, Household, Personal care, Health, Electronics, Clothing, Other), **+ New class…** makes one of my own, and a class I set is learned for the next receipt. The receipt (lines, classes, the text read) is kept on its store run; the photo is not kept.
- **Why:** the owner's PBI 45; the owner chose the on-phone reader over an AI vision service (free, private).
- **Scenarios:** I scan a store run's receipt, check its lines against its total, and approve them as spent today (phone and desktop, the real reader on a made-up receipt); The lines read from a receipt add up to its printed subtotal and total, or the difference is shown; Each line gets a purchase class, learned from my corrections, and approving adds the lines as bought.
- **Touches:** packages/domain/src/receipt.ts (new), actions.ts, plan.ts, windows.ts, apps/web/src/ocr.ts (new), apps/web/src/components/ReceiptScan.tsx (new), ActionItems.tsx, views/PlanParts.tsx, Windows.tsx, WindowPage.tsx, public/sw.js, vite.config.ts, tests/domain/receipt143.test.ts, tests/e2e/receipt143.e2e.test.ts.
- **Decision:** ADR-0019 amendment 103
- **Rollback:** revert this slice's commit. Approved receipt lines stay as ordinary priced, bought store-run items; the kept receipts are an unused field.

## Slice 144: Money's numbers count each amount once (asks review step 1, owner 2026-12-31)
- **Delivers:** the four wrong numbers the number check found against the owner's own file. (1) A balance entered for an account on a date already holds what was paid before that date: only the latest balance and what comes on or after its date move the account, so card payments before it are no longer added again to Cards owed (and By Dec 31). (2) Money's This year starts at the first record, as Your year and the import's year already did, so a year is never twelve months of bills against four months of pay; the heading says "since <date>, your first record". (3) Money back in with the category "refund" is a refund (less spending on its trip), not income, also for refunds already imported as income. (4) A priced stay is paid by real payments that name its city, fall between 60 days before check-in and check-out, and add up to its price (to the cent or within 1%): the payments count and the stay's own price is not added again. Nothing stored is changed or removed; only the sums are.
- **Why:** asks review step 1 (the number check) found Cards owed, By Dec 31, This year and the trip totals wrong; the owner chose "Fix wrong numbers".
- **Scenarios:** Money's numbers match my file: cards owed, by Dec 31, the year and trips (phone and desktop, a synthetic file); A balance entered on a date already holds what was paid before it; The year starts at my first record on both year screens, and a refund is less spending, not income; A stay paid by payments that add up to its price is counted once.
- **Touches:** packages/domain/src/ledger.ts (balanceStarts, postingCounts, isRefund), forecast.ts, reconcile.ts (stayPaidByTransactions), yearview.ts (recordsSince), moneyview.ts, apps/web/src/derive.ts, components/MoneyView.tsx, tour/steps.ts, tests/domain/numbers144.test.ts, tests/e2e/numbers144.e2e.test.ts, tests/e2e/money140.e2e.test.ts (the year heading's new words).
- **Decision:** ADR-0019 amendment 104
- **Rollback:** revert this slice's commit. No data was written by it, so the old sums return as they were.

## Slice 145: Three answers on top of Money (asks review step 2, owner 2026-12-31 "Add 3 lines on top")
- **Delivers:** Money opens with three lines above the slice 140 page, which stays as it was. **Left today**: the daily limit less what is spent today, with what it went on ("of $60 limit · Lunch $18.50 so far"); no limit reads "—" with Set a daily limit, never $0; it answers for today whichever span is picked. **Until payday, <day>** (or Until month end with no payday in sight): checking and cash with the date of each balance, less each bill and planned card payment due before payday; tap for the sum, line by line, with "Is $X still right? Update balance". A checking balance not entered yet reads "—" with Add it. **Watch**: how many things need a look (a balance older than two weeks, a card due with nothing planned, a line that looks like a monthly bill); tap for each with its action (Update balance, Plan $X on <day>?, Monthly bill / Not a bill), each with Undo. Under You have, **Balances as of** gives each account's latest record date, or "not entered yet".
- **Why:** asks review step 2 ("Money in 3 lines"). The Dec 30 page already had spent against the limit and free to payday; missing were the Watch line, an as-of date on each balance, and the sum behind until payday. Owner chose to add the lines on top rather than replace the page.
- **Scenarios:** Money opens with Left today, Until payday and Watch, each with where it came from (phone and desktop); Until payday is cash as of its date less each bill due before payday, and tapping shows the sum; Each balance says how old it is, and one with no record is unknown, never $0.
- **Touches:** packages/domain/src/moneycalm.ts (balanceAsOf; Safe gains cash and bills), apps/web/src/components/MoneyTop.tsx (new), components/MoneyView.tsx, styles.css, tour/steps.ts, tests/domain/money145.test.ts, tests/domain/calm133.test.ts (the safe result now carries its sum), tests/e2e/money145.e2e.test.ts.
- **Decision:** ADR-0019 amendment 105
- **Rollback:** **Hide the 3 lines on top** (bottom of Money) hides them on this device, and Show brings them back; or revert this slice's commit. Nothing is stored differently, so no data can be lost.
- **Not in this slice:** pending vs cleared money and a "Yes, still right" answer that records the check (asks review step 6); the four drill buttons of the review's sketch, since the owner kept the Dec 30 page under the lines.

## Slice 146: Timeline folds empty runs (asks review step 3, owner 2026-12-31 "Start step 3")
- **Delivers:** in the Timeline story at Week, Month and Year, two or more empty days, weeks or months in a row read as one line: "Apr 1 – Dec 31 · 9 months, nothing planned · Open ›". Tap it to open the rows under it (indented), tap again to fold. The day, week or month under way never folds, a single empty one stays as it was, and the Day scale (one line per window) does not fold. **Show every line** under the story turns folding off on this device.
- **Why:** asks review step 3: "Runs of empty days, weeks or months become one line." A year with one trip read as twelve lines of "Nothing planned".
- **Scenarios:** Empty weeks and months in the Timeline fold into one line I can open (phone and desktop); Two or more empty weeks in a row read as one line, and the week under way never folds; Empty months fold on either side of the plans, and a single empty one stays as it is.
- **Touches:** packages/domain/src/focus.ts (foldStory, StoryRow), apps/web/src/views/Focus.tsx (StoryView), styles.css, tour/steps.ts, tests/domain/fold146.test.ts, tests/e2e/fold146.e2e.test.ts.
- **Decision:** ADR-0019 amendment 106
- **Rollback:** **Show every line** (under the Timeline story) on this device; or revert this slice's commit. It only changes how the list is drawn, so no data can be lost.
- **Not in this slice:** folding past weeks that do have plans behind a "Show past" tap (in the review mockup's caption, not in the step's text); the Timeline list view's "No plans" cells.

## Slice 147: Real time worked (asks review step 4, owner 2026-12-31 "Start step 4")
- **Delivers:** on Today, a window under way for 10 minutes or more, with open plans, where nothing has been timed since it started and nothing runs anywhere, asks **Working on <plan>?** (a list when it holds more than one): **Started at <window start>** clocks in from then (marked as set by you), **Just now** clocks in now, **Not yet** stops asking for that window on this device. The Timeline story shows **Planned X · Worked Y** for the day, week, month or year, with "Z timed with ▶ · W set by you (a start or end fixed by hand)".
- **Why:** asks review step 4: "A nudge when a window starts and nothing is running, start and end times on every ✓ and ⏸, and planned vs worked shown side by side." Start and end times on every ⏸ and ✓ were built in slices 117 and 141; the nudge and planned vs worked were missing.
- **Scenarios:** A window under way with nothing timing asks what I am working on, and Timeline shows planned and worked (phone and desktop); A window under way for 10 minutes with nothing timing asks which plan I am working on; Started at the window's start counts from then, marked as set by me; Just now is timed; Worked counts real minutes, timed and set by me, beside planned.
- **Touches:** packages/domain/src/focus.ts (workedBetween, startNudge, startFromNudge), apps/web/src/views/Windows.tsx, views/Focus.tsx (StoryView), styles.css, tour/steps.ts, tests/domain/worked147.test.ts, tests/e2e/worked147.e2e.test.ts.
- **Decision:** ADR-0019 amendment 107
- **Rollback:** **Not yet** silences the question per window; revert this slice's commit to remove both. A nudge answer is an ordinary work session, readable by the previous build, so no data can be lost.
- **Not in this slice:** "earned" (time as currency, the time bank and offers) still counts the planned minutes of plans done; Worked is shown beside it, not in its place. No phone notification for the nudge (the app asks when it is open).

## Slice 148: Schengen close-out (asks review step 5, owner 2026-12-31 "Start step 5")
- **Delivers:** with no past stays and no border count, the Schengen card, the Timeline band, the Today line, Money's trip list, a trip goal and the older Today metric show **Days left today: —** (or "past stays not in NORTH yet") instead of a misleading 90, with **Add them** (opens Money › Import), **Enter the count from a border stamp** and **Not in the area in the last 180 days** (a count of 0 today). A **border count** (for example "60 used on 1 May") is kept with Undo and Remove; NORTH counts from it everywhere (missing days are taken as the latest free days up to that date, extra days dropped oldest first) and says how far your own stays differ. **Try dates** (Trips card, the Today line's card, Timeline band, Money's trip list) checks enter and leave days with 0 to 3 spare days (2 by default, kept on this device): fits or the day it goes past, must leave by, the first dates that fit (one tap to try them), and when a full 90 is back. Nothing is saved unless you choose Plan this visit (window and trip, with Undo). The band's dates carry years and it shows Must leave by (in the area) and Next full 90 from.
- **Why:** asks review step 5: the owner's phone showed 90 days left while their own record gave a much lower number, because the past stays were not in the app on the phone; dates on the band had no years; the border officer's count and trying dates with a buffer were missing.
- **Scenarios:** Unknown past shows a dash, a border count is used and checked, and dates can be tried with a buffer (phone and desktop); No past stays means NORTH does not know the count; A higher border count adds the missing days as the latest free days before it; A lower border count drops the oldest days in its 180 days and says so; A matching count changes nothing; A stay that fits keeps the spare days and says when to leave; A stay past the line names the day and the first dates that fit.
- **Touches:** packages/domain/src/schengencount.ts, schengentry.ts (new), index.ts, mydata.ts, packages/test-fixtures (Workspace.borderCounts), apps/web/src/derive.ts (allPresence with today and counts), components/BorderCount.tsx, TryDates.tsx (new), SchengenCard.tsx, SchengenPlaces.tsx, PlanVisit.tsx, views/Windows.tsx, Plan.tsx, Goals.tsx, Today.tsx, store.tsx, sync.ts, reminders.ts, cloud.ts, styles.css, tour/steps.ts, tests/domain/count148.test.ts, tests/e2e/count148.e2e.test.ts, tests/e2e/schengen129.e2e.test.ts (years on the band, Try dates from Money).
- **Decision:** ADR-0019 amendment 108
- **Rollback:** Remove this count (or Undo) takes a border count away; revert this slice's commit to remove the feature. Border counts are a new optional list; the previous build ignores it, and no stay, trip or window is changed, so no data can be lost.
- **Not in this slice:** NORTH cannot reach the owner's phone data: the past stays still need to be imported there (Add them) or a border count entered. Try dates is not on the Goals list (a goal card is one button; its days use the same count).

## Slice 149: Money home (owner's Money design, 2026-12-31 "Starts, and continue with all A, B and C")
- **Delivers:** on top of Money: a **net worth ring** (every account, cards owed apart) with **Update balances**; **Found for you** (income NORTH finds in imported bank records: who pays, how often, what kind; a raise or a stop on a known income; Yes or No, asked once); four tiles (in, out, owed on cards, kept, each a month); **Income** per hour, day, week, month, quarter or year with the total, each income editable (pay, how often incl. twice a month, kind, hours a week, start, stop with why, Stop it today, Start it again) and **+ Add an income**; **Cards** with owed (credit) or available (debit), moved by every expense paid with them, tap to set the balance, **+ Add a card**; **Try a what-if** (more income, less spending, a goal) over 12 months, saved nowhere; **Where it goes this month**. **Paid with?** on Add an expense and on plan costs: same card as last time, another card, cash, or a new card (name, credit or debit, owed or available before this expense), with the balance after this expense and **Not right?** to fix it. The "Previous Money view" link is removed.
- **Why:** the owner's Money feedback: incomes and their kinds could not be edited, and everything had to be tracked by hand; the owner's mockup (ring, breakdown, forecaster, cash flow) and table (desktop and phone).
- **Scenarios:** Money tracks my income, cards and net worth for me (phone and desktop); Twice a month pays on both days; NORTH reads how often pays come and guesses their kind; A new income is found and asked once; A raise and a stop are found on a known income; Rates from hour to year; An income's pay, rhythm, kind, start and stop change and nothing else; Card expenses move balances after they were set; Net worth ahead.
- **Touches:** packages/domain/src/moneyhome.ts (new), recurrence.ts (monthly day2), moneystory.ts (24 a year), plancosts.ts (cardId), index.ts, mydata.ts, packages/test-fixtures (Workspace.moneyAsk), apps/web/src/derive.ts (moneyBalances), components/MoneyHome.tsx, CardAsk.tsx (new), MoneyView.tsx, DaySummary.tsx, PlanCosts.tsx, editors.tsx (twice a month label), store.tsx, sync.ts, styles.css, tests/domain/moneyhome149.test.ts, tests/e2e/money149.e2e.test.ts, tests/e2e/money140.e2e.test.ts (link removed).
- **Decision:** ADR-0019 amendment 109
- **Rollback:** revert this slice's commit. `moneyAsk` and `cardId` are new optional fields the previous build ignores; found incomes are ordinary income rules and balances ordinary opening-balance records, so no data can be lost.
- **Not in this slice:** NORTH finds income only in records already in the app (an imported bank file or entered records); it has no live bank link. Card balances move with expenses added in NORTH, not with a card's own statement until it is imported. The what-if has no "make this my plan" button (it changes nothing, as the canvas says).


## Slice 150: Time as currency on the Plan view (FEAT-PLAN-002 part 1, 2026-12-31 "Starts, and continue with all A, B and C")
- **Delivers:** every plan has a **kind of time** (Deep work, Focused admin, Learning, Shallow work, Recovery, Buffer) and a **multiplier** (0.5× to 1.5×; Recovery 0×), set on the plan or guessed from its words and window, and an optional **Worth to you**; each plan row shows one chip, money · time · kind (e.g. "$45 · 2h · Deep 1.4×"); each window adds up "Xh worked · Y EH · $Z of time"; a **mini bar** on Today: free time left, what it is worth, productivity; the **time dashboard**: time wealth, your productive hour, time spent today, productivity 0–100, spent vs budget by kind for a day, week, month or year (tap a kind for its plans) with alerts, this week's heatmap, free effective hours for 30 days, best return and time sinks, and **Set my hourly value and budgets**.
- **Why:** the owner's Plan View + Time as Currency design and feature (PBI-4, PBI-5, PBI-6): see money and time together and where time goes.
- **Scenarios:** I see money and time on every plan, the free time left and what my time is worth (phone and desktop); Each plan has a kind of time and a multiplier, yours or a simple guess; A plan shows money and time on one chip; Free time is the waking day less fixed commitments; Today counts spent, effective hours, score and what is left; A span adds up by kind against the budget and warns; Your hourly value is yours, else your income's; Wealth ahead, the best return and the time sinks.
- **Touches:** packages/domain/src/timecurrency.ts (new), plan.ts (timeKind, mult, worthMinor), index.ts, mydata.ts, packages/test-fixtures (Workspace.timeMoney), apps/web/src/components/TimeMoney.tsx (new), views/PlanParts.tsx, views/Windows.tsx, store.tsx, sync.ts, styles.css, tour/steps.ts, tests/domain/timecurrency150.test.ts, tests/e2e/time150.e2e.test.ts.
- **Decision:** ADR-0019 amendment 110
- **Rollback:** revert this slice's commit. `timeKind`, `mult`, `worthMinor` and `timeMoney` are new optional fields the previous build ignores; nothing else is stored, so no data can be lost.
- **Not in this slice:** multi-select and bulk actions, keyboard shortcuts, the dense timeline layout (slices 151 and 152). Time value is a guide: it moves no money.

## Slice 151: Select many plans, bulk actions, Undo and More (FEAT-PLAN-002 PBI-1, 2, 7, 2026-12-31 "Starts, and continue with all A, B and C")
- **Delivers:** **☑ Select plans** (or hold a plan on a phone) puts a box on every plan; tapping a plan then selects it. A **bulk bar** at the bottom lists the plans selected (each with ×, and Clear), **✓ Complete N**, **Delete…** (asks once) and **Bulk edit…**: status, a planned cost for each plan or per hour planned, reschedule to a day with start and end, or move to a window, then **Apply to N items**; a change that makes no sense is refused with the reason. Every change made here (bulk, the done box, rename, repeat, split, dragging a plan to another window) shows **Undo** for 10 seconds. **⋯ More** on each plan: Rename in place, Select, **Split remaining time** (the plan keeps the minutes worked; a new plan "(rest)" right after it holds the rest) and **Make it repeat**. Drag a plan by its grip onto another window to move it there. On a computer: **J/K** move between plans, **Enter** opens, **Space** selects, **C** completes, **Esc** clears.
- **Why:** the owner's Plan View design and feature (PBI-1 multi-select and bulk, PBI-2 quick actions, PBI-7 keyboard and Undo).
- **Scenarios:** I select several plans and change, complete or delete them at once, with Undo (phone and desktop); More on a plan renames it, makes it repeat and splits the remaining time (phone and desktop); On a computer the keyboard moves, opens, selects and completes plans; Several plans change status, cost, day or window at once; A bulk change that makes no sense is refused; Selected plans are deleted from their windows; Split remaining time keeps what was worked and moves the rest to a new plan; Convert to recurring and move focus with the keyboard.
- **Touches:** packages/domain/src/bulk.ts (new), index.ts, apps/web/src/components/BulkPanel.tsx (new), views/Windows.tsx, styles.css, tour/steps.ts, tests/domain/bulk151.test.ts, tests/e2e/bulk151.e2e.test.ts.
- **Decision:** ADR-0019 amendment 111
- **Rollback:** revert this slice's commit. Nothing new is stored: bulk changes write the same plan and window fields as before, so no data can be lost.
- **Not in this slice:** the dense timeline layout (slice 152).

## Slice 152: Today as a dense timeline (FEAT-PLAN-002 PBI-3, 2026-12-31 "Starts, and continue with all A, B and C")
- **Delivers:** **Cards | Timeline** on Today, kept on this device only. The timeline shows each window with an **hour gutter**, a header that **folds** it to one line ("1 of 2 done · 2h planned · 40m worked"), and one **chip** per plan coloured by its kind of time, with **✓**, **▶/⏸** and its money · time · kind; tapping a chip opens the plan. A **legend** names the kinds of time used that day. On a computer, drag a chip onto another window ("Drag plan here"). The time bar stays on top; select mode, Undo and the keyboard work the same.
- **Why:** the owner's Plan View design (PBI-3 dense timeline, compact window cards).
- **Scenarios:** I switch Today to a dense timeline, fold windows and work from the chips (phone and desktop); The layout is saved on this device and is the cards unless I chose the timeline; A window shows the hours it covers in the gutter; A folded window says in one line how far it got; The legend shows the kinds of time used that day, in order.
- **Touches:** packages/domain/src/dense.ts (new), index.ts, apps/web/src/views/Windows.tsx, styles.css, tour/steps.ts, tests/domain/dense152.test.ts, tests/e2e/dense152.e2e.test.ts.
- **Decision:** ADR-0019 amendment 112
- **Rollback:** revert this slice's commit. The only thing stored is `north.plan.layout` in this browser; the previous build ignores it. No plan data changes.

## Slice 153: Data storage as a graph (FEAT-DS-001 PBI-1, PBI-2, PBI-6, 2026-12-31 "Starts, and continue with all A, B and C")
- **Delivers:** a **Data storage** card first in Settings. A graph with **Current workspace** in the middle and every place the data lives around it: **This device** (round), **NORTH server** (rounded square), **Other devices** (larger), **Backup** and **Shared workspace** (greyed out, not available yet). Each link shows **Synced / Pending / Conflict / Offline / Not connected** (a coloured dot on a phone, with the legend). Zoom −, fit and +. Stat tiles: sync status, data sources, links, data on this device. Tapping a node opens its panel (a bottom sheet on a phone): state, what it is, a summary (records, size, schema version, encryption, last sync) and its actions: save a backup, see what is stored, **Sync now** (or **Resolve: sync and merge**), **Use this copy on this device** (with Undo), **Disconnect** (nothing deleted on the server), set up the server or link a device. Tapping the middle lists every source. Every action goes into a **Data activity** log on this device (last 200).
- **Why:** the owner's Data Storage Plug-in-Play design (Figure 1) and feature file.
- **Scenarios:** I see every place my data lives and open each one (phone and desktop); I sync now, see my other device and disconnect, from the graph; Every source is a node with its state; Link states follow the server and the backup; The activity log keeps the newest 200.
- **Touches:** packages/domain/src/datagraph.ts (new), index.ts, apps/web/src/components/DataGraph.tsx (new), devicesync.ts (`syncNow`), store.tsx (`safety.keep`), views/Settings.tsx, views/Money.tsx (`noteBackup`), components/MyData.tsx, styles.css, tour/steps.ts, tests.
- **Decision:** ADR-0019 amendment 113
- **Rollback:** revert this slice's commit. It stores only `north.data.audit` and `north.backup.last` in this browser; the previous build ignores them. No workspace data changes.

## Slice 154: Kill The Data, and wiping one source (FEAT-DS-001 PBI-3, PBI-4, 2026-12-31 "Starts, and continue with all A, B and C")
- **Delivers:** a red **Kill the data** button in the Data storage card and in the workspace panel. It opens "Export everything. Protect it. Then wipe it all. Permanently." (Figure 2): Markdown, CSV and HTML reports, each with a Download button; **Protect your exports** (password with show/hide, a strength meter, "Make a strong password for me" shown once; AES-256); **Download all (zip)**, **Email to me** (when an email is confirmed) and Google Drive (shown, not connected). **Process overview** 1 Generate exports, 2 Password protect, 3 Deliver to you, 4 Wipe all sources, ticked as each is done. **Confirm deletion** unlocks only after delivery and "I have the files": type **KILL**, the **NORTH passphrase**, and "I understand this will permanently delete all my data with no recovery possible"; **Cancel** or **Start export & wipe**. The wipe deletes the server copy and everything NORTH's server keeps for me first (stops, deleting nothing, if that fails), then this device. Each file is a self-contained page that opens in any browser with the password. From the device and server nodes, **Wipe this device only** / **Wipe the server copy only**, after a mini export and typing WIPE.
- **Why:** the owner's Data Storage Plug-in-Play design (Figure 2) and feature file: generate, password, deliver, then wipe, in that order.
- **Scenarios:** I export everything, lock it with a password, save it, and only then wipe it all (phone and desktop); I wipe only the server copy from its node, after a mini export; Wipe this source only deletes the synced copy and Kill The Data deletes everything kept for me (server); Each export is locked with my password and opens only with it; The reports hold every collection, and CSV cells cannot run as formulas; The password meter and generator.
- **Touches:** packages/storage/src/datapack.ts (new), packages/domain/src/dataexport.ts (new), index files, apps/web/src/components/KillTheData.tsx (new), DataGraph.tsx, store.tsx (`checkPassphrase`), api/_lib/core.js (`data/erase`), api/_lib/email.js (zip attachment name), styles.css, tour/steps.ts, tests.
- **Decision:** ADR-0019 amendment 114
- **Rollback:** revert this slice's commit. Nothing new is stored. The `data/erase` route only runs when the owner confirms a wipe.

## Slice 155: Import Data Package (FEAT-DS-001 PBI-5, 2026-12-31 "Starts, and continue with all A, B and C")
- **Delivers:** **Import a data package** in the Data storage card and the workspace panel, and **Start from a data package** on first launch (it makes the vault, then opens Settings with the dialog). Choose the north-data zip or any one of its locked files, type the export password: NORTH unlocks, checks and maps it and shows what would change per kind (in the package, new, already here, different), with examples of what differs. A workspace that already has data chooses **Merge** (add what is new; per kind keep what is here or use the package) or **Replace** (type REPLACE). Re-type the NORTH passphrase, then a safety copy is kept, the data comes in, the graph and every tab show it, and **Undo the import** puts it all back. A package whose ledger does not add up is refused before anything changes. Every step is in the activity log; the export password is never kept.
- **Why:** the owner's Data Storage Plug-in-Play feature file, PBI-5: restore a data package into any workspace, from onboarding and from Settings, with validation, mapping, conflict resolution and progress.
- **Scenarios:** I import my data package into a new workspace and everything comes back (phone and desktop, and unit); A wrong password or a file that is not a NORTH package is refused, and nothing changes; When this workspace already has data I see what is new, the same and different, and choose per kind; Replace needs REPLACE and my passphrase, and Undo puts my data back (phone and desktop, and unit); Device settings and secrets never come from a package.
- **Touches:** packages/domain/src/dataimport.ts (new), domain index, apps/web/src/components/ImportPackage.tsx (new), DataGraph.tsx, App.tsx (onboarding button), styles.css, tour/steps.ts, tests.
- **Decision:** ADR-0019 amendment 115
- **Rollback:** revert this slice's commit. Nothing new is stored; an import is undone in the app with Undo the import (the safety copy).

## Slice 156: The window card (FEAT-PLAN-002 Figure 1, 2026-12-31 "I don't see plan mode being updated")
- **Delivers:** Plan opens with the window in focus (running now, else the next one today) as one dense card, drawn after the design's Figure 1: Daily Plan and the date, the kind of time in focus, a ring of done (weighted by priority), TIME WINDOW with the start and end, total and planned time with a thin bar, a plan table (drag handle, kind dot, title with a pencil to rename, status, cost with a pencil, details), + Add plan item, and one action row for the chosen plan: Complete, Pause, Start or Resume, Add Cost, Reschedule, More. The list folds for an ultra-compact card. Select several puts a box on each row and the bulk panel (BULK SELECT, BULK EDIT open, Apply to N items) beside the card on a computer and below it on a phone.
- **Why:** the owner said Plan did not look updated: the earlier slices added pieces to the old screen instead of the Figure 1 card.
- **Scenarios:** The window in focus is one dense card with a ring, its time, a plan table and one row of actions (phone and desktop).
- **Touches:** apps/web/src/components/PlanCard.tsx (new), views/Windows.tsx, components/BulkPanel.tsx, styles.css, tour/steps.ts, tests (card156 new; bulk151 opens with bulk edit shown).
- **Decision:** ADR-0019 amendment 116
- **Fix 2027-01-01 (owner: action row not tappable):** when every plan in the window is done the card still chooses one, so Add Cost, More and Reopen (Complete turns into Reopen) work; the note no longer says to add a plan.
- **Rollback:** revert this slice's commit. Nothing new is stored.

## Slice 157: The timeline with time currency (FEAT-PLAN-002 Figure 2)
- **Delivers:** Timeline drawn after the design's Figure 2: each window block has a time pill and a cost pill, each plan chip shows its kind of time with its multiplier, its cost and its time, a footer has the legend, "Drag plans between blocks" and + Plan, + Break, + Focus session. Beside it (a strip under it on a phone) the Time Currency panel: hours left with the share of the day, time value left at your hourly rate with the share of the day's value, focus-weighted productivity, Resets in, Complete now and Pause day for the plan that is timing, and View time currency history (the time dashboard). The window card stays the Cards view.
- **Why:** the owner said Plan did not look updated; Figure 2 is the second screen of the redesign.
- **Scenarios:** The timeline shows blocks with time and cost, chips with kind and cost, and the Time Currency panel (phone and desktop).
- **Touches:** apps/web/src/components/TimeMoney.tsx (TimePanel), views/Windows.tsx, styles.css, tour/steps.ts, tests (tl157 new).
- **Decision:** ADR-0019 amendment 117
- **Rollback:** revert this slice's commit. Nothing new is stored.

## Slice 158: The time dashboard (FEAT-PLAN-002 Figure 3)
- **Delivers:** the time dashboard drawn after the design's Figure 3, wide on a computer: four KPI tiles (time wealth balance in effective hours with its dollar value, your productive hour, time spent today with its share of the waking day, a productivity gauge out of 100), time spent vs budgeted as a bar pair per kind of time (Day, Week, Month, Year; tap one for its plans), the week's heatmap with day names and a key, the 30-day availability forecast as an area with its daily figure, and recent plans as ROI cards (time invested, output value, ROI, a return badge) with time sinks under them.
- **Why:** Figure 3 is the third screen of the Plan redesign the owner asked to match.
- **Scenarios:** The time dashboard shows balance, rate, time spent and a productivity gauge, with spent vs budget, heatmap, forecast and ROI cards (phone and desktop).
- **Touches:** apps/web/src/components/TimeMoney.tsx, styles.css, tour/steps.ts, tests (dash158 new; time150 reads the ROI card).
- **Decision:** ADR-0019 amendment 118
- **Rollback:** revert this slice's commit. Nothing new is stored.

## Slice 159: Time as currency in plain words
- **Delivers:** the owner's 2027-01-01 fixes. "EH" becomes "focus h" everywhere. The time dashboard opens with a plain sentence (free time left, what it is worth at your hour, time worked) and "these dollars are what your time is worth, not money in your account", with "How is this worked out?" (your hour, focus hours by kind, worth, productivity). Tiles are reworded: "Free time ahead · today + 30 days" in real hours, "estimated: your income ÷ 40 h a week", "Worked today … of 16h 30m awake", and an empty gauge says it shows once you work on a plan. The time bar and panel drop the second "$" (⌛ ≈$234 "your free time's worth"). The Today tile "Time left" is now "Plans left" and shows "1h 12m" so it fits a phone and is not mixed up with free time left.
- **Why:** owner: EH and "time value left" were hard to read, and "$ $234" next to "Money left" looked like money.
- **Scenarios:** Time as currency is told in plain words, never mistaken for money to spend (phone and desktop).
- **Touches:** TimeMoney.tsx, GlanceRow.tsx, Windows.tsx (ledger wording), styles.css, tour/steps.ts, tests (dash158, time150, tl157, glance125).
- **Decision:** ADR-0019 amendment 119
- **Rollback:** revert this slice's commit. Nothing new is stored.

## Slice 160: Planned vs used time in place of time worth
- **Delivers:** the owner's 2027-01-01 follow-up: the time bar and the Time Currency panel drop the dollar worth of free time. They show planned time used against planned time today (for example "1h / 30m planned time used · 200% (over plan)") and the hours of the day not planned yet (free waking time left less planned work still to do). The dashboard sentence now starts from planned, used and unplanned time; dollar figures stay only inside the dashboard, marked as worth, not money.
- **Why:** owner: the free time worth was overkill and confusing.
- **Scenarios:** Today shows planned time used and the hours not planned yet, with no dollars (phone and desktop).
- **Touches:** TimeMoney.tsx (dayPlan, TimeBar, TimePanel, dashboard sentence), tour/steps.ts, tests (dash158, time150, tl157).
- **Decision:** ADR-0019 amendment 120
- **Rollback:** revert this slice's commit. Nothing new is stored.

## Slice 161: A plan cost asks how often it comes back and who it is paid to
- **Delivers:** owner bug 2027-01-01 (rent $1,918.72 added as a plan cost was never asked how often or where). Adding a cost to a plan now asks "How often does this cost come back?" (Once, Weekly, Every 4 weeks, Monthly, Yearly; Once by default) and, when it repeats, "Paid to (optional)". The add button sits under the questions and names the choice ("Add spent cost · monthly"). A repeating cost becomes a committed bill in Money from the next due day, paid from the card it was paid with (a credit card stays on its card; debit, cash or none is checking), named "Rent → Landlord". The cost line says "Repeats monthly · to Landlord". A cost added as Once can be made to repeat by tapping it; one that repeats says to change or stop the bill in Money → Recurring commitments.
- **Why:** owner: "This information is vital for the money tab number."
- **Scenarios:** A plan cost asks how often it comes back and who it is paid to, and a repeating one becomes a bill in Money (phone and desktop).
- **Touches:** packages/domain/src/plancosts.ts (ruleId, repeat, payTo), packages/domain/src/repeats.ts (billAccountId, payTo), apps/web/src/components/PlanCosts.tsx, tour/steps.ts, tests (cost161 new, repeats161 new).
- **Decision:** ADR-0019 amendment 121
- **Rollback:** revert this slice's commit. Bills already made stay in Money → Recurring commitments and can be deleted there; cost lines keep working without the new fields.

## Slice 162: One balance per account, set once
- **Delivers:** owner bug 2027-01-02 ("Checking Balance shouldn't be updated in multiple places"). Money → Update balances, Money → Records → Accounts and the card sheets now show and set the same balance: today's balance for the account, one shared save (setBalances). Accounts shows each account's current balance (not an old opening figure with its own date), says when it was last set, and saves only what changed. A new debit card joins checking and, when checking's balance is already set, reuses it ("Uses the Checking balance you already set") instead of asking again. A debit card's sheet says its balance is the checking balance.
- **Scenarios:** The checking balance is set once and every place shows and changes the same number (phone and desktop).
- **Touches:** packages/domain/src/moneyhome.ts (setBalances), apps/web/src/components/editors.tsx, MoneyHome.tsx, CardAsk.tsx (debitHome), views/Money.tsx, tests (bal162 new; entry, plans80 labels).
- **Decision:** ADR-0019 amendment 122
- **Rollback:** revert this slice's commit. Old opening balances stay in the ledger untouched; balances set since are ordinary balance records.

## Slice 163: Accounts of one kind add up, and duplicates can be combined
- **Delivers:** owner bug 2027-01-02 (two checking and two cash accounts: the starter "Checking" and "Cash" next to the accounts the owner named; "The app should be smart enough to collect all checking account information to a single total"). Update balances and Accounts group accounts by kind with one total each ("Checking · 2 accounts $8,100.00"); the kind is no longer repeated under every name. Money asks "Same account?" when two accounts share a kind: "Yes, combine them" shows which balance is right (the named account's, or both added) and the result, then moves every record, bill, card payment, plan and day cost and the card last used to the kept account and removes the other; Undo puts it back. "No, they're different" keeps both in the total and stops asking. The account you named is kept over a starter one.
- **Scenarios:** Two checking accounts add up to one total, and combining them keeps everything with undo (phone and desktop).
- **Touches:** packages/domain/src/accountmerge.ts (new: kindGroups, samePairs, mergeAccounts), moneyhome.ts (MoneyAsk.notSame), apps/web/src/components/MoneyHome.tsx, editors.tsx, styles.css, tour, tests (same163, merge163 new).
- **Decision:** ADR-0019 amendment 123
- **Rollback:** revert this slice's commit. A combine already done can be undone from its message, or restored from a backup; data is moved, never deleted, except the emptied account's own balance records.
