# ADR-0016: One reconciliation engine for trip costs, with decisions stored on the payment

**Status:** Accepted, 2026-12-07 · **Amends:** the trip-level double-count check of slice 24

## Context
Bug 20261207-NORTH-002: a payment and a priced stay or flight of the same trip were treated as a
duplicate because they shared the trip. Belonging to one trip is not evidence of duplication: a
trip has several hotels, flights, fees, deposits and refunds. The import, the forecast, Today, the
trip totals and the Workspace each need the same answer, and the owner's answer must stick.

## Decision
- `packages/domain/src/reconcile.ts` is the only place that decides whether a payment and trip
  items describe the same expense. Import (`parseNorthTemplate`), the forecast and Today
  (`allRules` via `derive.reconciliation`), trip totals (`tripSpend`) and the Workspace card all
  use its result.
- Evidence, not membership: purpose must agree (lodging vs fare vs other); then city or route
  words, amount (single item or a group of items, e.g. one ticket for several legs), and dates
  inside the stay or travel window add to a score; naming a different stay or route of the same
  trip subtracts. Only high (≥5) and medium (≥3) scores are shown; nothing is linked automatically.
- The owner decides: Same expense (the payment `covers` the items and they are counted once, as
  the payment), Keep both (`distinctFrom`, never asked again), Cost only, Refund of, Unlink.
  Decisions live on the payment rule, so they are encrypted with the workspace, survive reload,
  backup and re-import, and can be changed at any time from Workspace → Trip costs counted once.
- Several payments may cover one item (deposit and balance, instalments); one payment may cover
  several items (one airfare for several flights). A refund covering an item is netted.
- Schengen days come only from flight, stay and Schengen rows and are never read or changed by
  reconciliation.

## Consequences
- No false warning for different cities, routes or purposes within one trip.
- A possible duplicate is counted twice until decided, and that is shown (Today notice, Workspace
  card, import preview) rather than silently changed.
- Not covered yet: splitting one payment across trips, linking actual bank transactions to trip
  items (transactions have no trip field), and carrying decisions inside the CSV file itself.
