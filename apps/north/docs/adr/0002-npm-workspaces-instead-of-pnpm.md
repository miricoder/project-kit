# ADR-0002: npm workspaces instead of pnpm

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
spec.md §05 suggests pnpm. PANKRA uses npm workspaces with a lockfile; `pk ship audit` runs `npm audit`.

## Decision
npm workspaces, `package-lock.json` committed, Node 22 LTS, exact pinned versions, no automatic major upgrades.

## Rejected alternatives
pnpm — rejected: adds a tool the gate does not audit natively; no NORTH-specific benefit at this size.

## Consequences
Lockfile drift fails CI (`npm ci`).
