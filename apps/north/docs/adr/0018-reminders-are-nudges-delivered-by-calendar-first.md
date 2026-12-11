# ADR-0018: Reminders are nudges, delivered by Calendar first and push later

- Status: accepted
- Date: 2026-12-07
- Slice: 30

## Context
The owner wants to be notified before each planned item's deadline, choosing how many reminders and at
what intervals, in a NORTH look. NORTH is a static PWA on Vercel with no server running. iOS shows a
notification from a closed web app only when a server sends a Web Push message; a web app cannot
schedule one itself. iOS also draws every notification in its own style: an app controls only the
title, the text and its icon.

## Decision
1. A plan or goal has a deadline (plan: day + deadline time, or day at 09:00, or "Remind me at";
   goal: start day at 09:00, and the decide-by day while undecided or waiting) and a list of alerts in
   minutes before it. Each alert is a **nudge** with fixed NORTH wording: a glyph (⚑ goal, ◆ plan,
   ? decision), the name and the time left as title; status, cost and place as body; a motivation
   line matched to how close it is. Pure functions in `packages/domain/src/alerts.ts`.
2. **Calendar first (no setup, works closed):** "Add to Calendar" writes one event for the deadline
   and one five-minute event per future nudge with an alert at its start. The event title is the
   notification title, so each reminder reads in NORTH's style. Choosing one event per nudge (not
   several VALARMs on one event) also avoids Calendar keeping only two alerts per event.
3. **While open:** NORTH notifies each nudge once, through the service worker; a tap opens the goal
   or plan.
4. **Push later (owner choice "both, calendar first"):** the nudge list is the push payload. It
   needs a small scheduler (Upstash QStash) and VAPID keys set by the owner in the Vercel dashboard;
   the server would see send times and an encrypted payload only.

## Consequences
- Calendar alerts arrive from the Calendar app; re-adding after changes may duplicate events,
  depending on Calendar.
- Push notifications from NORTH itself wait on the owner's one-time Vercel setup.
