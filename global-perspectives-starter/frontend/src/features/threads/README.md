# Stories and story detail

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the story page and the stories list. Timeline: reads entries and analysis from the story view, links and forecasts from their own views, and indexes for lists. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Public story timelines. The code calls a story a `thread`. The list covers a rolling archive window, while detail can span the whole recorded story.

## Routes
`/weekly` → [WeeklyPage](WeeklyPage.jsx) for views and filters. `/weekly/thread/:threadId` → [ThreadPage](ThreadPage.jsx) for story mode and the `tab` parameter for Read in full.

## Frontend
[Grouping logic](lib/storyGroups.js) builds the list. [StoryLife](components/StoryLife.jsx) orders steps using the first and newest stamps. See [desktop](components/StoryMode.jsx) and [phone](components/PhoneStoryMode.jsx) for detail.

## Backend
[Pipeline](../../../../../backend/pipeline/README.md) produces analyses and the story web. [Record](../../../../../backend/record/README.md) builds views. The [read API](../../../../../backend/read-api/README.md) supplies action fallbacks.

## Data
[useWeeklyArchive](hooks/useWeeklyArchive.js) reads the list. [useNarrativeThread](hooks/useNarrativeThread.js) and [viewEntries](lib/viewEntries.js) combine recorded and newer entries. Count distinct days with news separately from elapsed time.

## Pipeline
Trace [analysis](hooks/useStoryAnalysis.js), [links](hooks/useStoryLinks.js) and [forecasts](hooks/useThreadForecast.js) independently. Forecasts belong to their original story and use the record only.

## Docs
[Reader terminology](../../../../../project-docs/decisions/0064-reader-promise-story-and-step-today-tab.md), [story names](../../../../../project-docs/decisions/0065-story-name-from-the-weekly-review.md) and [story web](../../../../../project-docs/decisions/0012-story-web-is-news-based.md).

## How to check it
From the frontend directory run `npx vitest run src/features/threads` ([tests](__tests__/)).
Use [fixtures](../../../fixtures/README.md) to check direct story links, missing data and tab navigation.
