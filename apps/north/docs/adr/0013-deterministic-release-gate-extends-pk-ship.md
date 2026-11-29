# ADR-0013: Deterministic release gate extends pk ship

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
Owner forbids LLM self-approval and gate bypass.

## Decision
The project `test_command` runs unit, golden, security, AI-eval (mock provider) and release-gate suites; `tests/release-gate` asserts evidence completeness (required job results, report presence, artifact digest match, zero security fixture violations). CI runs the same command. `pk ship test` and `pk ship audit` remain the recorded gates.

## Rejected alternatives
LLM review of results — rejected by owner and Project Kit premise.

## Consequences
Removing or skipping a required suite changes the evidence manifest and fails the gate.
