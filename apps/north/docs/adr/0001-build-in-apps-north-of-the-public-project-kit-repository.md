# ADR-0001: Build in apps/north of the public project-kit repository

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
Owner instructed building NORTH in `apps/north` on a non-main branch of the public project-kit repo. spec.md §01 prefers a private source repository.

## Decision
Build here on a branch; never merge to main. Commit only code, synthetic fixtures and docs. Production configuration, real data, keys and connection strings live only in owner-controlled stores (host secret store, Docker secrets, `~/.claude/project-kit/.env`). Before production the owner decides whether to mirror to a private repo.

## Rejected alternatives
Separate private repo now — rejected: contradicts the owner's explicit instruction; can be revisited at /launch.

## Consequences
Every commit is scanned by gitleaks and `pk ship audit` (files and history). Any personal fixture is a release blocker.
