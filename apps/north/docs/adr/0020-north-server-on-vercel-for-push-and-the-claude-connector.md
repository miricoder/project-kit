# ADR-0020: NORTH's server on Vercel for push notifications and the Claude connector

- Status: accepted
- Date: 2026-12-11
- Slice: 33

## Context
The owner wants alerts from NORTH itself before each deadline and window close, with NORTH closed,
and to plan windows with Claude on the phone without copy and paste. iPhone only wakes a closed
Home Screen web app through Web Push, which needs a server to send at the right time. Claude reaches
outside data through a remote MCP connector it signs in to. The owner chose Upstash (free Redis and
QStash, created inside Vercel), and handles no secrets in chat.

## Decision
1. **One Vercel function** (`api/north.js`, plain ES modules, Node's crypto and fetch only) behind
   rewrites for `/n/*`, `/mcp`, `/oauth/*` and `/.well-known/*`. The static PWA is unchanged.
2. **Keys are made on the owner's device**: a P-256 VAPID pair and a 100-bit NORTH key, pasted by
   the owner into Vercel environment variables. The NORTH key signs the app in to `/n/*` and is the
   connector's sign-in password; the VAPID private key is never stored by the app.
3. **Push**: the phone sends its next 30 days of reminders (titles and motivation; goal costs and
   places stripped). The server keeps exactly one QStash delivery per reminder within six days
   (the free plan's 7-day delay limit), cancels moved ones, and re-reconciles every 6 hours on a
   QStash schedule. Deliveries are verified by QStash's signature; payloads are encrypted per RFC 8291
   and signed per RFC 8292; subscriptions are limited to known push services; gone ones are removed.
   While server push is on, NORTH stops its own open-app notifications so nothing shows twice.
4. **Claude**: the app uploads a plan snapshot (routine, windows ±14 days, scores, open and stuck
   plans; never finances). The connector speaks MCP over Streamable HTTP with JSON responses and
   OAuth 2.1 (metadata, dynamic registration limited to Claude's redirect hosts, PKCE S256,
   rotating refresh tokens, sign-in lockout). Tools read the snapshot and **propose**; proposals
   wait in Plan → Windows until the owner approves, reusing ADR-0019's `parsePlan` / `applyPlan`.
5. The **NORTH Time Coach** skill lives in `skills/north-time-coach/SKILL.md` and is zipped into the
   build as `north-time-coach.zip`; the connector also serves the same rules as `get_coaching_guide`.

## Consequences
- Plan data and reminder titles are stored in the owner's Upstash Redis (encrypted at rest by
  Upstash), outside the on-device vault. Finances never leave the device.
- Free tiers: QStash 1,000 messages a day (a busy day is ~30); Redis 256 MB.
- Without the Upstash variables or keys the server answers 503 and the app shows which step is missing;
  everything else in NORTH works as before.
