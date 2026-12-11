# ADR-0011: Private Docker + Tailscale hosting; Vercel evaluated

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
GitHub Pages is rejected by the owner. `pk ship` supports a `docker` target.

## Decision
Docker Compose on the owner's always-on host: api, static web, MongoDB replica set, Ollama on an internal network; only Tailscale Serve exposes HTTPS on the tailnet (never Funnel). Staging is a separate compose project with synthetic data.

## Rejected alternatives
GitHub Pages — rejected (public, static). Vercel — evaluated alternative: viable for the web shell only, cannot reach a tailnet-only API from serverless without supported connectivity; would need a public authenticated API. Kept as owner option.

## Consequences
Smoke checks need a machine on the tailnet; this cloud session cannot reach it, so `pk ship` deploy/smoke steps run on the owner's machine.
