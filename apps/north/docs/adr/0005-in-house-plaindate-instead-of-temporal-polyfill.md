# ADR-0005: In-house PlainDate instead of Temporal polyfill

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
Schengen and lodging maths are date-only and must be immune to DST and timezone drift.

## Decision
`PlainDate` represented as epoch-day integers with ISO parsing/formatting; flight instants are UTC with an IANA zone per leg and converted to local dates once.

## Rejected alternatives
Temporal polyfill — rejected: large bundle, still stage-3 API churn. date-fns/JS Date local dates — rejected: DST bugs.

## Consequences
Golden tests: leap years, DST weeks, 90/180 boundaries, overlapping stays.
