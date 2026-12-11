# ADR-0004: Money as integer minor units

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
spec.md §04 forbids floating-point money.

## Decision
`Money = {minor: number, currency: string}` with `Number.isSafeInteger` checked on every operation and ISO-4217 exponents; FX rates as decimal strings with date and source; conversion rounds half-even once at the boundary.

## Rejected alternatives
Float — rejected (inexact). bignum library for all money — rejected: unnecessary for personal magnitudes; safe-integer bound is ±90 trillion minor units.

## Consequences
Property tests (fast-check) cover associativity, overflow refusal and posting balance.
