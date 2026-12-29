# Forecast track record

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the track record page. Timeline: reads track-record.json for forecasts and the gated corrections feed for changes. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Public accountability for sampled forecasts. Exclude the pilot from headline accuracy. Keep scores locked until the [accuracy rule](lib/accuracyLock.js) permits them.

## Routes
`/track-record` → [TrackRecordPage](TrackRecordPage.jsx). `?q=<qid>` targets a forecast. `/track-record/text` → [TrackRecordText](TrackRecordText.jsx) for print and screen readers.

## Frontend
Both pages use [the same view model](lib/trackRecordView.js) and [question wording](lib/questionLine.js). See [ForecastBoard](components/ForecastBoard.jsx), [DrawRow](components/DrawRow.jsx) and [SettlingLog](components/SettlingLog.jsx).

## Backend
[Resolver](../../../../../backend/predictions/newsPredictionResolver/README.md) handles sampling and verdicts. The [record builder](../../../../../backend/record/newsStoryRecord/README.md) publishes the public view.

## Data
[useTrackRecord](hooks/useTrackRecord.js) reads the record only. [useCorrectionsFeed](hooks/useCorrectionsFeed.js) reads a server-limited ledger. Keep cached notes isolated by user.

## Pipeline
[Browser draw verification](lib/sampleRule.js) mirrors [the shared sampler](../../../../../backend/shared/src/questionPool.js). Keep the [Worker’s public text](../../../../../cloudflare/front-worker/README.md) consistent with both pages.

## Docs
[Forecast design](../../../../../project-docs/architecture/ARCHITECTURE_FORECAST_LOOP.md) and [record view](../../../../../project-docs/decisions/0044-track-record-view.md).

## How to check it
From the frontend directory run `npx vitest run src/features/track-record` ([tests](__tests__/)).
From the root run `node scripts/check-shared-sync.mjs` and `node --test cloudflare/front-worker/production/worker.test.mjs` for parity.
