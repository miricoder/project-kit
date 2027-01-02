# ADR-0019: Windows mode — the day as time windows with success criteria

- Status: accepted
- Date: 2026-12-11
- Slice: 32

## Context
The owner wants to manage time in windows (e.g. 2 hours) with success criteria, review progress when
each window ends, plan around must-haves (sleep, 9–5, workout and travel, chores and cooking), apply
practices of successful people, be alerted before a window closes, and have unfinished plans carried
instead of only crossed out. Research: Littlehales' 90-minute sleep cycles (Ronaldo), 5-minute
timeboxing (Musk, reported), deep-work blocks (Newport), and The 12 Week Year's 85% execution score.
A 2021 National Sleep Foundation consensus review found no benefit from polyphasic sleep and linked
the sleep it cuts to worse outcomes.

## Decision
1. A **routine** (must-haves by weekday, growth window length, waking day, default alerts, style)
   builds each day: must-haves at their times, waking gaps cut into growth windows. Stored as the
   `routines` collection (one record), windows as `windows`, both encrypted like every collection.
2. A **window** has a goal, criteria (tick, or count to a target), plans and close alerts. Close-out
   records Met / Partly / Missed per criterion, focus 1–5 and a note; score = average credit
   (partly = count ÷ target, else ½). Every unfinished plan must go somewhere: next window, later
   today, tomorrow or drop. Plans gain `windowId`, `carried`, `dropped` and a `log` of outcomes.
3. **Analysis** reuses one pure `stats()` for a day and 7 days: score vs 85%, planned vs closed time
   by kind, sleep a night, score by hour, carry-over rate, plans carried 3+ times.
4. **Styles** change how days are built (deep: 90-minute windows plus Plan tomorrow; recovery: sleep
   snapped to whole 90-minute cycles; timebox: 15-minute slot criteria; score12: default).
   The **what-if** never plans less than 7 h of sleep silently: it warns, citing the review.
5. Close alerts reuse ADR-0018's nudges (`kind: "window"`): in NORTH while open, a Calendar file for
   closed-app alerts; server push follows the Upstash setup.
6. **Claude, now:** a brief (must-haves, windows, scores, open plans; never finances) is copied for
   the Claude app; Claude replies with a `north-plan` JSON block, which NORTH parses field by field,
   previews, and applies only on the owner's tap, replacing open windows on those days and keeping
   closed ones. **Claude, next:** an MCP connector on the Vercel site with Upstash Redis replaces the
   copy and paste; proposals still need the owner's approval in NORTH.

## Consequences
- Plan opens on the Notebook by default; the last mode is remembered on the device.
- Dropped plans leave Week pages and carry-over prompts but keep their record.

## Amendment 1, 2026-12-12 (slice 39)
Owner feedback: auto-built growth windows were not wanted. Windows no longer builds a day. The owner
sets **day blocks** in general settings (name, from, to, window length, or rest) and a default length
(30 min to 4 h); the day is shown as free slots cut from those blocks. A window starts now (any length)
or for a slot, or is a **rest** window (`rest: true`, not scored). Plans in a window gain a planned
`start` (and `time` as the planned finish); a plan not done by its finish **rolls over** on its own to
the next open window, or back to the tray, and is logged as carried. An empty label is filled with a
suggestion (`labelAuto`) that updates as plans change. Productivity is **time as currency**: planned
minutes (length, else start→finish, else 30) against minutes of done plans, per day, week, month,
year and five years, compared with the period before. Old empty routine windows are hidden, not deleted.

## Amendment 2, 2026-12-12 (slice 40)
Today's plans with no window are placed by themselves: into a window that starts next (or one that started
under 15 minutes ago), else a window NORTH makes for the next free active slot (its block's length, 2 h by
default). Until then they stay unplaced so the owner can drag them; Assign places them at once. Roll-over and
auto-placement run every 20 seconds in every Plan mode, in one update, so the two never overwrite each other.
The owner can switch auto-placement off in Windows settings (`autoPlace: false`).

## Amendment 3, 2026-12-12 (slice 41)
Windows is now where a day is planned. A quick-add line parses a plan from one sentence (pure
`parseQuickAdd`), placing it in the chosen window, else the window covering its start time, else
leaving it unplaced for auto-placement. Plans show inside their windows with a planned-vs-length meter;
the running window shows the plan to focus on. The plan sheet and rescheduling moved here from the Notebook.

## Amendment 4, 2026-12-13 (slice 42)
Plans gain a Waiting status (with `followUp`, what it waits on) and `repeat`. A pure `moveTo` moves a plan
to any day and optional time: it leaves its window, keeps its planned length, can be marked waiting with a
reminder at the new time, and joins the window covering the new time. `spawnRepeats` adds the next
occurrence of a done repeating plan once (`repeatNext`), run on save and by the plan clock. Auto-placement
no longer takes a plan whose own start lies after the target window's end, so a timed plan keeps its time.

## Amendment 5, 2026-12-13 (slice 43)
`giveWindow` replaces the inline "first open window" lookup behind Give it a window: it never fails (it can
make a window from a free slot, or start one now) and resets the carry count as a deliberate decision.
`closeWindow` leaves alone plans whose `windowId` already points to another window. A whole-app audit test
clicks every button reachable on every screen (and one sheet deep) and fails on a click with no visible effect.

## Amendment 6, 2026-12-13 (slice 44)
The owner picked design A (focus stack) for Windows and E (story river) for Timeline. Decisions:
- **Levels are calendar periods, not stored objects.** Year, month, week and day are computed from plans and
  windows (`focus.ts`: `periodOf`, `levelPace`); only a window someone makes is stored. A stored window may span
  a week, month, year or custom range (`TimeWindow.level`); it holds plans but never shows as a timed window in a
  day, never takes rolled-over or auto-placed plans, and is left out of scoring by hour. Timed windows hold no
  windows (nesting is by time, so an hour window has nothing inside it).
- **Pace** compares done with what is due by now on a straight ideal line from the start (the clock-in time when
  there is one) to the end: green at or above it, yellow at half or more, red below half.
- **Clock in** only applies to windows set for later (`scheduled`, marked when a window is saved with a start in the
  future). Windows started now are clocked in when made, and windows from before this slice run by the clock as
  they did, so nothing existing starts nagging. Reminders are ordinary alert targets (`clockTarget`, kind "start"),
  so they reach the phone the same way as close alerts: notifications while NORTH is open, push from NORTH's server,
  and the calendar file.
- **Auto labels** are "Window N · HH:MM", N in the order the day's windows were made; a name the owner types sticks.
- **Give it a window** is a choice sheet (`giveChoices`), never an automatic drop.

## Amendment 7 (2026-12-13): clock in per plan

Owner testing feedback replaced the window-level clock-in of amendment 6. A plan is clocked in and out (`PlanItem.clock = { in, out? }`); one plan runs at a time, and clocking out marks it done at that minute. A window's clock-in is its first plan clock-in and its clock-out the last, once no plan in it is running and every plan is done; the window reports late or on time against its start, early or over against its end, and the minutes won (end minus clock-out when early). Start and clock-in reminders still go out for windows set for later until a plan in them is clocked in. Starting a window takes the current minute as its start (editable), with no rounding down to 5 minutes. The keep/shift choice and window-level skip and clock out are removed; extending a window near its end stays.

## Amendment 8 (2026-12-13): the 2-minute start

Owner request after studying the Two-Minute Rule (Atomic Habits, ch. 13) and "never miss twice" (ch. 16). `PlanItem.habit` holds the 2-minute start, the level (repeating plans only: 2, 10, 25 min, then the full plan), the level's start day, show-up days and the ring's start time (full ISO, since a 2-minute ring needs seconds). A show-up is any clock session of 2 minutes or more, once a day per plan. Unlocking needs 5 show-ups in the last 7 days at the current level and is always the owner's choice. The habit is copied to the next repeat (without a running ring). Defaults chosen while the owner's answers were open: 5 in 7, levels 2/10/25/full, vibrate and notify at the end of the ring, no habit stacking.


## Amendment 9 (2026-12-14): order, priority weight, honest "How I did", long plans
1. **Order inside a window** is the owner's: dragging sets `PlanItem.rank`. Without one, plans go by
   priority, then start time (`windowOrder`). Do now takes the first open plan in that order.
2. **Priority weighs completion:** high 3, medium (or none) 2, low 1 (`priorityWeight`,
   `weightedDone`), in a window's % and in How I did. A tap on the dot cycles high → medium → low.
3. **How I did** opens on Today and shows its dates. It counts only windows that have started by
   now. An ended window is scored from its plans when it has no close-out, so clocking plans in and
   out is enough (amendment 7 made close-outs rare, so scores came from older windows).
4. **Plans can be long:** `PLAN_MAX` = 2,000 characters; quick add keeps line breaks; lists show
   three lines and the details sheet shows all.
5. **The 2-minute start is set when a plan is added** (amends amendment 8): the add box, the window
   sheet and the plan's details offer it with three ideas. Clocking in never asks; a plan with
   one starts the ring.

## Amendment 10 (2026-12-14): several plans at once
The owner never asked for one plan at a time. Any number of plans can be clocked in together:
clocking in to a plan leaves the others running, and each plan is clocked out on its own. The
window's clock-in is still its first plan clock-in, and its clock-out the last once nothing runs
and every plan is done, so late, early and minutes won are unchanged. The window line says
"on N plans" when more than one runs. This replaces "one plan runs at a time" in amendment 7.

## Amendment 11 (2026-12-14): several windows at once
Amendment 10 lets several plans run in one window; the same holds across windows. A plan in any
window today can be clocked in while plans in other windows run, including a window that has not
started (its clock line then says how early). The dashboard's "Running now" list shows every running
plan, wherever it is, with its own Stop and clock out, and a window with a running plan stays
expanded. Roll over skips plans that are clocked in: a running plan stays in its window past the
window's end until it is clocked out, so its minutes count where they were started.

## Amendment 12 (2026-12-14): done is never running
Done and clocked in cannot both be true. Marking a plan done by any route ends an open clock
session at that minute (and its ring); a plan whose status is done is never treated as clocked in,
which also corrects plans saved before this fix with their clock left open.

## Amendment 13 (2026-12-14): overlapping windows and time as currency
Windows may overlap; NORTH never blocks it. It names the relation (overlap with minutes, inside or
holding, or under 15 minutes after) in words and colour, offers to combine two open, non-rest windows
into the earlier one (plans moved in order with everything they carry; undoable), and counts window
time as the union so an overlap cannot invent free time.

Time as currency uses one ledger per day: planned, due by now, done, behind, left, and slack in the
window and the day; banked (plans done before their due time, up to their length) and extras (plans
added after the day began and done). An offer is made once per window when slack is at least 10
minutes: finish by now + work left and earn the minutes freed × a rate (1, +0.25 for three on-time
days in a row, +0.25 when every high-priority plan due so far is done; at most 1.5×), capped at
60 minutes. Accepted, the reward is a rest window marked as a reward, locked until the window's plans
are done; it is paid on what was actually freed, and a missed window earns nothing and takes nothing.
Rewards are never scored or asked to close out. Minutes kept in the time bank can be used later;
up to two hours carry into the next day. Being late never subtracts: it only does not earn.

## Amendment 14 (2026-12-14): a window answers only for the plans it holds

A window's itemIds stays its history, but what a window shows, counts and scores is the plans it
holds: those in it now, those done in it, and those it sent back to the day's list. A plan that rolled
on or was moved to another window belongs to that window alone, so it is never counted twice and the
window it left neither lists nor scores it (this replaces slice 43's "the ended window still counts it
as not done"; the plan is still counted where it went). Overlaps are a planning warning, so a window
that is closed or has ended is left out of overlap labels.

## Amendment 15 (2026-12-14): a window's load is clock time

Whether a window's plans fit is measured on the clock: plans with a start time count the minutes they
cover once, so plans that share time are not added twice, and plans with no time add their length.
A timed plan outside the window's time is named. Day totals of work (plan lengths) are unchanged. In
the plan sheet a length equal to start–finish follows the times when they change.

## Amendment 16 (2026-12-14): ahead of time

A done plan is ahead of time by the larger of: minutes before its planned finish (early), and minutes
under its planned length by its clock (faster), at most its length. That is what its row shows and what
the time bank banks (amendment 13 counted early only). Only a plan still to do can be "outside" its
window: running past its end, or starting before a window that has not started. The clock keeps only
the last session of a paused plan, so "faster" uses that session.

## Amendment 17 (2026-12-14): notifications open what they are about

Window, clock-in and plan notifications carry a route "#/plan?open=window:<id>" or "plan:<id>" (random
ids, never content), accepted by the service worker and NORTH's server and removed from the address once
read. The window's line names its day, times and plans now (held plans only, slice 53). Tapping one
opens its window's day: an ended window's close-out, else a quick update with Done, In progress (a
finish time) and Postpone per plan. iPhone web apps do not show notification buttons, so the update is
one tap away rather than on the notification itself.

## Amendment 18 (2026-12-15): plans stay in their window

Roll-over now waits for the window to end. A plan past its own planned finish stays in its running
window. When the window ends, unfinished plans roll on to the next window still open; with none ahead
they stay in the ended window until its close-out decides where they go (next window, later today,
tomorrow or drop). Rolling them back to the day's list on their own made plans vanish from their
window while NORTH was closed. Week, month and year windows still hand their plans back to the day's
list when their span ends.

## Amendment 19 (2026-12-15): outside the window means outside

A plan's planned times belong to the window it was planned in. When it moves into another window
(placed, auto-placed, closed out to the next window, added in the window sheet) and its times lie wholly
outside the new window, they are cleared and its length kept, as roll-over already did. Only a window that
runs past midnight reads an early start as the next day. The "outside the window" warning names the plans
and marks each row with its times, so a warning can always be checked.

## Amendment 20 (2026-12-15): closed windows below, multitasking wins

A closed window is history, not part of the day still to come: it moves to a Closed section under the
day's timeline, folded, with its plans one tap away. Overlap stays a warning while windows are open;
once two overlapping windows both have every plan done, the overlap is credited as a multitasking win
on both windows and counted in How I did. It changes no score.

## Amendment 21 (2026-12-15): plan ahead

Planning a later day uses the same windows and plans as today; Plan ahead is only a way in. It opens
on tomorrow, offers the week's days and quick jumps (a week, a month, three months, a year) or any date,
and lists only days that already have something planned, so the view stays short. Week, month and year
windows keep their own place in the Year › Month › Week path.

## Amendment 22 (2026-12-15): stop is not complete

Clocking out of a plan used to mark it done. A plan now has Start, Stop and Complete. Stop ends the
work session and records it, leaves the plan open (In progress) in its window and asks for a stop note:
why it stopped, what is next, and the projected completion. Only Complete (or ticking it) marks a plan
done. Every session is kept (`sessions`, with the latest still in `clock` so earlier slices read it
unchanged), and notes are kept with the plan (`stops`, the last 20). A projected completion on the
plan's own day becomes its finish time; another day is kept in the note and does not move the plan.

## Amendment 23 (2026-12-16): a window's clock counts only its own day

Amendment 22 keeps every session, but a window's clock line (clocked in, early or late, out, minutes
won, show-ups) only counts sessions that start on the window's day or inside its span. Work on a plan
the day before, when it was elsewhere, stays in the plan's work log and no longer reads as "Clocked in
Tue 18:19 · 18 h early" on today's window. This replaces slice 55's "Clocked in Wed 15:10 · 24 h early".
An automatic clock-out (every plan done) no longer counts once a plan is reopened, and a show-up goes to
the day its session started, so a session ending at 00:00 is not a show-up for the next day.

## Amendment 24 (2026-12-16): windows over several days

A trip or any stretch of days is a span window (slice 44's custom range) that may now start and end at a
time on its first and last day, instead of a new kind of window. The window sheet offers One day or
Several days, so it is made where every other window is made. A span stays out of timed roll-over, load,
clock-in reminders and scores, as before; each day it covers shows it at the top as "Day 3 of 6", Plan
ahead shows it on each of its days, and Coming up lists it on its first day. Its plans keep their own
day inside it. Week, month and year windows are unchanged.

## Amendment 25 (2026-12-16): pick days from the calendar

Year, Month and Week move by ‹ › to any period, so the levels are no longer held to the current year.
"+ Window" on a level picks a range by tapping its first and last month or day (a week number picks the
whole week) and opens the span sheet with those days, rather than making a window for the whole period
only; "Whole <period>" keeps the old one-tap way. The sheet chooses Whole days or Set times and can add
plans with their own days. A picked range is a span window (amendment 24); a range equal to the period
keeps the period's level. Days a several-day window covers are underlined on Month and Week, and the
Year counts them per month. Plain taps still open the period, so nothing is picked by accident.

## Amendment 26 (2026-12-16): a window's days, with tasks and budget on each

A window over several days opens as one page that lists each day it covers. A day's tasks are the
window's plans due that day, so nothing new is stored for them; a plan with no day (or a day outside
the window) sits under "Whole window". A budget is a list of cost lines on the window itself
(`budget.lines`: what for, amount, kind, optional day), kept with the window so it syncs and is wiped
with it; lines carry where they came from ("you" now, "estimate" later) so approval and spent amounts
can be added without changing them. The Calendar opens ready to pick days, and a new window asks only
for its name, days, where and whether it has a budget; times stay available under Edit.

## Amendment 27 (2026-12-16): a new window is a start and a length

A window is made from a start day and a length, as the owner asked: pick the year and the month from
lists, tap the start day, then choose hours, days, weeks or months and how many. The end is worked out
(`windowLength`; a month ends the day before the same date next month) and shown before it is made.
A length of up to 24 hours makes an ordinary timed window, so it behaves like any other window that
day; anything longer is a several-day window (amendment 24) with its page of days (amendment 26).
Selecting a first and last day on the levels (amendment 25) is removed: one way to make a window,
reached from New window, Plan ahead and + Window on Year, Month and Week. The levels keep ‹ › and the
underlined days for looking around.

## Amendment 28 (2026-12-16): a window ahead stays editable; one Plan ahead entry

Everything on a window's page can be changed at any time, before or during the window: a task's words
and day (or the whole window), and a cost's words, amount, kind and day (`replaceCost` keeps its id,
time and source). Deleting a task drops it the same way as elsewhere (kept in the log, out of the window). Delete window
(asked once more) removes the window and drops its tasks the same way; its costs go with it.
Plan ahead and New window were two buttons for one job, so they are one entry, Plan ahead: + New window
first, then every window still ahead (`windowsAhead`: several-day windows not yet ended, one-day windows
on a later day, rest and closed left out), then the existing plan-a-day-ahead tools and Coming up.

## Amendment 29 (2026-12-16): a plan with no window is easy to fix

A plan under "No window yet" opens with Move, Edit and Delete first (Delete asks once and drops the
plan into the log), then where to put it. A plan rolls forward only once its day has come: a day
ahead lists its own plans, undated ones and today's unfinished ones, not plans dated for a later day.

## Amendment 30 (2026-12-16): a window's budget, approved into the Forecast

A cost line is planned (the owner's or an estimate) or spent (already paid). The Budget tab sums each
kind as Plan, Spent and Left = max(0, Plan − Spent). Nothing reaches the Forecast until the owner
approves; then each kind's Left is one expense on the first day that kind is planned (else the window's
first day), through the same rule list as trips and goals (`windowRules` in `allRules`). It stays live:
new costs and payments change it, and Undo removes it. Estimates become the owner's numbers on approval.

## Amendment 31 (2026-12-16): uploaded costs are spent lines on windows

An uploaded cost becomes a spent line on a window with a budget, never a ledger transaction, so the
Forecast (which counts only an approved window's Left) is not double counted. A row is matched by its
window column, else by its date falling in exactly one such window; otherwise the owner picks. The
description passes the same quarantine as imports (`cleanPayee`). A spent line keeps the date it was
paid (`paidOn`), and date + words + amount identify a row already added.

## Amendment 32 (2026-12-16): Claude looks up prices through the owner's own Claude

NORTH holds no model key for price lookups. It writes a brief that names only the trip (place, dates,
people, origin, what is planned) and the reply format; the owner copies it into Claude and pastes the
reply back. Only "COST |" lines are read; each passes the import quarantine, a kind check and a price
check, and its source is kept as a host name, never as a live link. They are estimates until approved.

## Amendment 33 (2026-12-16): velocity is the plan by day against what happened

Velocity is computed, never stored (`windowVelocity`): the plan line counts each task on its due day (no
day: the last day) and each planned cost on its day (no day: the first); the actual line counts tasks by
the day they were done and spent costs by their day or payment date, up to today. Status compares the
two at today. Compass reads the same numbers for every window still ahead, and a Compass row opens the
window through the existing "#/plan?open=window:<id>" link.

## Amendment 34 (2026-12-16): a window's Schengen days

A window's zone comes from the last part of "Where" as a country (or a well-known city), and the owner's
choice on the Schengen tab overrides it (`zone`). The tab runs the existing 90-in-180 calculator over every
stay NORTH knows plus the other windows with a place; this window is added only to judge its own days.
The global Schengen card is unchanged, so a window is never counted twice with a trip there.

## Amendment 35 (2026-12-16): the on-phone assistant

NORTH runs a small open-source model (Qwen2.5 0.5B Instruct, Apache-2.0) in the browser with WebLLM on the
phone's GPU. It is off by default and asked before each first use; it turns off after 10 idle minutes.
The model only suggests. Its output is parsed as JSON, validated, and kept only where it names rows, windows
and kinds NORTH gave it; price lines go through the same checks as a pasted COST reply. Text from files and
replies is wrapped as data and the prompt says never to follow it. Arithmetic (duplicates, over plan, days
outside the window) is done by NORTH, never by the model.

The Content-Security-Policy changes for this, and only this: `'wasm-unsafe-eval'` in script-src (WebAssembly
compilation, no JavaScript eval), and connect-src adds huggingface.co, *.huggingface.co and *.hf.co (model
weights) and raw.githubusercontent.com (the model's compiled runtime). These are downloads only: NORTH sends
no workspace data to them. Weights stay in the browser cache on the phone. Tests use a stand-in engine, so
CI never downloads a model.

## Amendment 36 (2026-12-16): the assistant's notes

The assistant keeps a note per job (counts, place, model, time), never its inputs. The notes are one workspace
value, `assistant`, encrypted on the device with everything else. They are local-only for device sync, so they
never enter the sealed blob on NORTH's server. For the private server (MongoDB) the record is sent only while
`keep` is "server"; switching back to phone only sends a delete. A device that keeps notes on the phone ignores
the server's copy. The .md copy is a readable table plus a JSON block; bringing it back checks every entry's
exact shape and skips ids already kept, so an edited or foreign file adds nothing. At most 100 notes are kept.

## Amendment 37 (2026-12-17): hide plans while one runs

A window with a running plan opens by default, but "Hide plans" is always offered: hidden, the window keeps
only the running plan in view (to pause or finish it) and offers "Show all N plans". Before this, a running
plan forced the plans open and removed the button. The focus e2e test now hides and shows plans with a plan
running, on the phone, so this cannot regress unnoticed.

## Amendment 38 (2026-12-17): action items

Plans and windows carry `actions` (id, text, done, at): a checklist kept on the record itself, so it syncs,
backs up and exports with it. Notes stay as free text; a plan's notes can be turned into items, one per
line (bullets, numbers and [ ]/[x] boxes understood). Items are at most 300 characters, 50 per plan or window.
The quick view edits them in place from the plan row, the Do now card and the window, without the full editor.

## Amendment 39 (2026-12-17): in-app tips (slice 78)

NORTH has three kinds of AI help and two productivity measures, and the owner had to ask which to use. A small
`Tip` (💡, one or two sentences, "Got it") now sits where each choice is made: the Budget tab, Upload costs,
Ask Claude, the On-phone assistant card, Ask NORTH (renamed from "AI assistant" so it is not confused with the
📱 status-bar assistant), the Velocity tab and Timeline's time as currency. Velocity counts one window's tasks
(each 1) and money; time as currency counts planned minutes across all windows; the tips say so rather than
merging the two. Hidden tips are a per-device convenience in localStorage (not the vault, not synced);
Workspace → Data & privacy → "Show tips again" clears it.

## Amendment 40 (2026-12-17): velocity and time as currency side by side (slice 79)

The owner chose not to add minutes to velocity: the two measures answer different questions (one window on
track by tasks and money; time well used by planned minutes across all windows). Instead one card shows both
side by side, each with what it counts, its question and its number now, on the Velocity tab (this window's
velocity; its plans' minutes) and on Timeline (trip and event windows counted by status; the story headline).
`Velocity.minutes`, `measuresOfWindow` and `velocitySummary` supply the numbers. This replaces the slice 78
velocity and time-as-currency tips. Folding is a per-device convenience in localStorage.

## Amendment 41 (2026-12-17): Compass money story (slice 80)

The owner chose design option 1 ("the story") of three. Compass opens with what you keep in a year, income
against spending, what needs you, income streams and spending from most to least, with drill-down sheets.

- **One source of truth.** The story reads the same rules the forecast uses (`allRules`: imported recurring
  rows, trips, goals, approved window budgets) plus transactions not matched to a rule, and daily living
  from tomorrow on days at home. A year is plan plus actuals: rule occurrences in the whole year, less what
  matched transactions already paid that month. Optional items are listed as "maybe", never in the total.
- **Income streams are labels, not a second ledger.** `Workspace.incomeStreams` holds `{ruleId, type,
  entered?}`. Adding a stream adds its income rule (hourly paid weekly, yearly and per-project monthly;
  before tax counts what is left after the set-aside %), so Forecast and Compass agree. Rates use a normal
  year (26 two-weekly pays, 52 weeks, 365 days, 40 h a week unless set), so a 27-payday year does not
  change the hourly rate; the year's story still counts the 27 pays.
- **Classes** come from the trip link, then the category, then the name (a broad category such as
  "utilities" lets the name decide). Tiers: Most ≥ 1/6 of spending, Medium ≥ 3%, Least below.
- **Storage.** `incomeStreams` is a synced, backed-up collection. The vault now loads a collection the
  build does not list instead of failing to unlock (found by this slice's test).
- The 30-second story, metrics and charts stay below, unchanged.

## Amendment 42 (2026-12-17): costs on plans (slice 81)

A plan carries its own costs (`PlanItem.costs`: spent or planned, with a kind). They are stored once, on the
plan, and only added up elsewhere: a window's money is the sum over its plans; Timeline sums plans by day,
week or month; Compass counts each plan once (spent once anything is logged, else planned; changed by amendment 44). In Compass an
everyday plan cost is part of that day's daily living, not on top of it; on a trip window's days it is a trip
cost; when the trip window's budget is approved, the budget already counts the trip, so its plan costs are
shown on the window but not added to Compass again. Window budgets (slice 70) stay as they are.

## Amendment 43 (2026-12-17): hints as markers (slice 82)

The slice 78 tip boxes took room on every page. The owner asked for an indicator instead. A hint is now an
ⓘ marker (44 px to tap), optionally with a short question, whose text opens in a fixed bubble on tap and
closes on a second tap, a tap elsewhere or Escape. Nothing is stored, so "Got it" and "Show tips again" are
removed; an old `north.tips.hidden` key is simply ignored.

## Amendment 44 (2026-12-18): cost lines add up (slice 83)

Owner bug: a plan with Breakfast $25 planned and Taxi $4.06 spent read "$4.06 spent of $25.00", and Compass
counted only the $4.06. Amendment 42 read a plan's planned lines as its budget and its spent lines as spending
against it, but the lines are separate costs and nothing links them. Now each line is its own cost: a plan's
cost is spent + still planned (`CostSum.total`), shown as "$X spent + $Y planned = $Z", used for the row's $,
window and Timeline sums, and counted in Compass. Marking a planned line spent asks what it really cost, and any
line can be reopened to change its amount or switch Spent / Planned (`editPlanCost`). Stored data is unchanged
(`PlanCost.status` and `amountMinor`); only how lines are added up changed, so no migration is needed.

## Amendment 45 (2026-12-19): email my windows (slice 84)

Owner request: email windows directly to their inbox, in a way that would also work for public users. NORTH's
server sends the email through Resend (`RESEND_API_KEY`; sender `EMAIL_FROM`, default Resend's test sender), and
only to one address the owner confirmed by a link (`north:email:addr`; a pending link lives 24 h, stored as a
hash). At most 10 emails and 5 confirmation links a day. Each email carries a Stop link and `List-Unsubscribe`
headers; Stop asks for a tap (POST) because mail scanners open links. The body is plain text built on the device
(`emailBody`); the attached restore file is a `.north` archive (`createArchive`) locked on the device with a
password the server never sees, so the existing Restore reads it. Plan costs are left out unless included. The
Mail app fallback (share sheet, or download plus `mailto:`) needs no server. Not done yet: bounce and spam
webhooks, which come with a verified sending domain at public launch.

## Amendment 46 (2026-12-19): restore windows from an email (slice 85)

The emailed file (amendment 45) is a `.north` archive whose data has `kind: "north-windows"` and only
`windows` and `planItems`. Restoring it through the full-backup Restore in Replace mode would have swapped the
whole workspace for one with no accounts or transactions, so that Restore now refuses such a file and points to
**Restore windows from an email**. That flow unlocks the file on the device (`readArchive`), checks it
(`readWindowsFile`), previews counts (`previewWindowsFile`) and then patches only `windows` and `planItems`
(`applyWindowsFile`): "add" keeps every id already here unchanged and adds the rest (a plan joining a window
already here is added to its `itemIds`); "replace" puts the file's windows and plans back over the same ids, after
a confirm. Ids are kept, so the same file twice adds nothing. Undo patches back the arrays held before the
restore (in memory, until the card is left). AES-GCM cannot tell a wrong password from an edited file, so both read
"Wrong password, or the file was changed after it was sent." A newer archive format now has its own reason.

## Amendment 47 (2026-12-19): ask after a window change, and schedule emails (slice 86)

**Asking.** A window's fingerprint is its start, end, title and each plan's id and status. A change starts (or
extends) a burst; NORTH asks once per burst, when I leave that window (Windows reports the open window or page) or
after 2 quiet minutes, and the burst ends after 2 quiet minutes. A change touching more than 2 windows at once (a
sync, a restore, a bulk move) only moves the baseline and never asks. The bar shows only when this device has the
NORTH key and email asking is on (`emailPlan.ask !== false`), and it hides itself after 45 seconds. **Don't ask after
changes again** turns it off; **Workspace → Scheduled emails → Ask after changes** turns it back on.

**Scheduling — a deviation from "build the email at send time".** The file must stay locked with a password the
server never holds, and QStash holds a message for at most 7 days, so the server cannot build an email at send time.
Instead the device builds each upcoming email (one-off Later jobs and the next 6 days of routines) while NORTH is
open, locks its file with the saved password (`cloud.emailPass`, device-local), and uploads the whole set to
`POST /n/email/schedule` (debounced, cached by content) whenever plans or schedules change. The server keeps each
payload under `north:email:job:<key>` with an index `north:email:jobs` and publishes one QStash message per key to
`/n/email/fire` with `notBefore` at its time; a changed time cancels and republishes, a removed key is cancelled.
`email/fire` is QStash-signed, sends only if the index still has that key at that time, deletes the payload and
appends `{key, at, ok, error?}` to `north:email:log` (last 40). Limits: 20 emails, files up to 400 KB, at most 7 days
ahead. Consequences, stated in the UI and docs: the email holds plans **as of the last time NORTH was open**, and the
plain subject and body sit on the server until sent (like the plan snapshot, amendment 20; the file stays locked).

**Missed emails.** A slot whose time passed 10 minutes to 3 days ago, not logged as sent and not dismissed, shows
"N scheduled email(s) is waiting" with the reason (or "NORTH was not open to prepare it"), **Send now** and
**Dismiss**. Dismissed keys are kept in `emailPlan.seen`.

**Where it lives.** `emailPlan` (jobs, routines, ask, seen) is in `ws.cloud`, which is device-local and never
device-synced. Only a device that has a plan, or has uploaded before, uploads, so a second device with no plan never
wipes the first device's schedule; a second device with its own plan replaces it (last upload wins).

## Amendment 48 (2026-12-19): confirm an address with a code as well as a link (slice 87)

Owner bug: the **Confirm my email** button did nothing. The `/n/email/confirm` route works when opened (checked
live). The email comes from Resend's shared test sender (`onboarding@resend.dev`, used while `EMAIL_FROM` is unset),
so Gmail puts it in Spam or marks it untrusted, and Gmail turns off every link there. Confirming depended on that
one link. `email/start` now also creates a 6-digit code (`crypto.randomInt`) and keeps only its SHA-256 next to the
link's hash in `north:email:pending`. The email shows the code as text. `POST /n/email/verify {code}` needs the
NORTH key and accepts the code with or without spaces. Five wrong tries delete the pending entry (code and link),
so a guess has at most a 5 in 1,000,000 chance per email, and the key is needed to try at all. A right code confirms
exactly as the link does. The app refreshes the email status when it becomes visible again while a confirmation is
waiting. The lasting fix for Spam is a verified sending domain in Resend and `EMAIL_FROM`. Until then, the code and
"mark it Not spam" cover it.

## Amendment 49 (2026-12-19): the email sheet can look back as well as ahead (slice 88)

Owner bug: emailing "7 days" on 19 Dec sent only 19 Dec and left out 17 and 18 Dec. `emailSelection` built "week"
and "month" forward from today, so earlier days could not be picked, and the label "7 days" hid the direction. Two
ranges are added: `past7` (today − 6 to today) and `past30` (today − 29 to today). `week` and `month` keep their
meaning and are relabelled **Next 7 days** and **Next 30 days**, so scheduled emails (`slotPick` → `week`) and restore
files are unchanged. The sheet opens on Past 7 days, because looking back at what was planned is what the owner
expected "7 days" to mean; the summary line shows the exact dates either way.

## Amendment 50 (2026-12-19): Velocity vs time as currency follows the hint pattern (slice 89)

Owner bug: the Velocity vs time as currency card was hard to read and in the way. Slice 82 moved every hint to an ⓘ
marker that opens a bubble, but the slice 79 card stayed a 💡 box, open by default, with its help text and live
numbers in two fixed columns. Each measure is now one compact row (name, ⓘ, scope, number now); the explanation lives
in the ⓘ bubble. The grid uses `auto-fit, minmax(210px, 1fr)`, so the rows stack on a phone and sit side by side in a
window sheet or on a desktop. The fold and its `north.measures.folded` setting are dropped: with nothing to hide,
there is nothing to fold. The slice 79 scenario is updated to match.

## Amendment 51 (2026-12-19): A Settings tab for what the rest of NORTH uses (slice 90)

Owner bug: app-wide settings (email, scheduled emails, keys, syncing) sat at the bottom of Workspace among the records,
because each feature since slice 33 added its setup card there. A sixth route, `#/settings`, now holds Email, Scheduled
emails, Sync, devices and Claude, Keys and connections, Notifications, the On-phone assistant, Data & privacy and
Appearance and about, plus the private server and sync conflicts cards. Workspace keeps the records and import. The
cards themselves are unchanged and are only moved, so their behaviour and stored data stay as they were; every setup
link (`go("settings")` plus `scrollToWhenReady(<heading id>)`) is retargeted. Keys and connections does not store
anything new: the NORTH key already lives once in `ws.cloud.key` inside the locked vault and every feature reads it
from there; the card makes that visible and never shows the key. A tab was chosen over a gear in the top bar because the
owner asked for a tab; six bottom tabs fit at 390px with 11px labels.

## Amendment 52 (2026-12-20): Windows and plans in a city's time (slice 91)

Owner request: notice when a window or plan is tied to a city in another time zone, flag it, and use that zone. A
built-in list of about 150 cities (`packages/domain/src/timezones.ts`, with other names such as Roma or NYC, and no
names that are also common words) is matched on the device against a window's label, its "where", and its plans' text,
longest name first. Offsets come from `Intl.DateTimeFormat`, so daylight saving is right for the item's own date. The
chosen zone is kept as `tz: { city, zone }` on the window or plan, and cities the owner declined as `tzNo`. Stored
times stay in the device's own wall clock: every existing calculation (overlaps, roll-over, alerts, reminders, scores,
email schedules) keeps working unchanged, and only the editors and the window row show and take the city's clock,
converting on save. The alternative, storing city wall clock and converting everywhere it is read, would have touched
every consumer of `start`/`end`; it was rejected for this slice. Known limit: if the device itself moves to another
zone, existing stamps stay as they were stored, as before this slice.

## Amendment 53 (2026-12-20): Goals and habits with the 1% rule (slice 92)

Owner request: combine goals and habits with the 1% rule and keep them in view in Plan mode. Effort goals reuse the
existing `Goal` record with a new `effort` field (`kind` goal or label, target minutes, hours per week, deadline,
start, milestones, who set the target, closed day) instead of a new synced collection, so storage, sync, backup and
email archives carry them unchanged; they have no costs and are never in the forecast, and money views filter them
out with `moneyGoals`. A plan counts toward a goal through `PlanItem.goalId`, or, for a label, by its category; only
finished plans count, by clocked time, else planned duration, else start to finish. The floor is 1% of the target
effort per day (7% per 7 days, 30% per 30 days); "met" is decided by the floor alone (owner decision), and the pace
needed to finish by the deadline is shown beside it, with a note when it is above 1%. Habits (repeating plans) aim
1% more minutes than last week. Targets from Claude go through a copy-and-paste round trip with a fixed
`NORTH-TARGET v1` block: NORTH sends nothing, the message holds only the goal's name, dates and hours, the reply is
parsed strictly (unknown or malformed lines refuse the whole reply), and the owner previews and approves before
anything changes. Plan → Windows shows a strip of goals still due today, the rest folded (owner decision).

## Amendment 54 (2026-12-20): Workspace retired; Compass is the money hub (slice 93)

Owner request: retire the Workspace tab safely and make Compass professional, with Plan mode central. Workspace only
held views of records that are already in the vault (transactions, commitments, accounts, trips, Schengen stays,
modules), so it is removed as a screen without any change to storage, sync, backup or the record shapes. Its money
parts move into one Money section on Compass with tabs (Transactions, Commitments, Accounts, Import) and an Add
income or expense button (owner decision: Compass as the money hub); trips and past Schengen stays move to a Trips
mode in Plan, because they are plans in time. Compass shows the 4 key numbers first and folds the rest (owner
decision). Links that targeted Workspace go through a small helper (`moneyNav.ts`) that opens the right Money tab or
Plan → Trips; an old `#/workspace` link is redirected to Money on Compass so bookmarks keep working. The workspace
rename moves to Settings → Data and privacy. The Money tabs follow the WAI-ARIA tabs pattern (one Tab stop, arrow
keys between tabs) so Compass does not gain Tab stops.

## Amendment 55 (2026-12-20): README know-how is checked by a test (slice 94)

Owner request: the README explains NORTH end to end, with a topic table whose rows open a flow diagram and a
stored / read / used / remove table for each topic, and a data lifecycle that links each step to its code and to
`docs/data-flow.md`. The diagrams are Mermaid so GitHub draws them on a phone without images to keep in step. A
unit test (`tests/docs/readme94.test.ts`) works out GitHub's heading anchors and fails when a README link points
at a missing heading or file, when a topic loses its diagram or table, when the Screens table falls behind the
tabs, or when an example holds a real-looking address or key, so the README cannot go stale silently.

## Amendment 56 (2026-12-21): one summary up top and a daily spending limit (slice 95)

Owner request: costs on windows and plans showed only as separate totals. A **Today at a glance** card now sits
at the top of Plan → Windows, above the existing dashboard, which stays as it was (the owner asked for a redesign
that does not upset the app). It reuses the day's time ledger (`ledger`) and adds up plan costs line by line on the
day each belongs to (`costDay`); window trip budgets are left out so the same spend is not counted twice. The
daily limit is stored as one optional top-level field, `dayBudget: { limits: {from, minor}[], days?: {day, minor}[] }`:
an everyday limit with its start date (so changing it later keeps the old limit on the days before) and one-day
changes. Because the vault saves top-level values as their own record and device sync merges them whole, no
migration is needed and no existing record is rewritten: a workspace without the field reads exactly as before.
Only **spent** lines count against the limit; **planned** ones give a heads-up when they would take the day over.
The over-limit alert is on screen (role="alert") and, when notifications are on, one phone notification a day,
remembered per device so it does not repeat.

## Amendment 57 (2026-12-21): the daily limit over a day, week or month on Timeline (slice 96)

Timeline counts each day that had a limit, up to today (days to come are not judged), and shows the days kept,
the streak of kept days up to the latest one, and the limits minus what was spent as **Saved** (green) or
**Overspent** (red). It reads the same `budgetStats` the tests check, so Windows and Timeline cannot disagree.

## Amendment 58 (2026-12-21): storage on this device in Settings (slice 97)

The size and record count come from the vault itself (`Vault.inspect`, encrypted bytes, no decryption), so the
card counts what is really on the device, not an estimate from the workspace. The browser's own figures
(`navigator.storage.estimate`, `persisted`) are shown beside them when the browser gives them. **Protect my data from clean-up**
calls `navigator.storage.persist()` only when tapped; NORTH did not ask for it before and does not ask on its own.
The "where" text is written per device (iPhone Home Screen, iPhone Safari, Android, computer) because a web app
cannot open or link to the phone's storage folder.

## Amendment 59 (2026-12-21): a read-only data browser (slice 98)

**Open my data** reads the workspace already decrypted in memory for the readable view, and the raw stored
record (`Vault.stored`) for the as-stored view, so the owner sees both the data and what the device holds.
Fields named key, password, passphrase, token, csrf or emailPass are hidden in the readable view. The browser
never writes.

## Amendment 60 (2026-12-21): keep or remove by date (slice 99)

`planClean` in the domain works out the patch and the counts before anything changes; the sheet shows that preview
and applies the same patch through the store, so what is shown is what happens. Records dated today or later are
held unless the owner ticks to include them. Links are repaired in the same patch. Undo restores the previous value
of each changed key. Removal syncs to linked devices like any change, so the sheet says so and links to the
encrypted backup first.

## Amendment 61 (2026-12-22): keep the phone tab bar on the bottom edge (slice 100)

The tab bar stays `position: fixed; bottom: 0`. iOS can place fixed elements against a stale, shorter layout
viewport (after the keyboard closes), so the bar floats and moves with scrolling. A hidden fixed probe shows the
bottom the browser uses; `visualViewport` shows the real one; the difference is written to `--vv-shift` and the bar
and + button are translated by it. It is 0 where the browser is right, while typing (the keyboard covers the bar, as
before) and while zoomed. Moving the page into an inner scroller was rejected: it changes scrolling for every view.

## Amendment 62 (2026-12-24): explain the bank and slack; manage rests from the bank (slices 101–102)

The time bank and day slack get the slice 82 ⓘ hint, not more text on the card. A rest from the bank (or a reward)
opens its own rest sheet instead of the window sheet, because the window sheet changed its times without changing
what it charged the bank. The rest sheet edits through `changeRest`, `postponeRest`, `swapRests` and `dropRest`
in the domain: the charge (`reward.fromBank`) always equals the rest's length, a longer rest is capped at what the
bank holds, and a rest stays on its day. Removing it gives the minutes back because the bank is worked out from the
rests that exist; removing a reward turns its window's offer to "kept in the bank". Moving a rest to another day was
left out: the bank is per day, so it would charge one day for time spent on another.

## Amendment 63 (2026-12-24): an iPhone frame instead of a fixed tab bar (slice 103; revises amendment 61)

Amendment 61 was not enough: the owner's iPhone still drew the tab bar mid-screen while scrolling. iOS 26 has an
open WebKit bug (301172) where fixed and sticky elements are drawn out of place while the document scrolls; the
browser's measurements report them in the right place, so a measured correction cannot see it. On iPhone and iPad
(`data-shell="ios"`, phone-width layout) the document no longer scrolls: `.app` is a fixed, screen-sized flex
column, `.main` is the scroller, and the tab bar is an ordinary child below it. The + button is placed inside the
frame. Amendment 61's measured gap now sizes the frame (its bottom edge) instead of moving the bar. Scroll-to-top
and goal dragging go through `pageScroller()`. Android and computers are unchanged, which is why the earlier
objection (it changes scrolling everywhere) no longer applies.

### Amendment 64 (slice 104): Release 1 beside the classic layout, and a safety copy of the data

Release 1 is built behind a per-device layout switch (`north.layout`, default `r1`), not as a replacement, so the
owner can go back in one tap without a redeploy. The classic layout is kept intact and stays the target of every suite
written before Release 1: `tests/e2e/helpers.ts` starts each context classic unless a test opens `?layout=r1`.
The rollback path is therefore regression-tested on every gate. New Release 1 suites opt in. A React error boundary
falls back to classic if the new layout throws.
Data safety: the vault copies its encrypted records once into `meta` (`snap:before-r1`) on the first unlock of this
build, before any Release 1 code can write. A restore replaces the workspace through the normal save path (so it syncs
like any edit) after copying the current records to `snap:before-restore`. Rejected: a migration, because there is
nothing to migrate (every Release 1 field is optional); and a server-side copy, because the copy must work offline and
never leave the device.
Deploy rollback: production `north` was at `ea5eefb` before Release 1, so Vercel's Instant Rollback or a push of that
commit to `north` restores it (`docs/release-1/rollback.md`).

### Amendment 65 (slice 105): rests and time-bank windows carry their own costs
A rest window holds no plans, so money spent during it (a shop run, a coffee) had nowhere to go and missed the daily
limit. A window now has an optional `costs` list (the same `PlanCost` lines as plans), edited from "+$ Add a cost" on
the rest. Every money total reads plans plus window costs through one helper, `withWindowCosts`, which turns each window
with costs into a read-only plan-shaped row on the window's start day; it returns the plans unchanged when no window has
costs, so existing data reads exactly as before. Rejected: creating a hidden plan inside the rest, because rests never
hold plans (scoring, carry-over and the time bank all rely on that). Keep or remove by date treats window costs as costs.

### Amendment 66 (slice 106): how a rest went counts in the time currency
A rest window gets an optional `restDone` (`done`, `short`, `over` or `skipped`, the minutes really taken, and when it
was set). Unset reads as taken as planned, so every rest saved before reads exactly as before. What a rest takes from
the bank (`restCharge`) is the minutes taken for a time-bank rest, and for an earned reward the minutes taken minus its
length (a shorter or skipped reward gives minutes back, a longer one costs the extra). The ledger's new `overdrawn` is
rest taken past what the bank held; it never carries into the next day, and the day story (and week/month story) adds
it to lost time with a line that says so. Rests stay out of plan completion and window scores (they hold no plans);
Today at a glance shows rest taken against planned. Changing a rest's length re-reads a Shorter/Longer status by the
minutes taken. Rejected: a rest running over that silently pushes the next window, because time already gone is lost,
not moved.

### Amendment 67 (slice 107): Release 1 opens on Today; Goals and Forecast become a read-only Archive
In the Release 1 layout the app opens on Today (Plan → windows) once per unlock when the address has no page or the
installed app's start address (`#/today`, Money in Release 1); any other address keeps its page. The goals and
forecast routes render inside an Archive wrapper: a Goals · Forecast switch, a read-only line and an export of the
goals as JSON to the device. Goals render inside a disabled `<fieldset>`, so no control can change data; the data
and routes stay as they were, and the classic layout is unchanged. Editing moves: effort goals to a sheet from
Today's 1% strip, goals with a cost to a Money section that reuses the Goals view without the effort card. Rejected:
deleting the old views (the owner asked that nothing be lost, and the classic switch must keep working) and a
read-only flag threaded through every component (a disabled fieldset covers all native controls at once).

### Amendment 68 (slice 108): a closed window's label always names its state
The label on a closed window is "Closed · <score>" or, when there was nothing to score, "Closed · no plans". Showing
the score alone made a scored window look as if it were not closed. The Closed header's average names how many
windows it is over when some have no score. No data change.

### Amendment 69 (slice 109): the walkthrough runs on an in-memory sample and is held current by tests
"Show me around" plays short demos (Release 1 plan, Revision 4) on a sample day built by `tour/sample.ts`. The store
keeps a second reducer for the sample; while it is set, every view reads and writes the sample, and the vault save,
reminders and sync keep to the real workspace, so nothing from a demo is ever saved and Lock, wipe and restore are
refused or end the demo. Each step names its page and CSS selectors; the player goes there, scrolls the first
visible match into view and lights it up with four dimming panels around a hole that stays tappable, the card on
the other side. Rule: a slice is not done until the walkthrough shows it. The e2e plays every step on phone and
desktop and fails when a part is missing; a unit test fails when `docs/backlog.md` has a slice newer than the What's
new list. Rejected: a tour library (the plan says NORTH's own styles; none handle the sample-data sandbox) and a
copy of the demo workspace in the vault (it would mix with real data and sync).

### Amendment 70 (slice 110): faster is measured from the first start to the finish
A done plan's "faster" was its planned length minus the minutes clocked in its sessions, so breaks between sessions
read as speed: planned 08:00–10:20, 1 h 53 min clocked, done 10:35 showed "27 min faster". Faster now runs from the
first clock-in to the finish, gaps included. A plan that is neither early (before its planned finish) nor faster
shows how late it finished and banks nothing. A late start done quickly still counts as faster (slice 56's case).
Derived numbers only; no data change.

### Amendment 71 (slice 111): the installed iPhone app is as tall as the screen
After returning from the background, iOS can give the Home Screen app a stale, shorter viewport, and slice 103's
frame (`position: fixed; inset: 0`) followed it, leaving the tab bar mid-screen. The installed app always fills the
screen (`viewport-fit=cover`, translucent status bar), so on an iPhone in standalone mode the frame's height is set
from `screen` (portrait: the longer side; landscape: the shorter) as `--app-h`, re-checked on visibilitychange,
pageshow and focus and again shortly after. Safari tabs, iPads (split windows) and other devices keep the viewport.

### Amendment 72 (slice 112): a decision is a clock-in or a move after the last roll
"Needs a decision" listed every open plan carried 3+ times; only "Give it a window" reset the count, so a plan moved
or clocked in to another way stayed listed while being worked. Now a plan has had its decision when, after its last
"carried" log entry, it was clocked in to or moved (a non-carried log entry), and its window is open and not yet
ended. An automatic roll into the next window is not a decision. Derived only; carried and the log are unchanged.
Reopened the same day: a clock-in before the last roll counts too (work in an ended window rolls the plan on at
clock-out), so the test is "clocked in to it today", or status in progress, or a move after the last roll.

### Amendment 73 (slice 113): a session's start and end can be set to when they really happened
A session started when ▶ was pressed, so work begun earlier was lost. `editSession` sets a session's start (and a
finished session's end) with three rules: nothing in the future, the end after the start, and no overlap with the
plan's other sessions. The window's clock-in moves earlier with an earlier start. The fix adds `edited` (when it
was made, local stamp) to that session; worked time, show-ups and every total keep being derived from sessions.

### Amendment 74 (slice 114): expenses on a day that belong to no window or plan
A bill paid today with no window or plan had nowhere to go. It is kept in a new list, `dayCosts` (a plan cost plus
its `day`), stored, synced and backed up like plans. `withWindowCosts` turns each into a plan-shaped row on its day,
so the daily limit, Timeline and Money count it with plan and window costs. Empty until used; nothing migrates.

### Amendment 75 (slice 115): completing with almost no time logged asks for the real start
Slice 113 offered "Started earlier?" only while a plan was running, so ▶ then ✓ in the same minute saved a 0-minute
session. Completing a plan whose last session is under 2 minutes now opens the same "When did you start?" sheet; the
chosen start is saved with `editSession` and the end stays at the minute of ✓. The app still never guesses a start.

### Amendment 76 (slice 116): stopping with almost no time logged asks too; the planned start is offered
Slice 115 asked only on ✓; ⏸ "Stop here" in the same minute as ▶ still saved a 0-minute session. Stopping with under
2 minutes logged now opens "When did you start?" before the stop note. `startChoices` puts the plan's planned start
(same day) first. The app still never guesses: the owner picks.

### Amendment 77 (slice 117): every stop and complete confirms the start
The owner wants the start confirmed at every ⏸ and ✓, not only when under 2 minutes were logged. The stop or complete
is saved first (nothing is lost if the sheet is closed); "When did you start?" then opens with "Yes, started HH:MM" as
the one-tap answer. After ⏸, closing it opens the stop note.

### Amendment 78 (slice 118): head start, work begun before its window
Owner, 2026-12-27 (PBI 34). A head start is real ▶ time on a window's plans before the window starts, in free time:
minutes inside any other window of that day stay that window's. A plan planned to start before its window and end
inside it is a planned head start: it is not "outside the window" and shows "Planned to start early, HH:MM (N head
start)". Planned times alone are never worked time. Same day only; rest, level and multi-day windows have none. The
minutes stay on the plan's sessions (worked once), the clock-in reads early, and time won still needs an early finish.
Nothing is stored. Rejected: storing head starts (they would drift from the sessions they come from).

### Amendment 79 (slice 119): head starts as a habit, with my own record
Owner, 2026-12-27 (PBI 34): urge head starts with historical evidence, creative but realistic. The evidence is the
owner's own finished day windows: with and without a worked head start, and how many finished on time (every plan
done by the window's end). The nudge needs at least 3 past head starts and 15 free minutes right before the next
window with plans still to do, and stops once the head start begins. No invented figures, no streaks, nothing stored.

### Amendment 80 (slice 120): the pressure calendar on the Timeline story
Owner, 2026-12-27 (PBI 37): one map of the day, week, month and year showing when I was busiest and how much I got
done under that pressure, with plans, costs and velocity. Of three designs (pressure calendar, load and progress lanes,
busy against progress map) the owner chose A, the pressure calendar. Busy is window coverage (overlaps once, rest and
span windows left out) or planned plan minutes when more; heat is relative to the busiest day in view so a quiet month
still shows its peaks; progress is plans done of plans dated that day, as the story river already judges days. Nothing is
stored. Rejected: an absolute busy scale (a light month would look blank), and counting rest as busy.

### Amendment 81 (slice 121): Goals, a tab of its own
Owner, 2026-12-27 (PBI 35, design approved with "Start Goals"): the list is called Goals and takes a slot in the phone
bar; Trips moves into More (the computer's side list has room for both). Each card reads only what the 1% rule already
counts: done plans linked to the goal, with their sessions and windows. A goal with no plan in any window yet is listed
apart so it comes up when a window is planned. Nothing is stored. Rejected: a sixth slot in the bar (it would cut the
labels on a 320-pixel phone) and a separate goals store (the effort goals of slice 92 already hold them).

### Amendment 82 (slice 122): One goal's page and Done when
Owner, 2026-12-27 (PBI 36, design approved) and 2026-12-28: "Done when" is set in Hours (that much work, by a date if
given) or as a span kept at so many minutes a day (Days, Weeks, Months, Years, By a date). For a span, the day's target
is those minutes, not 1% of the total, and the goal is done only when the span is over and the minutes are in; hours goals
keep the 1% rule. Every real worked minute counts, past the day's target too. The target is still held as total minutes
and a deadline, so the list, Today and the 1% strip read it as before; `doneWhen` and the goal's `actions` are optional
fields on the goal's effort. Rejected: a separate store for goal targets (sync and backups already carry the goals list)
and counting planned minutes instead of worked ones.

### Amendment 83 (slice 123): How many minutes for this goal?
Owner, 2026-12-27 (PBIs 35 and 36, design approved): + Plan on a window lists the goals that need time today and asks
how many minutes for the one picked, with its share of today's 1%, the finish date at that many minutes a day and the
fit in the window after the other plans. It adds an ordinary plan linked to the goal, so nothing new is stored. After ✓
the real worked minutes count, past the plan and past the 1% too. Rejected: rounding the minutes to the plan, and adding
the goal without asking for minutes (the window would not know how much time it takes).

### Amendment 84 (slice 124): Do it now, Plan it, the pause day and the compounding line
Owner, 2026-12-28 ("Approve recommended"): ▶ Do it now adds what is left of today's 1% to the running window and
clocks it in, or starts a window named after the goal; Plan it puts the minutes in the next free slot (room in a
window first, else a gap, today or else tomorrow). Both offer Undo, which removes only the plan and the window it
made, so nothing changed since is lost. The first day missed in a Monday to Sunday week keeps the streak as its pause
day; a second miss ends it. The goal page's compounding line says what the days met really moved, in minutes and as a
share of the target, not a compounded estimate. Nothing new is stored. Rejected: "Move it" (not asked for yet), a
compounded "≈ 13% further" figure (it overstates what the minutes did), and a pause day you spend by hand.

### Amendment 85 (slice 125): Today at a glance row
Owner, 2026-12-28 ("Approve recommended", design A): on today, in the Release 1 layout, one row of 4 tiles, Time left ·
Money left · 1% today · Next, replaces "Goals today" and "Today at a glance" at the top of Today, so a window shows on
the first screen. Time left is the planned work left (the same figure as Today at a glance), Money left the daily limit
less what is spent ("—" with no limit, never $0), 1% today the goals met and the minutes to go, Next the next window to
start. The tiles open sheets with the old cards inside, every figure and button kept. Other days and the classic layout
are unchanged, and nothing new is stored. Not chosen: B (a 2×2 grid) and C (one band).

### Amendment 86 (slice 126): Schengen card and Today line
Owner, 2026-12-28 ("Approve my picks", PBI 40): the Schengen card lives in Trips, and Today shows one line only while
you are in the area or a visit starts within 30 days. `schengenStatus` is built on the existing 90/180 count (every day
in the area counts, entry and exit days included, in the 180 days ending on the day checked, as the EU short-stay
calculator counts). In the area, the latest exit uses only the stays up to this one, so a later plan never shortens it;
that later visit is checked on its own and says the first day it goes over 90. Days come from past stays, trips and
windows with a place. Nothing new is stored. Not chosen: the card always on Today.

### Amendment 87 (slice 127): Plan a Schengen visit
Owner, 2026-12-28 (deck slide 25, "Approve my picks"): a visit is planned from the Schengen card and checked as its dates
change. Saved, it is a window for its days (with its place, zone Schengen) and a planned trip (flights in and out, one
stay, an entry fee as a one-off cost linked to the trip and marked cost-only), so no new kind of record is stored and
the forecast counts the costs as it counts any planned trip. The money lives on the trip only, not in the window's
budget, so it is never counted twice; the window and the trip cover the same days, which the 90/180 count counts once.
The stays total is kept as a price a night, to the cent. Undo removes all three.

### Amendment 88 (slice 128): Still there? before a Schengen stay ends
Owner, 2026-12-28 (PBI 40.5; "Proceed with all PBIs"): while in the Schengen area, Today asks "Still there?" 30, 7 and
2 days before the stay's last day, and the same marks are notifications (kind "stay", 09:00). "Leaving as planned"
stores one answer (`stayReplies`: the last day and the mark), so only that reminder is answered and a changed last day
asks again. "Staying longer" checks the new last day with the slice 127 check, counting only visits that start by it,
and offers the last allowed day when the choice goes over; it is never saved over 90. Saving moves the end of every
record of this stay (a trip's stay and return flight, a span window counted as Schengen, a stay record), so the counts,
the trip's nights and the forecast follow without a new kind of stay. The reminder already passed for the new last day
counts as answered. Undo restores the records as they were.

### Amendment 89 (slice 129): Schengen in Money, Timeline and Goals, and past travel from a CSV
Owner, 2026-12-28 (PBI 40.4 and 40.6, deck slide 24; "Proceed with all PBIs"): the same count shows where it matters,
read from the same stays (trips, span windows, stay records), so nothing new is stored. Money lists each Schengen trip
ahead with its days, the days left after it and its cost as the forecast counts it; an optional trip counts its own days.
Timeline shows the last and next 180 days as a band, past solid and planned faded. A money goal shows its days when its
place is a Schengen country or city, or the city of a trip stay in the area. A template import with stays shows the
days it adds and today's days left before and after, and can be undone in one tap until anything else changes; the
undo is held in memory for the session, never stored.

### Amendment 90 (slice 130): Cards as of today, plan a card payment, and the Check line
Owner, 2026-12-28 (PBI 38.1 to 38.3, deck slides 20 and 21; "Approve my picks"): a credit card keeps its statement,
due day and minimum as an optional `card` field on its account; a debit card is a name on its checking account, so its
spending already leaves checking that day and no ledger change is needed. A card payment is planned once, stored in
`cardPayments` (card, from account, amount, basis, date, planned or paid), and counts in the forecast as a projected card
payment on its date, never in today's balances. A credit card due within 31 days with something to pay and nothing
planned on or before its due date is listed in Check, offering the statement (else all owed) 2 days before the due
date, never before today. Nothing is ever paid by itself: only the owner's Paid (slice 131) records a payment.

### Amendment 91 (slice 131): The card payment on its day
Owner, 2026-12-28 (PBI 38.4 and 38.5, deck slide 21, design A): a planned card payment shows on its date as an amber
card on top of the first open window that day that is not a rest, else on top of Today; one still planned after its
date shows on Today until it is paid or moved. On its day the Next tile shows it. Reminders are a note the day before
and on the day at 09:00, sent like other reminders (in the app while open, or by NORTH's server once its notifications
are on). Paid adds one actual card-payment transaction dated today (checking down, owed down) and marks the plan paid;
Move date changes its date. Both can be undone in one tap for the session. Nothing is ever paid by itself.

### Amendment 92 (slice 132): Your year
Owner, 2026-12-28 (PBI 39.2 and 39.3, deck slides 15 and 23; the year view shows both, past solid and ahead faded):
Money shows the last 12 months and the next 6 as one bar a month of everyday, bills and trips, kept apart. Every
figure comes from the Compass money story (`spendItems`): rule occurrences less what matched transactions paid, real
transactions, plan costs and daily living ahead, so the year agrees with the rest of Money. Day-to-day spending is
everyday, Trips & events is trips, every other class is bills. The past starts at the first real transaction: months
before it stay empty rather than guessing bills back. Optional (maybe) costs are never counted. A month's biggest
change is the everyday or bill group that grew most since the month before (daily living is left out). Trips are
named from their trip and get their days from their flights and stays. Nothing new is stored.

### Amendment 93 (slice 133): Money opens on one answer
Owner, 2026-12-28 (PBI 8, deck slides 16 and 19: dashboard A as the landing, Month first, a monthly bill counts on
the day it's paid): Release 1 Money opens on Safe to spend today = (cash as of today in checking and cash accounts,
from real rows on known accounts) minus (bill rules due from today to the day before the next payday, less those a
matched transaction already paid that month, plus planned card payments by then), divided by the days left. Payday is
the next expected income rule (not optional) within 45 days; without one the period ends with the month. No checking
account is unknown. This month = the daily limit for each day so far (else the daily living rate) minus everyday
(Day-to-day) spending so far. Next bill = the first bill rule occurrence from today, within 62 days. Check = accounts
whose newest real row is older than 14 days, and cards due within 31 days with nothing planned (slice 130). Maybe-money
is never counted. The money screens below stay as they were and editable; nothing new is stored.

### Amendment 94 (slice 134): Try a what-if
Owner, 2026-12-28 (PBI 8, deck slides 17 and 19: B one tap away from A). The choices are derived, never stored:
each undecided or waiting goal with a cost and a start date in the next 12 months (yes = in the plan), each credit card
due within 31 days with nothing planned (yes = a planned payment of what is owed now, two days before the due date),
and moving $200 from checking to savings when both exist (yes = a transfer today). A path is a set of yes/no picks;
`applyPath` is pure, so trying recomputes the same forecast (checking at the end of the choice's month) and Safe to
spend today (amendment 93) on a copy. Apply saves that same result into goals, card payments and transactions, and
Undo restores the three lists as they were. Optional (maybe) money is never a choice and never counted.

### Amendment 95 (slice 135): Repeats, and asking once
Owner, 2026-12-28 (PBI 8, deck slide 14: "You say once; it asks, never guesses"). A bill is still a recurring rule;
nothing new is stored. Add an expense takes Repeats? (Once, Weekly, Every 4 weeks, Monthly, Yearly); anything but
Once adds a committed expense rule starting the day after, so today's expense is never counted twice. The schedule
type gains `yearly` (month and day; 29 February falls on the 28th in other years). The question is derived: one
entry of the same thing (first three words, letters only) in each of three months running, ending this month or
last, within 20% of their median amount and 6 days of each other, and no non-one-off rule of that name already.
Monthly bill adds a committed monthly rule on the median day; Not a bill adds a paused rule (category "not a bill")
so the question never comes back, and both can be undone or edited in Commitments.

### Amendment 96 (slice 136): Upload your history in four steps
Owner, 2026-12-28 (PBI 39.1, deck slide 22). The import keeps one engine (template, bank CSV, journey-v8) and its
review; the four steps are a frame over it. "What we found" is the template's own counts under the deck's names.
"Need a look" is read from the file's rows as edited: one description twice or more in one calendar month (Keep
one leaves the later rows out, Both is remembered for this file), and a stay with no zone in a city NORTH cannot
place (Pick country writes that country's zone into the row, adding the column if missing). "Your year is ready"
is the year view of amendment 92, so it always matches Your year; Undo import is slice 129's undo. Nothing new is stored.

### Amendment 97 (slice 137): What was spent today, and an over-limit tile that fits
Owner bug, 2026-12-29. The day's spent figure already summed every cost on the day (plans, a window's own costs,
expenses outside any window), but only the last kind was listed. `daySpendLines` reads the same items the limit
reads, with the same day rule (`costDay`), so the list and the total cannot disagree; where a line came from is
told by the item it sits on. Times are shown on the phone's clock; a time saved without a zone is UTC. The glance
tile drops the word "over" from its amount (the tile's title says it) and fits the amount to the tile by measuring
it, rather than a fixed small size, so it stays as large as the tile allows. Nothing new is stored.

### Amendment 98 (slice 138): A store run, things to buy with the price of each
Owner, 2026-12-29. A store run is a plan or window whose action items are things to buy. Rather than a second
list beside costs, each priced item is written as a cost of its plan or window (kind Shopping, id "buy:" + the
item's id): planned until bought, spent from the tick. Every reader of costs (the daily limit, Spent today,
Timeline, Compass, Money) then counts it with no change, and nothing is counted twice because the "buy:" costs
are made again from the list on every change. Costs you add yourself are never touched. Unticking keeps the price.
Spent today adds a By kind breakdown of the day's spent costs (`spentByKind`), so Shopping stands apart.

### Amendment 99 (slice 139): The plan row follows its list's width, not the screen's
Owner screenshot, 2026-12-29. On a computer the window card sits beside the tray, so it can be far narrower than the
screen. The rule that puts a plan's buttons beside its name now asks the plan list (a CSS container query, 520 px)
instead of the screen (560 px), and the name keeps a 12-letter minimum beside them. Layout only.

### Amendment 100 (slice 140): Money shows one span at a time, with the old page one tap away
Owner, 2026-12-29 and 2026-12-30 ("Build this design"). Money becomes one page with a Today · This month · This year
switch and the same four blocks for each span (spent, where it went, coming up, you have). No new money rule: Today
uses the daily limit's own sums (budgetStatus, daySpendLines), and the month and year use spendItems, the list behind
the year view and the money story, so the numbers agree with the rest of the app. The old page is kept whole behind
a per-device switch (`north.money` = previous), as the quick rollback; nothing is stored differently. Test suites
written before slice 140 keep testing the old page, as slice 104 did for the classic layout.

### Amendment 101 (slice 141): a session's end is asked too, and time can be added on another day
Owner, 2026-12-30 (PBIs 47 and 48). After ⏸ or ✓ the sheet asks for both the start and the end of the session it
just closed, using the slice 113 rules (not in the future, end after start, no overlap). When the end of a done plan's
last session changes, its done time and its window's clock-out (if they were that end) move with it, so pace,
"finished late" and the window clock agree. ▶ stays a clock-in at this minute and so only shows on today; on a day
before today a plan not done gets Add time, a past session with Started and Ended (`addSession`), kept in time order.
No stored shape changes: an added session is an ordinary session.

### Amendment 102 (slice 142): ▶ on a later day moves the plan to today, then clocks in
Owner, 2026-12-31. A session can't be logged ahead of time, so ▶ on a later day's plan means the work starts now: the
plan is moved to today with the same rule as ⇢ (`moveTo` at this minute, so it joins the window running now if any)
and then clocked in (`planClockIn`). A confirm sheet names both steps first, since a stray tap would otherwise move a
plan. No stored shape changes.

### Amendment 103 (slice 143): receipts are read on the phone and checked against their own total
Owner, 2026-12-29 and 2026-12-31. The on-phone assistant (Qwen2.5 0.5B) reads text only, so a receipt photo is read by
Tesseract in a worker, with its program and English data served by NORTH itself and cached on the phone; the photo is
never sent anywhere, and the CSP is unchanged. Reading is not trusted: every line is shown to fix, and the lines are
checked against the receipt's printed subtotal (or total less tax), with subtotal plus tax against the total. A
difference is shown and approving with it is an explicit choice. Approved lines become bought store-run items
(slice 138), so they count once, as Shopping. Classes start from a fixed list; owner-set classes are learned per word.
A plan or window keeps `receipts` (lines, classes, the text read, no photo) for history and later training (PBI 46).

### Amendment 104 (slice 144): a balance holds what came before it; the year starts at the first record
Owner, 2026-12-31 ("Fix wrong numbers", after the number check). A balance entered for an account on a date is what
the account held then, so it already holds every earlier posting: an account moves from its latest balance and from
postings on or after its date (`balanceStarts`, `postingCounts`), in both the snapshot and the forecast. Earlier
postings stay spending. Money's This year starts at the first record (`recordsSince`), the rule Your year already
used, so pay and bills cover the same months. A positive transaction with the category "refund" is a refund, read at
calculation time so data already imported is right without being rewritten. Real payments that name a priced stay's
city and add up exactly (within 1%) to its price pay for it (`stayPaidByTransactions`), joining the reconciliation's
`paidBy`; anything less certain is left for the owner, so two costs are never merged by a guess. No data changes.

### Amendment 105 (slice 145): three answers on top of Money, each with its source and date
Owner, 2026-12-31 (asks review step 2, "Add 3 lines on top"). Money opens with Left today, Until payday and Watch
above the slice 140 page, which is unchanged. They reuse the numbers already on the page: Left today is the day
view's limit less spent, Until payday is `moneyCalm`'s safe (cash less bills and planned card payments before
payday), and Watch is its checks plus the bill questions. `Safe` now carries the sum behind it (`cash`, each with
the date of its latest record, and `bills`), so the screen shows the same lines the total is made of. `balanceAsOf`
gives each account's latest real record up to today; an account with none is unknown, shown as "—", never $0. Hiding
the lines is a per-device view choice. No data changes.

### Amendment 106 (slice 146): empty runs in the Timeline story fold into one line
Owner, 2026-12-31 (asks review step 3, "Start step 3"). `foldStory` turns the story's chapters into rows: two or
more chapters in a row with nothing planned (and not the one under way) become one fold row with the first and last
day and the chapters inside; everything else stays a row of its own. It is applied at Week, Month and Year only; the
Day scale's chapters are windows and stay one per line. Every chapter is still there, folded or not, and opening a
fold is a view state. **Show every line** is a per-device view choice (`north.story.fold`). No data changes.

### Amendment 107 (slice 147): real minutes worked, and a nudge when nothing is timing
Owner, 2026-12-31 (asks review step 4, "Start step 4"). `workedBetween` sums the plan sessions that started in a
period: a session as ▶ and ⏸/✓ recorded it is "timed", one with `edited` (a start or end set by hand, including
Add time) is "set by you". The Timeline story shows it beside the planned minutes. "Earned" keeps its meaning
(planned minutes of plans done), because the time bank and offers are built on it; Worked is a second number, not a
replacement. `startNudge` picks the first window under way for `START_NUDGE_MIN` (10) minutes with open plans,
no session since its start, and nothing running anywhere. `startFromNudge` clocks in and, for a start before now,
edits it through `editSession`, so the session is marked as set by you and the window's clock-in moves with it.
Not yet is a per-device list of window ids (`north.nudge.start.no`, last 50). No stored shape changes.

### Amendment 108 (slice 148): Schengen close-out: unknown past, border counts, Try dates
Owner, 2026-12-31 (asks review step 5, "Start step 5"). `schengenKnown` is true once there is a border count or any stay
on or before today; until then every Schengen number shows "—" (never 90), with Add them, a border count, or "not in
the area" (a count of 0 today). `Workspace.borderCounts` (optional, synced like the other lists) holds counts a border
officer gave. `applyBorderCounts` runs oldest first: in the 180 days to a count's date, missing days are added as the
latest free days up to that date (they leave the window last, the careful choice), extra days are dropped oldest first
(they would leave first). The owner's stays are never edited; each count reports what the stays give. `allPresence`
now takes `today` (adding window days) and applies the counts, so the card, band, Today line, Money, goals, reminders
and push targets count the same. `tryDates` checks a stay against 90 − buffer (0 to 3, default 2, kept per device in
`north.schengen.buffer`): first day past the line, must leave by, first dates that fit, full 90 again. Nothing is stored
unless the owner chooses Plan this visit (slice 127's window and trip, with Undo).

### Amendment 109 (slice 149): the Money home: NORTH tracks income, cards and net worth
Owner, 2026-12-31 (Money feedback: "it's completely on me to update and keep track"; the owner's mockup). The top of
Money is one section, `MoneyHome`, above the existing blocks (kept). **Net worth** is every account in the main currency,
with what is owed on credit cards as one part. **Found for you**: `findIncome` groups real income records by payer
(bank words, dates and numbers removed), needs 3 pays within 10% of each other, and reads the rhythm from the days
between them (7 a week, 14 every 2 weeks, 12–19 twice a month, 27–34 a month); the kind is a guess from the words
(payroll → W-2; LLC, Stripe, PayPal → 1099; Zelle or Venmo early in the month → Rental). A payer that matches an
income rule (a shared word, or the same rhythm and amount) is checked instead: the last 2 pays differ from it by more
than 5% → "now pays"; 2 pays missing → "stopped". Yes adds or changes one income rule (ids `inc:found-…`) and its
label; No only records the question's key in `Workspace.moneyAsk.answered`; neither is asked again. **Twice a month**
is a monthly schedule with an optional `day2` (24 pays a year); every other schedule is unchanged. **Rates**: a year
over 365, 52, 12, 4 or 1, and an hour over hours a week × 52 (hours per income in `moneyAsk.hours`, 40 if not set);
the total counts incomes running today. `editIncome` changes pay, rhythm, kind, start and stop (why it stopped in
`moneyAsk.stopReasons`) and nothing else. **Cards**: a plan or day cost may carry `cardId` (a card account, a
checking account's debit card `<id>:debit`, or cash). A card's balance shown is its records' balance plus the spent
costs paid with it after its balance was set (`moneyAsk.balanceAt`, a UTC minute) or, if never set here, after its
latest record. No transaction is made for those costs, so nothing is counted twice; a balance set here is an
opening-balance record `bal-<account>-<day>` (never `ob-`, which the accounts editor replaces). The last card used is
`moneyAsk.lastCardId`, so the next expense starts on "same card". **Try a what-if** (more income, less spending, a goal
in month 1–12) draws net worth for 12 months and stores nothing. `moneyAsk` is optional and syncs as a doc field; the
previous build ignores it and `cardId`. The "Previous Money view" link is removed (the owner did not want it); a device
already on that page keeps its Back button.


### Amendment 110 (slice 150): time as currency on the Plan view
Owner, 2026-12-31 (Plan View + Time as Currency, PBI-4 to PBI-6). `timecurrency.ts` is pure and stores nothing but
two optional settings. A plan may carry `timeKind` (deep, admin, learning, shallow, recovery, buffer), `mult` (0.5–1.5)
and `worthMinor`. Without a kind it is guessed: the plan's words, else a rest, else its window's category (work →
admin, growth → deep, chores → shallow, self, training, meals and sleep → recovery), else admin; the guess is shown as a
guess. The multiplier is the plan's, else the kind's default (Deep 1.4, Admin 1.0, Learning 1.2, Shallow 0.7, Buffer
0.8); Recovery is always 0. **Effective hours** (EH) are minutes worked × multiplier: sessions count on the day they
began, and a plan done without a clock counts its planned minutes on the day it was done. **Free time** is the waking
day (routine dayStart–dayEnd) left from now less that weekday's must-haves (not sleep). **Time wealth** is free time ×
your usual multiplier (productive EH ÷ productive time over 30 days, 1 if none). **Productivity** is EH ÷ (productive
minutes × 1.5), out of 100. **Your productive hour** is `Workspace.timeMoney.hourMinor` if set, else the running
income ÷ 2,080 hours, else not set (no dollars shown). Budgets by kind (minutes a day, `timeMoney.budgets`, defaults
Deep 120, Admin 90, Learning 60, Shallow 30, Recovery 60, Buffer 30) scale by days in the span; alerts warn when
shallow or buffer time is over budget, and when deep time is under budget in a finished span. **Return** is worth ÷
(EH × your hour). `timeMoney` syncs as a doc field; the previous build ignores it and the plan fields.

### Amendment 111 (slice 151): bulk actions, Undo and More on the Plan view
Owner, 2026-12-31 (Plan View + Time as Currency, PBI-1, 2, 7). `bulk.ts` is pure. `bulkApply` changes only the plans
selected: status through `withStatus` (so done stamps doneAt as before), a planned cost per plan or per hour planned
(a plan with no planned length gets none and the message says so), a move to a window through `assignToWindow`, or a
new day through `movePlans` with an optional start and end (the plan leaves its window). A day and a window together,
a time without a day, an end not after the start or a cost of $0 is refused (`bulkProblem`). `bulkDelete` removes the
plans and their ids from every window. `splitRemaining` keeps the minutes worked on the plan and puts the rest in a new
plan "(rest)" ranked right after it in its window (the window's open plans are ranked in the order shown). Undo keeps
the plans and windows before the last change in memory for 10 seconds and puts them back with one save; nothing new
is stored. Keyboard keys are ignored while typing or with a sheet open.

### Amendment 112 (slice 152): the dense timeline on Today
Owner, 2026-12-31 (Plan View + Time as Currency, PBI-3). `dense.ts` is pure. The layout is `cards` unless this
browser saved `timeline` under `north.plan.layout` (a per-device view choice, like the theme; not synced, not in the
vault). The timeline renders the same windows and free slots as the cards, with the same handlers (done, clock in and
out, open, select, Undo, drop onto a window), so no new data path exists. Folding is kept in memory for the visit.

### Amendment 113 (slice 153): Data storage as a graph
Owner, 2026-12-31 (Data Storage Plug-in-Play, FEAT-DS-001). `datagraph.ts` is pure: it turns what the app already
knows (records and size from the vault, the sync state, the server's last device, the last backup time) into nodes,
link states and stats. The graph is plain positioned buttons over SVG lines, so it works offline, by keyboard and with
a screen reader. Actions reuse existing paths: sync (`syncOnce`), "Use this copy" (`linkDevice` replace, after a
`before-restore` safety snapshot so Undo works), Disconnect (drops `syncId` only), backup (`createArchive`). The
activity log (`north.data.audit`, newest 200) and the last backup time (`north.backup.last`) stay in this browser: no
plan names, no keys. Shared workspace is shown greyed out until it exists.

### Amendment 114 (slice 154): Kill The Data
Owner, 2026-12-31 (Data Storage Plug-in-Play, Figure 2). Order is enforced in the UI: files are made and locked only
with a password the meter calls Strong or better; Confirm deletion stays disabled until a download or an email succeeded
and the owner ticked "I have the files"; then KILL, the vault passphrase (checked by unlocking a second vault handle) and
the checkbox. Each file is a self-contained HTML page: PBKDF2-SHA256 (600,000 rounds) and AES-256-GCM over the gzipped
report, with the decryptor inline and a strict CSP, so it opens offline in any browser. The password is never stored.
The data excludes the NORTH key, the cloud link and the assistant settings. The server route `data/erase` (scope
`sync` or `all`) needs the NORTH key; `all` also clears reminders (and cancels those queued in QStash), push
subscriptions, plans and proposals, and the email address. The server is wiped first; if it fails, nothing is deleted.
Google Drive is shown and disabled: NORTH has no Drive connection.

### Amendment 115 (slice 155): Import Data Package
Owner, 2026-12-31 (Data Storage Plug-in-Play, PBI-5). The importer reads the same locked pages Kill The Data writes
(each carries the full data set, so one file or the zip is enough) with `unlockFile`; the password is cleared once it
opens. `checkImport` refuses other versions and damaged lists; `planImport` matches records by id per collection (new,
same by canonical JSON, different); `applyImport` merges (records only in the package are added; on a difference each
collection keeps this device's record unless the owner picks the package) or replaces (collections the package lacks
are emptied). `checkMapped` refuses a result whose transactions have no postings or point at a missing account, so a bad
package can't break the app. Device-only fields (cloud link and keys, assistant, name, demo flag, timestamps) are
never read from a package. A brand-new workspace (only its starter accounts) has no merge choice. The import needs
the NORTH passphrase (and REPLACE when replacing existing data), keeps a safety copy first (refusing if it can't), and
is undone with that copy. Onboarding's "Start from a data package" sets a one-shot session flag that opens the dialog.

### Amendment 116 (slice 156): The window card

**Decision:** the Plan view opens with one card for the window in focus (running now, else the next open one that day), after FEAT-PLAN-002 Figure 1. The card only draws; every change goes through the Plan view's existing paths (clock in and out with the start confirmation, the stop note, costs, the move sheet, the plan sheet, reorder, rename with Undo), so clocks, the ledger and Undo stay one path. The bulk panel moves next to the card (below it on a phone) instead of floating, and opens with Bulk edit shown. Card rows carry their own attribute, not data-plan-id, so the keyboard and the window list are unchanged. The existing focus block, time bank and window list stay below.

**Rollback:** revert the slice's commit; nothing is stored.

### Amendment 117 (slice 157): The timeline with time currency

**Decision:** Timeline follows FEAT-PLAN-002 Figure 2: window blocks carry time and cost pills, plan chips carry kind, multiplier and cost, and a footer holds the legend and + Plan / + Break / + Focus session. The Time Currency panel (TimePanel) sits in the right column on a computer and as a strip under the timeline on a phone; it reads the same numbers as the bar on top (timeToday), and Complete now / Pause day act on the plan that is timing through the same confirm steps as everywhere else. The window card (slice 156) shows only in Cards, so the two views do not repeat each other.

**Rollback:** revert the slice's commit; nothing is stored.

### Amendment 118 (slice 158): The time dashboard

**Decision:** the time dashboard follows FEAT-PLAN-002 Figure 3 and opens wide on a computer (up to 1120 px): KPI tiles, spent vs budgeted as vertical bar pairs (spent solid in the kind's colour, budget dashed), the weekly heatmap with a key, the 30-day forecast as an area with hover values, and ROI cards. The numbers are unchanged (timeToday, timeSpan, wealthAhead, topRoi, timeSinks); the balance tile adds today's free effective hours to the 30 days ahead and prices them at your productive hour. The figure's side navigation is not copied: NORTH keeps its own tabs.

**Rollback:** revert the slice's commit; nothing is stored.

### Amendment 119 (slice 159): Time as currency in plain words

**Decision:** effective hours are shown as "focus h", never "EH". Free time is shown in real hours; its dollar figure is always "≈$N … of your time" / "your free time's worth" and is stated not to be money you have, so it cannot be read as a spending figure beside Money left. The dashboard leads with a one-sentence summary and a "How is this worked out?" breakdown. The Today tile for planned time left is "Plans left".

**Rollback:** revert the slice's commit; nothing is stored.

### Amendment 120 (slice 160): Planned vs used time in place of time worth

**Decision:** the time bar and panel show planned time used ÷ planned time today (real minutes worked on today's plans over their planned minutes; above 100% is marked over plan) and time not planned yet (free waking minutes left less planned work still to do). No dollar figure appears on Today; the worth of time stays inside the dashboard. Supersedes the time-value-left part of amendments 116–119.

**Rollback:** revert the slice's commit; nothing is stored.

### Amendment 121 (slice 161): Repeating plan costs

**Decision:** a plan cost asks how often it comes back (Once by default) and, if it repeats, who it is paid to. A repeating cost makes a committed Rule (the same repeatRule as slice 135) effective from the day after, on the account it was paid from (credit card, else checking), and the cost keeps ruleId, repeat and payTo. Removing the cost does not delete the bill; the bill is changed or stopped in Recurring commitments.

**Rollback:** revert the slice's commit; bills made stay as ordinary Rules.

### Amendment 122 (slice 162): One balance per account

**Decision:** every balance entry point writes through one function (setBalances): a balance record dated today per changed account, replacing any set earlier that day, with the minute noted in moneyAsk.balanceAt so later card spending moves it. Accounts edits that same current balance instead of opening balances with their own date. A new debit card on a checking account whose balance is known reuses it.

**Rollback:** revert the slice's commit; no data is rewritten.

### Amendment 123 (slice 163): Accounts of one kind

**Decision:** balances are shown grouped by kind with one total. Two accounts of one kind and currency prompt "Same account?". Combining remaps every accountId, cardId, fromId and lastCardId that names the dropped account (also `id:debit`) to the kept one, drops only the dropped account's single-posting balance records and its balanceAt entry, carries over a debit card name, and removes the account. The owner picks the kept account's balance or the sum. "Different" is stored in moneyAsk.notSame. Undo restores the changed fields.

**Rollback:** revert the slice's commit.
