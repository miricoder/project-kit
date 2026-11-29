# ADR-0009: WebCrypto AES-GCM with PBKDF2 for the web store

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
spec.md §06 requires per-record AES-GCM and a reviewed KDF with no plaintext key in localStorage.

## Decision
PBKDF2-HMAC-SHA256, 600,000 iterations, 16-byte random salt, non-extractable AES-256-GCM key held in memory; 96-bit random nonce per record; record id + schemaVersion as additional data.

## Rejected alternatives
Argon2id via WASM — rejected for v1: needs `wasm-unsafe-eval` in CSP and a third-party binary. Unencrypted IndexedDB — rejected by spec.

## Consequences
Revisit Argon2id if a CSP-compatible audited build exists.
