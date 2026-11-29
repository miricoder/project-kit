
# NORTH

All examples are synthetic; never commit personal financial or travel data. The implementation contract is spec.md and acceptance.feature; this is the brand and UX reference.
## Brand Identity, UI/UX System, Architecture & Master Specification
**Revision 2.0 · 29 November 2026 · Single-owner application · Implementation handoff**

Status: approved naming direction updated to **NORTH**. This document supersedes prior naming concepts. It is intended as the authoritative handoff for Copilot, Claude Code, or any skill-driven build pipeline. The application is private by default, local-first, and must function on desktop and mobile, online and offline.

---

## 01 / What NORTH means
**NORTH** represents a fixed point of reference.

For this product, it means:
- knowing where you stand now,
- knowing where you are headed,
- and knowing which decision gets you there.

NORTH is a **personal command center** for money, travel, commitments, forecasting and life planning.

### Brand promise
**Know where you’re headed.**

### Brand positioning
NORTH is not a budgeting app and not just a travel planner. It is a private personal operating system that combines:
- financial clarity,
- life planning,
- travel orchestration,
- predictive insight,
- and AI-assisted decision support.

### Core brand attributes
- **Clear** — understandable in 30 seconds.
- **Confident** — calm, decisive, never noisy.
- **Private** — your data remains under your control.
- **Intelligent** — AI assists, but deterministic systems remain authoritative.
- **Directional** — every screen should help the user decide what to do next.

### Brand voice
- concise,
- strategic,
- calm,
- factual,
- never gimmicky,
- never over-enthusiastic.

### Approved taglines
Primary tagline:
- **Know where you’re headed.**

Secondary tagline options:
- Your personal command center.
- Clarity for money, movement and life.
- Direction for every decision.

---

## 02 / Brand identity system

### Logo direction
Logo concept: **North star / directional arrow / triangulated marker**.
The mark should feel like a precise navigation symbol rather than a lifestyle flourish.

Recommended structure:
- primary symbol: stylized north-pointing arrow or star-marker,
- wordmark: NORTH in uppercase,
- optional lockup: **NORTH / Personal Command Center**.

### Logo behavior
- The symbol must work at app icon scale.
- It must also work as a monochrome mark.
- No gradients are required for legibility, though subtle gradients may be used in hero surfaces.

### Color system
#### Core palette
- **North Midnight** — `#0D1420`
- **North Slate** — `#182334`
- **Ice Blue** — `#87D4FF`
- **Signal Cyan** — `#45BFFF`
- **Mist** — `#EAF3FB`
- **White** — `#FFFFFF`

#### Semantic palette
- **Success** — `#27B07D`
- **Warning** — `#E4A93A`
- **Danger** — `#D85C5C`
- **Info** — `#4D8DFF`

#### Neutrals
- `#F7F9FC`
- `#DFE6EE`
- `#A8B4C2`
- `#647388`
- `#2E3A49`

### Usage guidance
- Dark mode is the primary brand expression.
- Light mode is fully supported for work sessions and print-like readability.
- Color should indicate priority and state, not decoration alone.

### Typography
Recommended type stack:
- **Primary UI font:** Inter
- **Secondary / analytical labels:** IBM Plex Mono or JetBrains Mono

Typography behavior:
- strong numeric readability,
- tabular figures enabled for all money/date metrics,
- large metric cards use bold weight and tight leading,
- labels remain sentence case or uppercase micro-labels.

### Iconography
- stroke-first icon system,
- clean, geometric,
- minimal rounded corners,
- recognizable at 16px, 20px and 24px.

Primary icon themes:
- direction,
- finance,
- travel,
- calendar,
- AI insight,
- privacy,
- offline sync.

### Motion
Motion is purposeful and subtle.
Allowed patterns:
- number transitions,
- route progress animations,
- chart reveals,
- save/sync confirmations,
- section transitions.

Avoid:
- decorative loaders,
- dramatic parallax,
- attention-seeking motion unrelated to state changes.

---

## 03 / Product vision
NORTH must answer three questions in under 30 seconds:
1. **Where am I now?**
2. **What happens if I keep this plan?**
3. **What should I change next?**

### Primary domains
Phase 1 focuses on:
- finances,
- travel,
- stay-day / Schengen planning,
- commitments and recurring expenses,
- scenario forecasting.

Phase 2 and beyond may include:
- fitness planning,
- career tracking,
- personal objectives,
- document storage,
- richer AI workflows.

### Target user
Current end user:
- single user only,
- private/personal usage,
- one owner with full delete authority,
- no public sharing required in MVP.

---

## 04 / UX principles
1. **30-second story first** — the first screen must be actionable, not exploratory.
2. **One source of truth** — balances, debts, trip costs and daily spend must reconcile.
3. **Progressive depth** — overview first, detail on demand.
4. **Offline by design** — core planning never depends on internet.
5. **Explainability** — every forecast must be traceable.
6. **Flexible but bounded** — users can add sections and custom modules, but the app remains structured.
7. **Human in control** — AI proposes, user approves.

---

## 05 / Information architecture
NORTH uses **three permanent sections** plus user-created workspaces.

### A. Today
Purpose: 30-second command center.

Must show:
- current checking,
- physical cash,
- current debt,
- net liquidity,
- forecasted new savings or projected loss,
- first month of reserve breach,
- total daily spend now,
- next major travel event,
- Schengen days remaining,
- online/offline/AI state.

### B. Forecast
Purpose: connect money, travel, time and scenarios.

Must show:
- monthly forecast,
- quarterly forecast,
- daily expense in each month and quarter,
- hourly equivalent where useful,
- recurring vs one-time expenses,
- location-based living cost assumptions,
- travel timeline,
- Schengen / non-Schengen calculations,
- scenario comparison.

### C. Workspace
Purpose: flexible planning environment.

Includes:
- expense manager,
- trip builder,
- commitments editor,
- AI recommendations,
- custom modules,
- file imports/exports,
- notes,
- decision logs.

### D. User-created sections
Users may add modular sections such as:
- Fitness,
- Projects,
- Annual goals,
- Decision journal,
- Investment ideas.

These should be data-driven modules, not arbitrary script execution.

---

## 06 / Desktop UI/UX design
### Desktop shell
- left sidebar navigation,
- top context bar,
- main adaptive grid,
- right utility rail optional for AI and details.

### Desktop layout
#### Today
Recommended layout:
- **Hero strip**: financial story in one sentence.
- **Key metrics row**: checking, debt, net liquidity, projected July position.
- **Risk & next move cards**: reserve breach, biggest savings opportunity, next travel action.
- **Charts row**: cash runway and scenario comparison.
- **Timeline row**: next flights, stays, deadlines.

#### Forecast
Recommended layout:
- toggle between month and quarter,
- unified table including:
  - income,
  - recurring expenses,
  - one-time expenses,
  - daily living expense,
  - total cost/day,
  - net savings/loss,
  - ending checking,
  - ending debt,
  - net liquidity.
- side panel for assumptions,
- below-table travel timeline and stay-day impact.

#### Workspace
Recommended layout:
- modular card grid,
- editor panel for selected entity,
- structured forms,
- bulk import area,
- AI assistant panel,
- add-module button.

### Desktop interactions
- command palette,
- global search,
- pinned filters,
- keyboard shortcuts,
- drill-down drawers,
- export actions,
- visible save/sync state.

---

## 07 / Mobile UI/UX design
### Mobile shell
- top summary strip,
- bottom navigation with 3 fixed tabs: Today, Forecast, Workspace,
- floating action button for quick add,
- swipeable cards where appropriate,
- local table scrolling and card transformations for narrow screens.

### Mobile Today
Order of content:
1. status strip: offline/online, pending sync count, AI availability,
2. hero metric card,
3. three mini metrics,
4. risk card,
5. next trip card,
6. reserve and runway chart,
7. quick actions.

### Mobile Forecast
- segmented control for Month / Quarter / Scenario,
- stacked forecast cards,
- expandable rows,
- full-screen chart and calendar overlays,
- clear display of total expense/day,
- travel and Schengen summaries below.

### Mobile Workspace
- module list,
- quick-add actions,
- full-screen editors,
- attachment and import flows,
- AI recommendations as cards.

### Mobile UX rules
- never hide primary totals behind multiple taps,
- minimum 44pt touch targets,
- no dense desktop tables without responsive conversion,
- inputs optimized for numeric editing,
- offline state must be visible,
- all edits saved locally first.

---

## 08 / Core screen inventory
### Mandatory screens
1. Splash / lock screen (optional later)
2. Today dashboard
3. Forecast dashboard
4. Monthly forecast detail
5. Quarterly forecast detail
6. Scenario comparison
7. Travel timeline
8. Schengen calculator
9. Expense manager
10. Recurring commitments manager
11. Income rules manager
12. Trip editor
13. AI insights view
14. Import / export center
15. Data deletion center
16. Settings / model / sync / privacy
17. Custom modules workspace

---

## 09 / Functional requirements
### Financial engine
Must support:
- checking,
- cash,
- debt,
- net liquidity,
- income schedules,
- recurring expenses,
- one-time expenses,
- credit card repayment logic,
- daily and hourly expense calculations,
- reserve targets,
- scenario analysis.

### Travel engine
Must support:
- trips,
- legs,
- accommodations,
- route sequences,
- traveler counts,
- planned vs booked state,
- date-aware cost aggregation.

### Stay-day engine
Must support:
- rolling 90/180-day calculation,
- Schengen vs non-Schengen classification,
- manual travel-date editing,
- future planning simulation,
- warning states and safe-buffer suggestions.

### AI features
AI may assist with:
- transaction categorization,
- forecasting explanations,
- alternative plan generation,
- import summaries,
- travel suggestions,
- cost optimization.

AI must not:
- silently mutate authoritative balances,
- bypass security,
- delete data without explicit confirmation,
- fabricate final compliance status.

---

## 10 / Platform and delivery strategy
### Platforms
- Desktop web/PWA: primary.
- Mobile web/PWA: primary mobile entry.
- iOS native via Expo/React Native: phase 2.
- Desktop native wrapper via Tauri: phase 2.

### Hosting recommendation
Best fit:
- **Private self-hosted web + API + MongoDB + Ollama** behind Tailscale.

Alternative:
- Vercel for web shell and API edge endpoints if self-hosting is not preferred.

Do not use public GitHub Pages for this application.

### Offline behavior
Offline-capable features:
- dashboards,
- forecasts,
- edits,
- local screenshots,
- local export,
- scenario comparisons,
- Schengen calculations.

Online-required features:
- cross-device sync,
- live flight/hotel prices,
- remote AI if local model unavailable,
- backup push/pull,
- package or release checks.

The UI must show clearly when a feature is internet-dependent.

---

## 11 / Technical architecture
### Frontend
- React + TypeScript + Vite.
- Zustand or Redux Toolkit for state orchestration.
- TanStack Query for server sync.
- TanStack Table for advanced financial tables.
- Recharts or Visx for charts.
- Tailwind CSS + tokenized design system.

### Mobile
- Expo + React Native.
- Shared domain logic package.
- Shared validation package.

### Backend
- Fastify + TypeScript.
- Zod schema validation.
- MongoDB official driver.
- Modular services: finance, travel, sync, AI, imports, deletion.

### Data stores
- MongoDB for persistent backend records.
- IndexedDB encrypted cache for web offline state.
- SQLite/SQLCipher for native mobile offline state.

### Sync model
Because device sync is not being relied upon, implement:
- local-first writes,
- change log table/collection,
- conflict strategy,
- last-write metadata plus human review for sensitive conflicts,
- visible sync queue.

---

## 12 / Data ownership, deletion and recovery
### Delete capability
The user must be able to:
- delete selected records,
- wipe the entire NORTH database for the account,
- clear local offline data,
- receive a deletion receipt.

### Backup/export
Support:
- structured encrypted export file,
- screenshot capture to local device,
- re-import structured file,
- optional AI-assisted extraction from uploaded screenshots.

Deletion receipt must clearly state:
- what was deleted now,
- what is scheduled for deletion,
- what may remain in encrypted backups for retention windows.

---

## 13 / Open-source AI strategy
Preferred stack:
- Ollama,
- Qwen 3 4B or 8B as primary,
- optional Llama 3.x adapter.

Requirements:
- provider abstraction,
- configurable local/remote mode,
- token budgets and request limits,
- approval workflows for write-impacting AI actions,
- prompt injection testing.

---

## 14 / DevSecOps and testing
### Pipeline requirement
Every iteration must pass:
- unit tests,
- integration tests,
- visual regression checks,
- security tests,
- prompt injection tests,
- scenario accuracy tests,
- offline-sync tests,
- deletion verification.

### Mandatory security areas
- OWASP web and API issues,
- authN/authZ,
- injection,
- data exposure,
- prompt injection,
- unsafe tool invocation,
- dependency vulnerabilities,
- secrets detection,
- mobile security,
- supply-chain validation.

### Release gates
Deployment blocked if:
- critical or high security findings remain,
- forecast engine golden tests fail,
- Schengen engine golden tests fail,
- data deletion verification fails,
- sync integrity fails,
- AI safety regression tests fail.

---

## 15 / Suggested repository placement
Inside the target repository, recommended application folder structure:

```text
apps/north/
  docs/
    NORTH_Master_Spec.md
    NORTH_Visual_Spec.html
    BUILD_INSTRUCTIONS.md
  apps/
    web/
    mobile/
    api/
  packages/
    ui/
    domain/
    data/
    ai/
    config/
  tests/
    e2e/
    security/
    ai-evals/
```

---

## 16 / Design decision summary
### Chosen brand
- **Application name:** NORTH
- **Positioning:** Personal command center
- **Primary tagline:** Know where you’re headed.

### Recommended design direction
Use a **hybrid design system**:
- visual identity and shell from the NORTH command-center aesthetic,
- clarity of a premium overview dashboard,
- analytical density available in forecast mode,
- timeline integrated into planning.

### Primary UI concept
- dark primary theme,
- high-clarity metrics,
- strong navigation,
- modular workspaces,
- responsive transformation for mobile.

---

## 17 / Build instruction preface for the next LLM
When implementing NORTH:
- treat this document as authoritative,
- inspect the repository for existing project-kit conventions,
- reuse existing skills and pipelines,
- do not publish personal data,
- do not hardcode secrets,
- do not weaken security gates,
- produce ADRs before changing architecture.
