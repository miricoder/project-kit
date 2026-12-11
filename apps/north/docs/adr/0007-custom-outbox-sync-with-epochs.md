# ADR-0007: Custom outbox sync with epochs

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
Atlas Device Sync reached EOL; money conflicts need human review; wipe must fence stale devices.

## Decision
Outbox `{opId, entityId, baseVersion, patch, deviceId, epoch}`; server dedupes opId, checks baseVersion and epoch inside a Mongo transaction (replica set), acks after durable commit; pull by opaque cursor. Sync off until device enrollment.

## Rejected alternatives
Atlas Device Sync — rejected (EOL). CRDT library — rejected: auto-merge is wrong for money. Last-write-wins — rejected by spec.

## Consequences
Highest-risk component; built after the offline core (slice order) with replay/reorder/crash tests.
