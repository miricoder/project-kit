# ADR-0012: PWA first, native iPhone via free Personal Team

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
Owner has a free Apple Developer account; profiles expire after 7 days.

## Decision
Installable PWA is the default. Expo native build in phase 4 via `npx expo run:ios --device --configuration Release`; documented weekly re-sign; same bundle ID.

## Rejected alternatives
TestFlight/App Store — rejected: needs paid program.

## Consequences
Native work requires the owner's Mac and iPhone; cannot be done from this cloud session.
