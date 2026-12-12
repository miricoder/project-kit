# ADR-0014: Plan Notebook — notebook pages that are also boards

Status: accepted (owner chose design 6 on 2026-12-06; judges waived for NORTH)
Date: 2026-12-06

## Context
The owner asked for a pen-and-paper planning mode: draw, angle, correlate and collect plans;
email them to themselves; send items to iPhone Reminders; get reminders from the app. From six
designs (docs/design-options.html) the owner liked Plan Board (2) and Notebook Planner (5) and
asked for the mix, Plan Notebook (6).

## Decision
- One notebook of pages. Page templates: Week (seven day frames + Notes), Board (dotted),
  Priority matrix, Lined. A new owner starts with a Week page and a Board page.
- **One item, two views.** A card is a `planItems` record. A dated card appears in its day on
  every Week page covering that date; the same card can be placed on any Board/Matrix/Lined
  page (`placements` on the page). Editing it anywhere changes it everywhere; each card shows
  where else it lives.
- Ink is stored per page as strokes (points rounded to 0.1 page units) and drawn with
  perfect-freehand 1.2.3 (MIT). "Draw and hold" snaps a rough line, circle or box clean.
- Connectors are per page, between cards, with an optional label; they stay attached when a
  card moves.
- NORTH cards reference a trip, commitment, account or the Schengen counter and are computed
  live from the workspace, never copied.
- Pages are phone-proportioned (420 × 1000 page units) so they are readable on an iPhone
  without zooming; desktop shows the page up to 560 px wide (zoom to 2.5×).
- Storage: `planItems` and `planPages` are workspace arrays, so each item and page is its own
  AES-GCM encrypted vault record and syncs like other records (API entity types extended).
- Sharing: "Share page" renders the page to PNG and opens the iPhone share sheet (Mail,
  Messages, Files); where that is unavailable the image is downloaded.
- Reminders: a card can carry `remindAt`. Due reminders are listed on Today with Done; while
  NORTH is open a notification is shown if the owner allowed notifications. "Send to iPhone
  Reminders" opens the owner's one-time "NORTH Reminder" Shortcut with the card text;
  "Share as text" works without the Shortcut.

## Rejected alternatives
- tldraw: needs a licence key and shows a watermark on the free tier.
- Excalidraw: strong, but a large dependency whose own data model would sit beside NORTH's
  encrypted records; the needed subset is small.
- A free infinite canvas (design 1): the owner preferred planner structure.
- Direct Reminders/EventKit access: not available to a web app; needs the native shell.

## Consequences
- Notifications while NORTH is closed need Web Push (a push service and VAPID keys): Phase 3.
- PDF export is not in v1; pages share as PNG images.
- Page records grow with ink; very dense pages produce larger sync records.

## Amendment, 2026-12-06 (owner feedback on v1)
The owner found handwriting-first cards hard to read and scrolling awkward. Typed planning is
now the primary path: tapping a day opens a full-size day planner where each plan has a
priority (high/medium/low), a deadline time, a reminder, a duration, a category and notes;
plans sort by done, priority, then deadline. Cards render in the interface font. Select is the
default tool so one finger scrolls; ink stays available and two fingers scroll while drawing.

## Amendment 2, 2026-12-06 (slice 20)
Plans gain an optional progress `status` (committed, in_progress, tbd, done) and an optional
`stayed` flag. `done` remains the source of truth for Done, so data saved earlier, reminders and
sorting keep working with no migration. Unfinished plans dated before today are offered for
carry-over once a day when Plan opens; the owner moves each one, marks it done or leaves it
(stayed). Focus (all, this week, a day) is a per-device view setting kept in browser storage,
never in the vault.

## Amendment 3, 2026-12-07 (slice 27)
The owner does not use the pen, highlighter, eraser, note-placing or connect tools, so the
drawing toolbar is removed. Planning is typed: plans per day on the Week page, notes on Board
pages through an Add note button, NORTH cards, Undo and Redo shown after a change. Nothing saved
is lost: existing strokes and arrows still render (arrows can still be relabelled or deleted) and
Page options can remove a page's old drawings. The page data model is unchanged. A day in focus
on the Week page is drawn as one wide card that ends just after its last plan, and the page ends
with it.

## Amendment 4, 2026-12-12 (slice 39)
The owner does not use Board pages, so the Board template is removed: new notebooks start with a Week
page, Add a page offers Week, Priority matrix and Lined paper, and existing Board pages are removed
from the notebook. Their notes are plan items and are kept: they show in Timeline (No date), in the
Windows tray when they are tasks, and on any other page they were placed on. The `board` value stays
in the type so older saved data still decodes.

## Amendment 5, 2026-12-12 (slice 41): superseded for the app
The owner plans every day in windows, so the Notebook tab is folded into Windows: plans are typed into
the day or a window there, and opened in the same plan sheet. Pages (Week, Priority matrix, Lined paper),
Undo / Redo, NORTH live cards, sharing a page as an image and the focus filter are retired. Plan items are
unchanged; `planPages` stay in the vault unused, so nothing saved is lost. Timeline replaces the page
overview (Now / Next / Later and the Day / Week / Month / Year list).

