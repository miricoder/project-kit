# NORTH — end-to-end technical design

Status: current as of build 459b830 (11 Dec 2026, slices 1–34). This is the one place that shows how
every part of NORTH talks to every other part. Details live in `spec.md` and the ADRs linked here;
where `spec.md` §05 describes the private Docker + Tailscale server, that path is **optional and not
set up** — the live system is the Vercel one below.

> Every process end to end, with status and setup, is in [design/README.md](design/README.md) (interactive version: [design/explorer.html](design/explorer.html)).

## 1. The system at a glance

```mermaid
flowchart LR
  subgraph Devices["Your devices (each one is a full NORTH)"]
    P["iPhone · NORTH Home Screen app<br/>React PWA + service worker"]
    L["Laptop · NORTH in the browser<br/>same app"]
    VP[("Encrypted vault<br/>IndexedDB · AES-GCM<br/>key from your passphrase")]
    VL[("Encrypted vault<br/>on the laptop")]
    P --- VP
    L --- VL
  end

  subgraph Vercel["Vercel · project north · north-blush.vercel.app"]
    S["Static app<br/>apps/web/dist"]
    F["One function: api/north.mjs → apps/north/api/_lib/core.js<br/>/n/* app routes · /mcp · /oauth/* · /.well-known/*"]
  end

  subgraph Upstash["Upstash (free, created inside Vercel)"]
    R[("Redis<br/>sync copy (ciphertext) · plan snapshot<br/>reminders · push devices · proposals · sign-in tokens")]
    Q["QStash<br/>delivers each reminder at its time<br/>+ a 6-hourly check"]
  end

  APNS["Apple / browser push service"]
  C["Claude (app or claude.ai)<br/>NORTH connector + Time Coach skill"]

  P -- "loads app" --> S
  L -- "loads app" --> S
  P -- "NORTH key (Bearer)" --> F
  L -- "NORTH key (Bearer)" --> F
  F <--> R
  F -- "schedule / cancel" --> Q
  Q -- "signed delivery at the time" --> F
  F -- "encrypted Web Push (VAPID)" --> APNS
  APNS -- "notification, even with NORTH closed" --> P
  C -- "OAuth token · MCP tools" --> F
```

| Part | Where it runs | Code | Holds |
|---|---|---|---|
| NORTH app | every device (PWA) | `apps/web` | the UI; works fully offline |
| Domain engine | inside the app | `packages/domain` | money, forecast, plans, goals, alerts, windows, cloud payloads — pure functions |
| Vault | inside the app | `packages/storage` (vault, crypto, devicesync) | all your data, encrypted with your passphrase (ADR-0009) |
| Service worker | the device | `apps/web/public/sw.js` | cached app shell; shows pushed notifications; never caches data or `/n/*` |
| NORTH server | Vercel function | `api/north.mjs` → `apps/north/api/_lib/*` | stateless; uses Redis and QStash (ADR-0020) |
| Redis | Upstash | — | see §6 |
| QStash | Upstash | — | timed deliveries of reminders |
| Claude connector | the NORTH server at `/mcp` | `api/_lib/core.js` (MCP + OAuth) | nothing of its own; reads Redis |
| Time Coach skill | Claude | `skills/north-time-coach/SKILL.md` → `north-time-coach.zip` | planning rules |
| Private server (optional) | your own computer via Tailscale | `apps/api` (Fastify + MongoDB) | not set up; ADR-0011 |

## 2. Keys and trust

```mermaid
flowchart TB
  PP["Your passphrase<br/>(per device, never leaves it)"] --> VK["Vault key (PBKDF2)"] --> V[("Vault on that device")]
  NK["NORTH key = NORTH_CONNECTOR_PASSWORD<br/>made on your phone"] --> A1["Signs devices in to /n/*"]
  NK --> A2["Your password on the Claude sign-in page"]
  NK --> SK["Sync key (PBKDF2, 210k rounds)"] --> SC[("Sync copy in Redis<br/>AES-256-GCM ciphertext")]
  VAPID["VAPID key pair<br/>made on your phone"] --> PUSH["Signs every push (RFC 8292)"]
  ENV["Vercel environment variables:<br/>NORTH_CONNECTOR_PASSWORD · VAPID_PUBLIC_KEY · VAPID_PRIVATE_KEY<br/>KV_REST_API_* · QSTASH_* (added by the integration)"]
```

- Keys are generated on the device (WebCrypto) and pasted by you into Vercel; they never pass through chat or the repo.
- Upstash sees only ciphertext for the sync copy. It does see the **plan snapshot** and **reminder titles** in plain text (that is what Claude and the push sender need) — never amounts, accounts, transactions or trips.
- Whoever controls your Vercel account could read the NORTH key, and so the sync copy. Protect it with two-factor sign-in.

## 3. Flow: the same data on phone and laptop (slice 34, ADR-0021)

```mermaid
sequenceDiagram
  participant Ph as Phone
  participant S as NORTH server
  participant R as Redis
  participant La as Laptop
  Ph->>Ph: you change a plan → saved in the vault
  Ph->>S: GET /n/sync/pull?rev=4
  S->>R: GET north:sync:rev
  S-->>Ph: rev 4, unchanged
  Ph->>Ph: gzip + encrypt workspace
  Ph->>S: POST /n/sync/push {ifRev: 4, blob}
  S->>R: EVAL compare-and-set (rev 4 → 5)
  S-->>Ph: ok, rev 5
  Note over La: laptop opens / comes back to the screen / every 30 s
  La->>S: GET /n/sync/pull?rev=4
  S-->>La: rev 5 + ciphertext
  La->>La: decrypt → three-way merge with its own changes
  alt the laptop also changed something
    La->>S: POST /n/sync/push {ifRev: 5, merged blob}
    S-->>La: ok, rev 6 (or 409 → pull and merge again)
  end
```

Merge rule per record (plans, windows, goals, transactions…): changed on one side → that side;
changed on both → the device doing the merge; deleted on one side and untouched on the other →
deleted; deleted on one side but edited on the other → the edit is kept. `cloud` settings and
`updatedAt` stay per device. A device with no records cannot delete everything elsewhere.

### Adding a device (slice 35)

On the phone, **Add a device** makes a one-time code and link. The NORTH key is encrypted with the code on the phone; the server keeps only that ciphertext for 10 minutes (`north:pair:*`). Opening the link on the laptop asks for the laptop's passphrase, fetches the ciphertext once (`POST /n/pair/claim`), decrypts it, signs in and takes the synced copy.

## 4. Flow: an alert before a window closes, with NORTH closed (slice 33)

```mermaid
sequenceDiagram
  participant Ph as Phone (NORTH)
  participant S as NORTH server
  participant R as Redis
  participant Q as QStash
  participant A as Apple push
  Ph->>S: POST /n/push/subscribe (once: this device's push address)
  Ph->>S: POST /n/push/nudges — next 30 days of reminders (titles, times; no costs)
  S->>R: save list
  S->>Q: publish one delivery per reminder within 6 days (cancel moved ones)
  Note over Q: free plan delays up to 7 days; a 6-hourly check schedules the rest
  Q->>S: POST /n/push/fire {id} (signed) at 16:45
  S->>S: verify QStash signature · reminder still current?
  S->>A: encrypted payload (RFC 8291) + VAPID signature
  A->>Ph: "⏱ Work 9–5 · closes in 15 min"
  Ph->>Ph: tap → opens Plan
```

While server notifications are on, NORTH does not also notify from the open app, so nothing shows twice.

## 5. Flow: planning windows with Claude (slices 32–33)

```mermaid
sequenceDiagram
  participant You
  participant Ph as NORTH (phone)
  participant S as NORTH server
  participant R as Redis
  participant C as Claude
  Ph->>S: POST /n/plan/sync — snapshot: routine, windows ±14 days, scores, open & stuck plans
  S->>R: north:plan
  You->>C: "Using NORTH, plan my windows for tomorrow"
  C->>S: OAuth sign-in once (your NORTH password, PKCE) → token
  C->>S: MCP tools/call get_overview, get_coaching_guide
  S->>R: read north:plan
  S-->>C: your week (no finances)
  C->>S: tools/call propose_windows {note, windows, plans}
  S->>R: north:proposals
  C-->>You: "Sent. Open NORTH → Plan → Windows and tap Approve."
  You->>Ph: Plan → Windows
  Ph->>S: GET /n/plan/proposals
  Ph-->>You: "Claude suggests …" preview
  You->>Ph: Approve → windows replace that day's open windows, plans added
  Ph->>S: POST /n/plan/dismiss
  Note over Ph,S: the change is saved, synced to your laptop (§3) and its alerts scheduled (§4)
```

Connector tools: `get_overview`, `get_windows`, `get_open_plans`, `get_coaching_guide`,
`propose_windows`, `list_proposals`. Claude can only **propose**; you approve in NORTH.
Without the connector, Plan with Claude still works by copy and paste (`briefFor` / `parsePlan`).

## 6. What is stored where

| Store | Key / place | Contents | Readable by |
|---|---|---|---|
| Device vault | IndexedDB `north` | everything: finances, trips, goals, plans, windows, routine, NORTH key | you, after unlocking |
| Device localStorage | `north.sync.<id>.rev/base`, `north.plan.mode` | last synced revision, per-record hashes, UI choices | that device |
| Redis | `north:sync:blob`, `north:sync:rev` | the encrypted workspace copy + revision | nobody without the NORTH key |
| Redis | `north:plan` | plan snapshot for Claude | the server, Claude (signed in) |
| Redis | `north:nudges`, `north:sched`, `north:tick` | reminder titles/times, QStash message ids | the server |
| Redis | `north:subs` | push addresses of your devices | the server |
| Redis | `north:proposals` | Claude's proposals awaiting you | the server, your devices |
| Redis | `north:oauth:*` | registered Claude client, one-time codes (5 min), hashed tokens (30 days / 1 year), failed-sign-in counter | the server |

## 7. Server routes

| Route | Who calls it | Auth | Purpose |
|---|---|---|---|
| `GET /n/status` | the app | none | which setup steps are done (booleans + public VAPID key) |
| `POST /n/check` | the app | NORTH key | is this device's key right |
| `POST /n/push/subscribe` · `unsubscribe` | the app | NORTH key | register / forget this device for push |
| `POST /n/push/nudges` | the app | NORTH key | replace the reminder list, reschedule on QStash |
| `POST /n/push/test` | the app | NORTH key | send a test now |
| `POST /n/push/fire` | QStash | QStash signature | send one reminder / 6-hourly reschedule |
| `POST /n/plan/sync` | the app | NORTH key | store the plan snapshot |
| `GET /n/plan/proposals` · `POST /n/plan/dismiss` | the app | NORTH key | Claude's proposals |
| `GET /n/sync/pull` · `POST /n/sync/push` | the app | NORTH key | device sync (ciphertext, compare-and-set) |
| `POST /n/pair/start` · `POST /n/pair/claim` | set-up device · new device | NORTH key · none (one-time code) | add a device without copying keys |
| `/.well-known/oauth-*` · `/oauth/register` · `/oauth/authorize` · `/oauth/token` | Claude | — / password / PKCE | connector sign-in |
| `POST /mcp` | Claude | OAuth token | MCP tools |

## 8. Build, test and release

```mermaid
flowchart LR
  Code["Change on branch claude/…"] --> Gate["pk slice done N<br/>typecheck · build · unit · server · e2e (phone sizes) · npm audit 0 high/critical"]
  Gate -->|passes| Push["push to branch north"]
  Push --> V["Vercel builds from the repo root<br/>vercel.json: install, build:web, rewrites, headers"]
  V --> Live["north-blush.vercel.app<br/>version.json shows the commit"]
  Live --> Phone["Phone: reopen NORTH → new service worker → new version"]
```

Tests that pin the flows above: `tests/server/server.test.ts` (push encryption checked against an
independent implementation, QStash signatures, OAuth + MCP, sync compare-and-set),
`tests/storage/devicesync.test.ts` (merge, encryption), `tests/domain/cloud.test.ts` (no costs or
finances leave), `tests/e2e/cloud.e2e.test.ts` and `tests/e2e/devicesync.e2e.test.ts` (phone and
laptop in a real browser).

## 9. When something fails

| Failure | What you see | What happens |
|---|---|---|
| Offline | everything works; card says offline | sync, push list and snapshot resume when online |
| Upstash or keys missing | the card's checklist shows ○ on that step | server answers 503; nothing else is affected |
| Two devices edit the same record | the merging device's version is kept | other records from both sides are kept |
| A device's key is wrong | "does not match Vercel" | re-enter the key on that device |
| Push address expires | no alerts on that device | server drops it on the first bounce; turn notifications on again |
| QStash late or down | alert arrives late or not at all | the 6-hourly check reschedules; Calendar export remains a fallback |
| Claude sends a bad plan | "Nothing was sent" / skipped windows | invalid windows are rejected before they reach you |

## 10. Decisions

ADR-0009 vault encryption · ADR-0014 plan notebook · ADR-0018 reminders · ADR-0019 Windows mode ·
ADR-0020 NORTH server, push and connector · ADR-0021 device sync. Older hosting decisions
(ADR-0011 private server, ADR-0007 outbox sync) remain valid for the optional private server.
