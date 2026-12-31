# NORTH Release 1: Plan is the app

Status: **approved 2026-12-24, in progress.** Rollback: [rollback.md](rollback.md). Slice 104 (safety net, tabs), slice 107 (navigation) and slice 109 (Show me around, the walkthrough) are built; slices 108, 110, 111 and 112 went to owner bug fixes (closed labels, late shown as faster, tab bar after a return, needs a decision with a window), slices 113 to 119 to the owner's urgent fixes (the real start time, an expense with no window, ✓ and ⏸ right after ▶, confirming every start, head starts), slice 120 to the pressure calendar (PBI 37), slices 121 to 124 to Goals (PBIs 35 and 36, with PBI 7 merged in) slice 125 to the glance row (PBI 6) and slices 126 to 129 to Schengen (PBI 40) and slices 130 and 131 to cards (PBI 38) slice 132 to your year (PBI 39) and slices 133 to 136 to the Money dashboard (PBI 8) slice 137 to an owner bug fix (what was spent today), slice 138 to store runs (PBI 42) and slice 139 to an owner bug fix (plan names on a computer) slice 140 to the Money redesign (PBI 44) slice 141 to start and end times (PBIs 47 and 48) slice 142 to Start now on later days, slice 143 to receipt scanning (PBI 45) slice 144 to the Money number fixes (asks review step 1) slice 145 to the three lines on top of Money (asks review step 2) slice 146 to folding empty runs in the Timeline (asks review step 3) slice 147 to real time worked (asks review step 4) and slice 148 to the Schengen close-out (asks review step 5), slice 149 to the Money home (the owner's Money design), slice 150 to time as currency, slice 151 to bulk actions, slice 152 to the dense timeline (the owner's Plan design), slice 153 to the data storage graph, slice 154 to Kill The Data and slice 155 to importing a data package (the owner's Data Storage design), so the slices still to build move up by forty-nine from their original numbers. Slices 105 and 106 went to owner fixes (costs on rests, status on rests), so the slice numbers below each move up by two when built (105 → 107 … 118 → 120).
Mockups (phone and desktop, synthetic data): [mockups.html](mockups.html). UX research: [ux-research.md](ux-research.md).
Work items: [ADO/tasks-2026-12-24.md](../../ADO/tasks-2026-12-24.md), Epic 4 and PBIs 5 to 17.

## The plan in 20 seconds

| # | Change | Mockup | Slice |
| --- | --- | --- | --- |
| 0 | In-app walkthrough, built first. ⋯ → Show me around plays one sample day on demo data. You can play, pause, go back or forward, jump to any step and exit. Each later slice adds its step. | Tour | 104 |
| 1 | Plan becomes the app. The tabs become Today · Timeline · Money · Trips · Settings. The header buttons fold into one ⋯ menu. What you used in Compass, Goals and Forecast moves into Today and Money; the rest is read-only under ⋯ → Archive for Release 1. | M1 | 105 |
| 2 | A 5-second glance row at the top of Today: Time left · Money left · 1% today · Next. Built in slice 125 (owner-approved design A, 2026-12-28): Time left is the planned work left, Next the next window to start; Time and Money open Today at a glance, 1% today opens each goal. | M2 | 106 |
| 3 | The 1% rule, rebuilt: one rule, a ring, "Do it now" / "Plan it", and a streak with one pause day a week. Merged into PBI 36 (owner, 2026-12-28): the rule and the ring are built in slices 121 to 123; "Do it now", "Plan it" into the next free slot, the pause day and the compounding line are built in slice 124. | M3 | 107 |
| 4 | A Money tab inside Plan: cash "as of", due this week, spent vs limit, "Still right?" checks, and a Needs a check list. | M4 | 108–109 |
| 5 | Decisions as plans: options, conditions, stage, deadline, and the monthly and one-off difference. Real data changes only on Apply. | M5 | 110–111 |
| 6 | Look back ("This week in 10 seconds") and a change log with undo on plans and windows. | M6 | 112 |
| 7b | Productivity lever: set your own % overall, or per window, plan, action item or budget. A math check covers time, effort and money, and offers fixes. | M8 | 114 |
| 7 | A quick capture inbox that turns a typed note into a plan, balance, bill or decision update after you review it. | M7 | 113 |

Each slice is tested first (phone and desktop e2e, plus unit tests that fail on the old code), then passes the `pk slice` gate.
A full regression runs after each slice and again before release.

## What stays exactly as it is

Windows (blocks, timers, the time bank, rests, carry-over, multi-day windows with Days/Budget/Schengen/Velocity), Timeline views,
Trips, the colours and fonts, the encrypted vault, sync, email and the iPhone frame. Compass, Goals and Forecast are **not
deleted**: they stay read-only under ⋯ → Archive in Release 1, and are removed later only with your approval. No stored data is migrated destructively: every new field is optional.

## Not in Release 1

Bank connections, reading email automatically, live apartment or flight search, Schengen what-if dates, a multi-currency rework,
deleting Compass, Goals or Forecast, and AI parsing for capture ("Ask Claude" stays optional).

## The 1% rule (rethought)

- **One sentence:** move each goal 1% of its total effort today. A habit with no target aims for last week's daily average plus 1%.
- **Visible:** a ring in the glance row on Today, the screen you open most.
- **Usable:** "Do it now" starts the remaining minutes as a timer in the current window. "Plan it" adds a block in the next free slot.
- **Kind:** one pause day a week keeps the streak, following Duolingo's streak-freeze lesson. "Met 12 of 14 days ≈ 13% further"
  shows the compounding.
- **Removed:** the separate two-definition card on Goals, and the strip that showed text with nothing to tap.

## Plans and money together

- Money is shown only where it touches a plan: costs on plans and windows (these already exist), bills on their due day, and
  the daily and weekly limit.
- **Trust:** every balance and bill shows its age. Anything older than 14 days asks "Still right?". Anything unconfirmed goes to
  "Needs a check" and stays out of the totals. A blank is unknown, never $0.
- **Decisions:** a plan marked Decision holds options and conditions. Each condition has a status (Needed / Asked / Waiting /
  Met) and a source with a date. A condition that is met never satisfies another one. Apply is the only step that writes to
  Money or Plan.

## Branches and release flow

- **Release 1:** built on `claude/windows-blocks` as today, then deployed to `north` (production) **only after you approve the
  release**.
- **After Release 1:** each feature branch merges into **`test`**, where the full unit and e2e suites and the gates run. It then
  goes to **`dev`**, a preview deploy for you to try, and then to `north` (production) after your approval. `main` is never
  touched.

## Project Kit pipeline

Yes: Release 1 runs through the pipeline. `/proposal` cuts the scope, `/design` writes the spec and the Gherkin, `/build` runs
`pk slice` per slice, then `/test`, `/security`, `/devops` (CHANGELOG, tag `r1`) and `/launch` (with your approval and a rollback
drill). The judge panel needs three non-Anthropic model families. Only one is connected, so that step stays waived and is
recorded as waived. At the end, `docs/release-1/pipeline-report.md` reports what each phase caught, the gate runs and flakes, and
the time spent, honestly, including where the pipeline did not help.

## Revision 1 (2026-12-24, after the owner's questions)

### Where Compass, Goals and Forecast go

Hiding them under Settings was not the best way. Settings is for settings, and a hidden page with outdated data still looks
like something to keep up. The better way is to **move in what is used, then archive the rest**:

| Page | What moves into Plan | What is left |
| --- | --- | --- |
| Goals | The goals and habits list, edited from the 1% sheet (M3) | Nothing else |
| Forecast | Upcoming bills ("Due this week") and one line, "Cash in 30 days", in Money (M4) | The long table and charts |
| Compass | Cash, card, pending and the daily limit in Money (M4) | The income and spending hub |

Whatever is left stays read-only under ⋯ → Archive during Release 1, with Export. If you never open it, it is removed in
Release 2, and only after you agree. No data is deleted at any point.

### In-app walkthrough (PBI 16, built first)

Modern product tours share five rules: they are short, always skippable, show their progress, can be left and resumed, and
are interactive (UserGuiding, Usertour, Appcues, SaaSFrame). NORTH's walkthrough follows them:

- **On or off:** ⋯ → Show me around, and the same switch in Settings. It is off by default and never starts by itself after
  the first run.
- **One scenario:** "A Thursday with a car decision", played on the synthetic demo workspace, so your real data is never
  touched. Exit returns to exactly where you were.
- **Controls:** Play/Pause, Back, Next, a step list to jump to any step, and Exit. Space, the arrow keys and Esc work on
  desktop. It shows "Step 3 of 9" and remembers where you stopped.
- **Focus:** each step dims everything except the part it explains, and you can tap that part to try it.
- **Approvals:** every Release 1 slice adds its own step, and an e2e test plays the whole tour on phone and desktop, so you
  can approve each slice by watching its step.
- **No new library:** it is built from NORTH's own sheets and styles, so it adds no extra dependency.

The mockup page already has a working version of this walkthrough (▶ Start the walkthrough).

### What the ChatGPT history taught, and what it changes

| Lesson from the history | Decision it drives |
| --- | --- |
| You came back again and again with one changed fact ("balance is now…") and asked for the whole picture again | One place for each fact, with an "as of" date. Every view reads from it (M4), and captures land in one inbox (M7) |
| Unknown numbers were often filled with zeros or estimates, and you had to correct them | A blank shows "unknown" and is never counted as $0 (M4, M5) |
| An offer or quote was treated as if it were done or eligible, and you had to challenge it | Conditions are independent. Asked, Waiting and Done are separate stages. Only Apply writes (M5) |
| A plan that changed (destination, dates, cancelled stays) had to keep its history | A change log with undo on every plan (M6) |
| Recurring costs mixed 4-weekly debits, monthly rates and one-offs | Bills keep their real interval, and monthly and one-off differences are shown apart (M4, M5) |
| The ChatGPT redesign was rejected because it replaced your navigation and look, and showed one design, not options | Everything is additive in NORTH's own style, with A/B for each area. Plan stays as it works today |
| The reports were long HTML pages that were hard to approve | A 20-second plan, plus a walkthrough you can watch, instead of long reports |

What this history does **not** change: none of its real names, amounts or bookings go into the repository, fixtures or tests.
Everything uses synthetic data.

## Revision 2 (2026-12-24): lever, unchanged input, demo in the app

### Productivity lever (PBI 17, M8)

- **Levels:** one overall value (1% by default), with optional overrides on a Window, Plan, Action item or Budget. A child
  uses its parent's value unless you set it: action item → plan → window → overall.
- **What the % means:**

  | Lever on | Meaning |
  | --- | --- |
  | Plan or action item | That % of its estimate, per day. 2% of 30 h is 36 min a day |
  | Window | The default for the plans inside it; their levers are checked against its length |
  | Budget | Spend that % under the limit |

- **Math check:** it runs on every change and before saving. It warns, with one-tap fixes, when:
  - the levers inside a window need more minutes than the window has;
  - today's levers need more time than is left in today's windows;
  - the lever cannot finish before the deadline, or finishes so early that the target looks wrong;
  - a budget lever sets a limit below costs already planned or bills due.

  It never saves a warning silently, and a blank estimate is "unknown", never 0.

### How input in Plan Mode changes (M0)

It does not change. These all stay the same and in the same place:

- the quick-add bar;
- + Add block, and Start a window;
- the plan sheet: title, notes, priority, estimate, action items and cost;
- New window for several days;
- the window's Days, Budget, Schengen and Velocity tabs, with + Add cost and Approve.

Release 1 only adds optional rows: Lever (M8), Decision (M5), and Capture in the + button (M7). The one visible move is the
header buttons going into the ⋯ menu (M1).

### Demo mode for the user (M9)

1. ⋯ → Show me around, or the switch in Settings, turns it on. It is off by default.
2. NORTH loads a sample day and shows a "Demo · your data is safe" band. Each step dims the screen except the part it explains.
   A bottom card has Back, Pause/Play, Next, Steps and Exit, and you can tap the lit part to try it.
3. Steps lists every step, marks the ones you have seen, and jumps to any of them.
4. Exit returns to your own data where you were, and offers to resume next time.

### Your current Plan screen (owner check, 2026-12-24)

The window card and every plan row stay as they are: drag handle, checkbox, $ cost, notes count, ❚❚/▶ clock in, ✓ complete
and ⋯. The Do now card (burndown, Stop, Complete, Move…), breadcrumbs, day arrows, Plan ahead and Email windows also stay.
Only the top of the screen changes: Devices, Lock and theme go into ⋯, Timeline/Windows/Trips go to the bottom bar, and
"Goals today" plus "Today at a glance" become one row of 4 tiles, so the window shows on the first screen. M0 in the
mockups shows today and after side by side.

### Walkthrough rebuilt as one day, end to end (owner check, 2026-12-24)

The walkthrough no longer jumps between features. It follows one sample day in 15 steps, each marked Same or New:

1. Open NORTH
2. Tap ＋
3. Start a window: Study, 17:30, 45 min
4. The window on Today
5. Add a plan: Finish the course, 30 h, Feb 28
6. Action items: quiz 2 h, notes 2 h
7. Add a cost: $24, with today's money going from $60 to $36
8. Set the lever: 2% and 5%. The math check warns 48 > 45 min
9. Fix: lengthen to 50 min; everything adds up and the change is logged with Undo
10. The day is ready
11. 17:30 clock in: the Do now card
12. Complete: the ring fills, the streak is 7, and 2 min go to the time bank
13. Money and budget: today, this week, and the trip budget with Add cost and Approve
14. Look back: done, effect on future plans, change log
15. Exit back to your own data

The in-app demo (PBI 16) plays this same scenario.

### Lever calculator: see the numbers before you pick (owner check, 2026-12-24)

When you set a lever on a window, plan or action item, NORTH works out every option first. Each row shows the %, minutes a
day, the finish date, days spare or late, and whether it fits the window. It also states the lowest % that makes the
deadline, and offers to pick for you: "Meet the deadline" or "Fill the window".

- A day = lever × estimate.
- Finish = time left ÷ a day.
- Lowest lever = time left ÷ (estimate × days to the deadline).
- Most that fits = (window length − other levers) ÷ estimate.

Sample: 30 h, Feb 28, window 45 min, items 12 min.

| Lever | A day | Finish | Deadline | Window |
| --- | --- | --- | --- | --- |
| 1% | 18 min | Apr 3 | 34 days late | Fits |
| 1.6% | 29 min | Feb 25 | 3 days spare | Fits |
| 1.8% | 32 min | Feb 18 | 10 days spare | Fits, full |
| 2% | 36 min | Feb 12 | 16 days spare | 3 min over |
| 3% | 54 min | Jan 27 | 32 days spare | 21 min over |

Urgency line: "Every day you skip at 2% eats 1 of your 16 spare days." For a budget lever, the same table shows the limit,
planned costs and what is left. It is step 8 of the 16-step walkthrough.

### You set every lever; NORTH suggests (owner check, 2026-12-24)

Every lever (overall, window, plan, action item, budget) is yours to change at any time through ⋯ → Lever.

- **Raise it** to push yourself and finish sooner.
- **Lower it** to give a task more time for quality. The math check warns you if that would miss the deadline.

Two helpers:

- **Set a finish date:** pick a date and NORTH works out the %. Lever = time left ÷ (estimate × days to the date).
- **Suggestions from what you actually do:** after 3 days ahead of target, NORTH suggests raising the %. After 3 days short,
  it suggests lowering the % or moving the deadline. You choose Raise, Keep or Not now; it never applies itself.

A window lever no longer means "beat your last time". It is only the default for its plans, so the % means one thing
everywhere. The walkthrough is now 18 steps: step 9 is "Set a finish date" and step 17 is the suggestion.

### Reviewing a past day (owner check, 2026-12-24)

This is unchanged. The ‹ › day arrows and the Year › Month › Week › Day breadcrumbs stay at the top of Today, so you can step
back a day at a time or open a week, month or year, as now. A past day shows every window as it was: times, clock in and out,
costs, notes and action items.

Release 1 only adds two things to each window and plan on a past day: its lever result (for example "2%, met") and that day's
changes from the change log. These are walkthrough steps 18 and 19; the walkthrough is now 20 steps.

## Revision 3 (2026-12-24): Data tab, offload to MongoDB, walkthrough covers everything

### Data tab (after Settings)

| Part | What it does |
| --- | --- |
| Live dashboard | Phone and cloud size and record counts, sync state, lock, size by type, and a live feed of every save, sync and load |
| Where it lives | Phone vault (IndexedDB, AES-256-GCM per record) → NORTH server (ciphertext only) → sync copy (Upstash Redis) and offload store (MongoDB Atlas). Tap a box to see its records, size and last read or write |
| Offload | Pick a period (preset or calendar days) and types (windows and plans, costs, notes and action items, emails, trips), then preview the records and MB. The steps are encrypt on the phone → upload → verify every record and checksum → remove from the phone. Nothing is removed if the check fails. The last 30 days, open windows and upcoming plans always stay on the phone |
| Cloud data | Browse by day or type, decoded on the phone. Restore to the phone, or delete with 30 days in Trash. An offloaded past day loads on demand when opened |
| Backup and restore | Backup, restore, restore windows from an email, keep or remove by period, and wipe move here from Settings → Data & privacy, unchanged |

**Encryption (recommended):** data is encrypted on the phone and stays encrypted in MongoDB. It is decoded only on your phone
when you view it, so MongoDB, Atlas and Vercel never hold readable data. This matches today's sync design (ADR-0009, 0021). Storing
readable data in MongoDB would let anyone with the database login read your finances, so it is not proposed.

**What it needs from you:** a MongoDB Atlas cluster (the free M0 tier holds 512 MB) and its connection string saved as
`MONGODB_URI` in Vercel's settings. It is never committed. Tests use a local in-memory MongoDB with synthetic data.

### Status chips stay

Online, Sync on · up to date, 📱 AI assistant on/off, Saved on device and Data as of sit behind the dot next to the title. A problem turns
the dot amber and shows the chip on screen.

### Walkthrough covers every area (39 steps, two chapters)

- **Chapter 1, A day in Plan (1–19):** add a window, plan, action items, cost and lever; the calculator; the math check; clock
  in; complete; money; look back; the suggestion; a past day.
- **Chapter 2, Everything else (20–38):**
  - status chips, Sync and devices, AI assistant;
  - Upload costs and Ask Claude, Plan ahead, Email windows, notifications and quick update;
  - Timeline, Trips and Schengen, search, the ⋯ menu (lock, theme, install, leave demo, archive), Settings;
  - the Data dashboard, where data lives, offload pick and run, cloud data, an offloaded day on demand, backup and restore.
- **Exit (39).**

Rule for every later slice: a feature isn't done until it has a walkthrough step.

## Revision 4 (2026-12-24): tabs never scroll; demos you pick by scenario

### Tabs: everything reachable, nothing scrolls sideways

| Where | Rule |
| --- | --- |
| Phone bottom bar | Exactly 5 fixed slots: Today, Timeline, Money, Trips, **More**. Never scrolls. More opens a sheet with Settings, Data, Archive and Show me around as big tiles |
| Computer | The sidebar lists every tab (Today, Timeline, Money, Trips, Settings, Data). No More |
| Tabs inside a screen (Day/Week/Month, Phone/Cloud/Trash) | Up to 4 options sit side by side at equal width. A 5th or more goes into a "More ▾" list. They wrap; they never scroll sideways |
| Test | On a 320 px wide phone, page width = screen width (no sideways scroll) on every screen |

### Demos: 9 short scenarios instead of one 39-step walkthrough

| # | Demo | Steps |
| --- | --- | --- |
| 1 | Plan a day: window, plan, action items, cost | 8 |
| 2 | Lever and math check: calculator, set a finish date, fix, suggestion | 5 |
| 3 | Do it and look back: notification, clock in, complete, look back | 4 |
| 4 | Review past days | 2 |
| 5 | Money and budgets: costs, daily limit, trip budget, receipts with the assistant | 4 |
| 6 | Sync, devices, AI assistant: status chips, add a device, conflicts, assistant on/off | 3 |
| 7 | Plan ahead and email | 2 |
| 8 | Your data: dashboard, where it lives, offload, cloud data, restore, backup | 7 |
| 9 | Find your way: tabs and More, ⋯ menu, search, Settings, Trips | 5 |

- **Where to find them:** More → Show me around, or ⋯ → Show me around. The list shows ✓ on the demos you've seen.
- **Each demo:** plays 2–8 steps on sample data. Controls are ‹ › ❚❚, Steps, All demos and ✕, and at the end it offers the next demo.
- **Rule:** every new feature joins one demo (or adds one) before it can close.
