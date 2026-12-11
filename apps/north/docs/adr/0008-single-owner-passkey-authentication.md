# ADR-0008: Single-owner passkey authentication

Status: accepted (pre-judge) — owner confirmation pending
Date: 2026-11-29

## Context
No public signup; phishing-resistant auth wanted; owner decision on auth method is still open (spec §11).

## Decision
Default: one enrolled WebAuthn passkey + printed one-time recovery codes; web uses HttpOnly Secure SameSite=Strict cookie + CSRF token; native uses short-lived access + rotated refresh token in Keychain. Offline unlock uses the local passphrase only.

## Rejected alternatives
Password — rejected: phishing and reuse risk. Hosted OIDC — rejected as default (third-party dependency) but kept as fallback.

## Consequences
OWNER TO CONFIRM before slice 'private sync' starts.
