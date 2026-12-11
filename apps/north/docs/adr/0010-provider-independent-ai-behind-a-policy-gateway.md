# ADR-0010: Provider-independent AI behind a policy gateway

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
Owner requires local open-weight inference, no mandatory subscription, and approval before consequential changes.

## Decision
`ModelProvider` interface with `mock` (deterministic, used in CI) and `localOllama` (Qwen3 4B default, model digest pinned in release manifest). Remote adapters exist only behind explicit opt-in + server-side key + budget. Gateway: scoped context -> model -> Zod schema -> deterministic policy -> diff preview -> owner confirmation -> typed command.

## Rejected alternatives
Direct vendor SDK — rejected: lock-in. LangGraph now — rejected: no multi-step workflow justifies it in v1.

## Consequences
CI never calls a real model; evals against Ollama run on the owner's host and record results as evidence.
