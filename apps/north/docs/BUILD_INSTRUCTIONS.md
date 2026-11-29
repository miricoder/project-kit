# NORTH — Project Kit build handoff
Repository: https://github.com/miricoder/project-kit/tree/north
Project root: apps/north. Base convention: apps/pankra.
Read docs/spec.md (technical authority), NORTH_Master_Spec.md (brand and interaction), NORTH_Visual_Spec.html (visual reference), acceptance.feature (test contract). Resolve conflicts in favor of privacy and deterministic correctness and record ADRs.

## Start here
Clone the north branch, not main. If already cloned, use a clean worktree for north.
```bash
git clone --branch north --single-branch https://github.com/miricoder/project-kit.git project-kit-north
cd project-kit-north
./setup.sh
cd apps/north
```
Read repository README.md, HANDOVER.md, skills/pipeline/SKILL.md, skills/pipeline/references/phases.md and applicable skill files. Resolve pk launcher using the documented procedure (or absolute path to this clone's bin/pk after setup). Inspect existing PANKRA architecture and Mongo configuration names only; never output values. Determine hardware, hosting and native signing constraints. Use synthetic data only in the public repo. Private owner data is imported locally, never committed or sent to external judges.

## Import and validate
From apps/north, check pk state -C . show. If not initialized, use the documented existing-plan import (pk state -C . import docs --project north). Do not rerun ideation/design solely because an existing spec arrived. Before judge submission, run pk qa -C . and check full coverage; expand the supplied starter acceptance scenarios and fix any schema or proposal/spec gaps via the existing skills. Do not mark anything complete manually or invent a judge verdict. If import rejects any requirement, report and follow the actual gate instructions. Preserve all originals and record ADRs.

## Real pipeline
Follow pk state -C . next and pk gate -C . phase <phase> before invoking each matching skill. Use /handover and /verdict, /remediate for fixes, then /initiate (explicit owner approval required), /build (test first, pk slice done), /devops (CI, private staging, release), /test (pk ship test), /security (pk ship audit), /launch (owner approval, production smoke and rollback drill). Use /pipeline for mode, budget and resume; /graph for traceability. Claude Code uses the installed Project Kit skills; Copilot should read and execute their documented procedures and scripts if slash skills are unavailable. Do not imitate gate success or edit pipeline.json to bypass checks. Judge seats are separate from application Ollama inference; run pk doctor --live / pk keys status according to the README, and ask owner for missing keys or an explicit recorded judge waiver if needed. Never waive test/security.

## NORTH-specific release rules
Use separate north_dev/test/prod databases with least privilege; reuse connection conventions only. No public deployment or real data in GitHub Pages. Private Docker/Tailscale hosting preferred; validate compatible pk ship target and document an adapter if required, never fake smoke results. Vercel is an alternative only with authenticated API and approved privacy plan. Do not change main, root Pages workflow or other apps. Add required CI checks for every north iteration (unit, integration, mobile/web E2E, offline, SAST, SCA, DAST, secrets, AI direct/indirect injection, exfiltration, unauthorized tools, schema, deletion and restore); staging synthetic only. Extend the test command to include mandatory adversarial regression tests. LLM-generated tests require independent deterministic assertions; no self-approval. Block release on missing evidence, failures or high/critical vulnerabilities; deploy the same artifact tested in staging. Use owner-controlled secret stores; no secrets in logs. No production deployment until owner explicitly approves and gates pass.

## Initial output
Report repo/skill inventory, import results, actual next gate, requirement-to-scenario matrix, ADRs, unresolved assumptions, security plan and proposed slices. Do not start implementation before /initiate approval. Then proceed using the existing pipeline, preserving its checkpoints and budget rules. Keep changes scoped to apps/north and any explicitly approved shared CI changes. Do not push main.
