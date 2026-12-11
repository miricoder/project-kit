# Proposal: NORTH Planning mode

> Phase 2 of the Project Kit pipeline, for the Planning mode feature (research: docs/research.md).
> Scope and cost. No architecture — that is /design. **Five design options are offered; the owner
> picks one (or asks for new research) before /design starts.**

## v1 in one sentence

A pen-and-paper planning board inside NORTH that works offline on the iPhone, where the owner writes
and draws by hand, connects ideas, pulls in NORTH items (trips, commitments, dates), and sends a plan
to Mail or a follow-up to iPhone Reminders.

## Design options (owner chooses one)

| # | Option | Planning method | Best for |
|---|---|---|---|
| 1 | **Infinite Paper** | Free infinite canvas, pen first (like Notes + Freeform) | Sketching anything, closest to pen and paper |
| 2 | **Plan Board** | Cards + connectors + frames on a canvas, ink on top (like Heptabase / Milanote) | Correlating ideas, collecting pieces of a plan |
| 3 | **Timeline Canvas** | A time axis as the spine: ink and cards placed on dates, NORTH money and Schengen bands under it | Trips, deadlines, money over time |
| 4 | **Mind Map Ink** | Hand-drawn branches from a central goal, auto-tidied | Breaking a goal down, brainstorming |
| 5 | **Notebook Planner** | Pages with planner templates (week, priority matrix, trip, packing) | Structured weekly planning, printable pages |
| 6 | **Plan Notebook** (mix of 2 + 5, added 2026-12-06) | Notebook pages whose templates are frames on a board; one card shows on the Week page and the Board page | Planner structure plus linked, live NORTH cards |

Each option's key functions are shown in the design gallery, `docs/design-options.json` rendered to
`docs/design-options.html` by the /design skill's `scripts/gallery.py`, and listed
in "What v1 does" below, which is shared by all five.

## What v1 does (all options)

- Pen, highlighter, eraser and lasso with smooth, pressure-style ink; finger on iPhone, Apple Pencil pressure on iPad.
- Shapes, sticky notes, text, arrows/connectors that stay attached when moved; move, resize, rotate ("angle").
- Pan and zoom, undo/redo, paper backgrounds (blank, dots, lines, grid).
- NORTH items as live cards on the board (a trip with its dates and cost, a commitment, Schengen days left).
- Saved encrypted on the device with the rest of NORTH; works offline.
- Share a board or selection as PNG or PDF through the iPhone share sheet (Mail, Messages, Files).
- "Send to Reminders": share sheet text, or one tap through a one-time iOS Shortcut ("Add to NORTH Reminders").
- In-app reminders list with due dates, shown on Today when due.

## What v1 explicitly does not do

- No push notifications while the app is closed — needs a push server and scheduling; Phase 2.
- No syncing boards between phone and laptop — waits for encrypted cloud sync.
- No handwriting-to-text conversion — not available to web apps on iPhone.
- No AI reading or tidying sketches — later, with the on-device AI.
- No collaboration or sharing links with other people.
- No direct writing into Apple Reminders/Calendar data — Apple offers no web API; Shortcut or share sheet only.

## Phases

| Phase | Delivers | Acceptance criteria | Effort |
|---|---|---|---|
| 0 | Ink prototype | On the owner's iPhone, a 10-second scribble draws with no visible lag and no dropped strokes; undo works | 1 session |
| 1 | Chosen design, v1 | Owner can create a plan with ink, shapes, connected cards and a NORTH trip card, close and reopen the app offline, and find it intact | 3–6 sessions (option dependent) |
| 2 | Share and Reminders | From the board, a PNG reaches Mail via the share sheet; a selected item becomes an iPhone Reminder through the Shortcut in one tap | 1–2 sessions |
| 3 | Notifications | A reminder set for 10:00 shows an iPhone notification at 10:00 with the app closed (Home Screen app, permission granted) | 2–3 sessions |

## Cost

| Kind | Estimate | Driven by |
|---|---|---|
| Build effort | 7–12 working sessions for Phases 0–3 | The chosen option (Timeline and Notebook need more custom layout than Infinite Paper) |
| Running cost | $0/month for Phases 0–2 (static hosting on Vercel Hobby). Phase 3: $0–20/month | Notifications need a small push service and a scheduler; free tiers may not allow minute-level schedules (ASSUMED) |

**Biggest uncertainty:** how good finger ink feels in Safari on the owner's iPhone — Phase 0 exists to settle it before the rest is built.

## Risks carried forward

| Risk | If it goes wrong | Carried because |
|---|---|---|
| Finger ink feels laggy | Whole feature disappoints | Only a real-device test settles it (Phase 0) |
| Push needs a server | Phase 3 slips or costs money | Owner decision on infrastructure |
| Boards only on one device until sync exists | Plans on phone not on laptop | Sync is a separate, larger piece of work |
| Canvas library licences | tldraw needs a paid licence for production | Choice of building blocks is a /design decision |

## Decision

Recommended: **Option 2, Plan Board**, with Option 1's pen tools inside it. It meets "draw, angle,
correlate, collect" in one place and is the best fit for linking NORTH data. The owner decides; if none
fits, research is repeated with their feedback.

2026-12-06: the owner liked Options 2 and 5. Option 6, Plan Notebook, mixes them and is now the
recommendation. Its cost: about 1–2 sessions more than Option 2 alone (8–14 sessions in total), because
page and board views share one data model. Waiting for the owner to confirm 6.

**Decision, 2026-12-06:** the owner asked to implement it: **Option 6, Plan Notebook**. Built as slice 18
(ADR-0014). v1 shares pages as PNG images (PDF later) and notifies only while NORTH is open (closed-app
notifications are Phase 3).
