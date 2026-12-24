# NORTH Release 1: Plan is the app

Status: **proposed, awaiting owner approval** (2026-12-24). Nothing below is built yet.
Mockups (phone and desktop, synthetic data): [mockups.html](mockups.html). UX research: [ux-research.md](ux-research.md).
Work items: [ADO/tasks-2026-12-24.md](../../ADO/tasks-2026-12-24.md), Epic 4 and PBIs 5 to 15.

## The plan in 20 seconds

| # | Change | Mockup | Slice |
| --- | --- | --- | --- |
| 1 | Plan becomes the app. The tabs become Today · Timeline · Money · Trips · Settings. The header buttons fold into one ⋯ menu. Compass, Goals and Forecast are hidden under Settings → Older pages, and their data is kept. | M1 | 104 |
| 2 | A 5-second glance row at the top of Today: Time left · Money left · 1% today · Next. | M2 | 105 |
| 3 | The 1% rule, rebuilt: one rule, a ring, "Do it now" / "Plan it", and a streak with one pause day a week. | M3 | 106 |
| 4 | A Money tab inside Plan: cash "as of", due this week, spent vs limit, "Still right?" checks, and a Needs a check list. | M4 | 107–108 |
| 5 | Decisions as plans: options, conditions, stage, deadline, and the monthly and one-off difference. Real data changes only on Apply. | M5 | 109–110 |
| 6 | Look back ("This week in 10 seconds") and a change log with undo on plans and windows. | M6 | 111 |
| 7 | A quick capture inbox that turns a typed note into a plan, balance, bill or decision update after you review it. | M7 | 112 |

Each slice is tested first (phone and desktop e2e, plus unit tests that fail on the old code), then passes the `pk slice` gate.
A full regression runs after each slice and again before release.

## What stays exactly as it is

Windows (blocks, timers, the time bank, rests, carry-over, multi-day windows with Days/Budget/Schengen/Velocity), Timeline views,
Trips, the colours and fonts, the encrypted vault, sync, email and the iPhone frame. Compass, Goals and Forecast are **hidden, not
deleted**, and Settings can show them again. No stored data is migrated destructively: every new field is optional.

## Not in Release 1

Bank connections, reading email automatically, live apartment or flight search, Schengen what-if dates, a multi-currency rework,
deleting Compass, Goals or Forecast code, and AI parsing for capture ("Ask Claude" stays optional).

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
