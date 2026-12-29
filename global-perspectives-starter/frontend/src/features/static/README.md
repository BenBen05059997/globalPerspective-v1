# About, contact and policy pages

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: static pages. Timeline: About uses the daily brief view with action fallbacks to check freshness. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Public information pages. Changes to legal terms, disclosure language or pricing need the operator’s decision.

## Routes
`/about` → [AboutContact](AboutContact.jsx), `/contact` → [Contact](Contact.jsx), `/disclosures` → [Disclosures](Disclosures.jsx), `/privacy` → [PrivacyTerms](PrivacyTerms.jsx), `/whitepaper` → [WhitepaperPage](WhitepaperPage.jsx).

## Frontend
The page components own their copy. [StaticPage](StaticPage.jsx) provides the common shell. The white paper shares [styles](StaticPage.css) and has its own layout.

## Backend
About uses the [daily brief writer](../../../../../backend/distribution/newsPostDevTo/README.md) and the [read API](../../../../../backend/read-api/README.md).

## Data
[useDailyBrief](../../shared/hooks/useDailyBrief.js) reads [brief views](../../shared/api/briefViews.js) and falls back to actions. Only About needs the result.

## Pipeline
[Freshness rules](../../shared/lib/freshness.js) turn the generation time into the paused-analysis note. Avoid promising a fixed publishing cadence.

## Docs
[Operator legal notes](../../../../../internal-docs/LEGAL_NOTES.md) and [separately packaged Markdown white paper](../../../../../docs/WHITEPAPER.md). Both describe older technology choices. Check current providers, hosting, billing and schedules before reusing those claims.

## How to check it
From the frontend directory run `npx vitest run src/features/static` ([tests](__tests__/)).
Include `src/app/__tests__/routes.test.jsx` for route changes.
