# Runbook — private deploy (Docker + Tailscale)

Synthetic-data staging first, then production with the **same image tag**. Never Funnel, never GitHub Pages.

1. On the always-on host (Mac or mini PC): install Docker, Tailscale, `age`. FileVault/disk encryption on.
2. `cd apps/north/infra && mkdir -m 700 secrets` and create, outside git:
   `mongodb_uri.txt` (`mongodb://north_app_prod:<pw>@mongo:27017/north_prod?replicaSet=rs0&authSource=admin`),
   `north_app_password.txt`, `mongo_root_user.txt`, `mongo_root_password.txt`, `mongo_keyfile` (`openssl rand -base64 756`, chmod 400),
   `owner_token_sha256.txt` (`printf '%s' "<your long enrollment token>" | shasum -a 256 | cut -d' ' -f1`).
3. Build (from `apps/north`): `docker build -f infra/Dockerfile -t north-api:$(git rev-parse --short HEAD) .`
4. Model: install the Ollama Mac app (it uses the Apple GPU), then `ollama pull qwen3:8b` (24 GB RAM) or `qwen3:4b`; record the digest from `ollama list` in `NORTH_OLLAMA_DIGEST`. The API reaches it at `host.docker.internal:11434`.
5. Staging: `NORTH_ENV=test NORTH_PORT=8788 ... docker compose -p north-test up -d`, then `tailscale serve --bg --https=8443 http://127.0.0.1:8788`.
6. Run `npm test`, the evidence checker, then `/devops` records the staging URL with `pk ship`.
7. Production (after the test and security gates pass and you approve):
   `tailscale serve --bg http://127.0.0.1:8787` and `node --experimental-strip-types infra/deploy.ts evidence.json <tag> <previous-tag>`.
8. Rollback drill: deploy a known-bad tag; `deploy.ts` restores the previous tag automatically; confirm `/v1/healthz`.

Vercel alternative: only the static PWA could be hosted there; the API would then need a public authenticated endpoint. Not the default.
