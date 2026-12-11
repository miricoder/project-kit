# ADR-0003: React + Vite PWA for web, Expo for native

Status: accepted (pre-judge)
Date: 2026-11-29

## Context
PANKRA uses Expo for both web and iOS. NORTH spec mandates React + Vite PWA for desktop/mobile web and Expo for native in phase 4.

## Decision
`apps/web` Vite + React + TypeScript + service worker; `apps/mobile` Expo later. Shared logic lives in `packages/domain`, `contracts`, `storage`; UI components are not shared across DOM and native.

## Rejected alternatives
Expo web — rejected: weaker PWA/offline control and IndexedDB encryption path. Next.js — rejected: SSR not needed, larger attack surface.

## Consequences
Two UI shells to maintain; mitigated by keeping all logic in shared packages.
