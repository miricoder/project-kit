# ADR-0017: Goals are owner-ordered decisions with costs, feeding the same forecast

**Status:** Accepted, 2026-12-07

## Context
The owner plans the year around races and trips (an external planner page showed each with race,
flight, hotel, living and other costs, a status such as Priority or Maybe, cost per day against
income per day, and a what-if). NORTH only priced a trip's flights and stays, had no notion of
"not decided yet", and its forecast disagreed with the owner's own plan. The owner asked to move
and rearrange goals freely, review them any time, and see at a glance what is planned, whether it
is decided, and what changed last.

## Decision
- A `Goal` record (workspace `goals`, encrypted per record like plans) holds name, place, optional
  dates, a **decision** (Booked, Decided, Waiting, Undecided, Dropped), optional priority, five
  cost lines, an **in-plan switch**, the owner's **order**, decide-by date, what it waits for,
  notes, a link to a trip, and a **history** of plain-language changes (newest first).
- The decision and the in-plan switch are separate: "Waiting" can still be counted (as the owner's
  plan counted a conditional race) and "Undecided" can be left out. Dropped is never counted.
- Order is the owner's, by drag handle, up/down/top buttons, or by date as a view. Moving one goal
  renumbers all so the order is stable.
- Counted goals add one-time expenses on their first day through `allRules`, so Today, Forecast,
  Ask NORTH and the goals screen agree. A linked trip's priced flights or stays win over the goal's
  own flight or hotel line (no double counting). Days away on a goal with a living cost do not also
  count daily living at home.
- A Goals tab (and a Today card) leads with the next goal and what still needs a decision; every
  card shows its decision, countdown, total, per-day cost against income per day, the cost split,
  and its latest change. A "what if I said yes" line shows the forecast effect of open goals.
- A plain CSV goals file (header names the columns) imports and updates goals by name and date.
- Clearing finance data keeps goals; backups include them and a merge restore brings them back.

## Consequences
- Goal costs are taken on the start date; payment dates (deposits months earlier) are not modelled
  yet. Goals without dates are shown but not counted.
- Goals do not create Schengen presence; Schengen still comes from trips and stays.
