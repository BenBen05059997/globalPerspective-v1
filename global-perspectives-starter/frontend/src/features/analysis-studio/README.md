# Existing analysis shares

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: shared-run pages of the retired Studio. Timeline: reads existing shares through newsSharedAnalysis. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Studio creation is retired. Preserve old links and the owner’s ability to delete a share.

## Routes
`/analyze/s/:id` → [SharedAnalysisPage](SharedAnalysisPage.jsx). The old `/analyze` route is handled by [LegacyRedirects](../../app/LegacyRedirects.jsx).

## Frontend
[SharedAnalysisView](components/SharedAnalysisView.jsx) renders the stored run. [AnalysisVisuals](components/AnalysisVisuals.jsx) and [webCitations](lib/webCitations.js) handle structured content and citations.

## Backend
[newsSharedAnalysis](../../../../../backend/read-api/newsSharedAnalysis/README.md) serves shares. [newsAnalyze](../../../../../backend/membership-studio/newsAnalyze/README.md) contains parked credits code. The [deployment inventory](../../../../../scripts/functions.json) blocks deployment.

## Data
[shareApi](lib/shareApi.js) checks configuration, reads the saved snapshot and authenticates deletion. Keep source text frozen.

## Pipeline
The [analysis libraries](lib/) still support the [offline evaluation harness](../../../../../quality/analysis/README.md) and share validation. Keep mirrored code and the [golden fixture](__tests__/fixtures/contextGolden.json) in sync.

## Docs
[Studio retirement](../../../../../project-docs/decisions/0033-lens-studio-retired.md) and [credit restrictions](../../../../../project-docs/decisions/0002-analysis-credits-parked.md).

## How to check it
From the frontend directory run `npx vitest run src/features/analysis-studio` ([tests](__tests__/)).
From the repository root run `node scripts/check-shared-sync.mjs`.
