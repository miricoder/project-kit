# Runbook — NORTH on Vercel

Production: https://north-blush.vercel.app (project `north`, team `miricoders-projects`).
The app is a static PWA: Vercel serves code only; all data stays encrypted on the owner's devices.

## One-time setup (owner's Mac, from `apps/north`, Node 22, after `npx vercel@latest login`)

```bash
../../skills/devops/scripts/vercel.sh setup --project north --branch claude/great-dijkstra-uk0r1q --scope miricoders-projects
```

This links the folder, connects the GitHub repository, and sets Root Directory `apps/north`,
Production Branch, framework "other" and Node 22. No token is created or stored.

## Every update

Claude commits and pushes to the production branch; Vercel builds `apps/north/vercel.json` and
updates production. Claude then verifies the live URL (HTTP 200, security headers, service
worker, a headless browser run) and records it: `pk ship -C . record staging --url https://north-blush.vercel.app`.

## Rollback

```bash
../../skills/devops/scripts/vercel.sh rollback            # previous production deployment
../../skills/devops/scripts/vercel.sh promote <url>       # restore a specific deployment
```

Installed iPhone apps pick up the restored version on next launch (update banner).
