# Remediation log — NORTH

## Iteration 0 — 2026-11-29 (import validation, before any judge round)

**Failed (`pk qa -C .`):** lint — 9 spec sections missing (Architecture, Decisions, Data model, Interfaces, Failure modes, Rollback, Security and privacy, Not built, Strongest counter-argument); no rollback for code or data. a11y — pass (no UI mockups in `ui/`). judge — not judged.

**Changed:**
- `docs/spec.md`: appended "Project Kit plan sections" containing the nine required sections, derived from the existing contract. Original text above the divider unchanged.
- `docs/acceptance.feature`: 34 scenarios appended to close coverage gaps (financial integrity, Schengen edges, imports, authN/Z, CSRF, replay, SSRF, disclosure, AI safety, restore, screenshots, supply chain, artifact digest, accessibility). 21 originals unchanged. Schengen example values verified with an independent brute-force calculation.
- `docs/adr/` 0001–0013, `docs/traceability.md` added.

**Re-check:** lint PASS, a11y PASS, judge FAIL (not judged — panel has 0/3 seats).
