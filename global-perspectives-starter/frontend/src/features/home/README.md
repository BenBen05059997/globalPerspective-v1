# Today

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the today page (/today). Timeline: reads index/today.json first and uses actions for missing or stale data. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Public edition grouped by story. Keep the distinction between a story and a step, including when a topic has no story identifier.

## Routes
`/today` → [Home](Home.jsx). The [map](../map/README.md) owns `/`.

## Frontend
[Home](Home.jsx) groups cards and connects [story labels](../../shared/ui/StoryCard.jsx), [the archive rail](components/TodayArchiveSidebar.jsx) and [stored results](components/AiResultCard.jsx). See [lead selection](lib/composeTopicsLede.js) for ordering.

## Backend
[Ingest and the news agent](../../../../../backend/pipeline/README.md) publish topics and notes. [newsStoryRecord](../../../../../backend/record/newsStoryRecord/README.md) builds the Today view.

## Data
[useGeminiTopics](../../shared/data/useGeminiTopics.js) loads the edition. [useTodayArchive](hooks/useTodayArchive.js) loads earlier entries. Use the card’s own sources for its reports.

## Pipeline
[contentService](../../shared/data/contentService.js) uses [Today mappings](../../shared/api/todayView.js) before requesting actions. Opening a note reads stored output. Check [noForecast](lib/noForecast.js) before treating a missing forecast as a failure.

## Docs
[Reader promise](../../../../../project-docs/decisions/0064-reader-promise-story-and-step-today-tab.md) and [Today view](../../../../../project-docs/decisions/0051-entries-inbox-and-today-view.md).

## How to check it
From the frontend directory run `npx vitest run src/features/home` ([tests](__tests__/)).
For lead selection also run `node quality/briefing/verify_lede.mjs` from the repository root.
