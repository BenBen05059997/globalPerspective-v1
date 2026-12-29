# Daily and weekly briefings

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the daily and weekly briefs page. Timeline: reads the daily and weekly brief views listed in index/briefs.json with actions as fallback. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Public editions support reading and presentation. Keep the weekly signals brief distinct from the retired weekly report.

## Routes
`/briefings` → [BriefingsPage](BriefingsPage.jsx). Check `mode`, `date`, `week` and `deck` there. [LegacyRedirects](../../app/LegacyRedirects.jsx) handles older links.

## Frontend
[Daily](components/ReadMode.jsx) and [weekly](components/WeeklyMode.jsx) own the reading views. [Desktop](components/BriefingMode.jsx) and [phone](components/PhoneBriefingMode.jsx) share [slide builders](lib/briefingSlides.js) and [edition controls](components/EditionsStrip.jsx).

## Backend
[Daily writer](../../../../../backend/distribution/newsPostDevTo/README.md) and [weekly writer](../../../../../backend/distribution/newsWeeklyBrief/README.md) feed the [record builder](../../../../../backend/record/newsStoryRecord/README.md).

## Data
[Daily](../../shared/hooks/useDailyBrief.js) and [weekly](hooks/useWeeklyBrief.js) hooks read [brief views](../../shared/api/briefViews.js) with action fallbacks. A requested date can differ from the edition shown.

## Pipeline
Changing a weekly row to draft alone leaves the public record intact. See [publication controls](../../../../../backend/distribution/README.md#briefs-and-the-record). A later status note takes effect at the next view rebuild.

## Docs
[Briefs in the record](../../../../../project-docs/decisions/0048-briefs-in-the-record.md) and [redirects](../../../../../project-docs/decisions/0028-briefings-merge-real-301s.md).

## How to check it
From the frontend directory run `npx vitest run src/features/briefings` ([tests](__tests__/)).
Include `src/shared/api` and `src/app` for fallback and routing changes. Test missing dates and both decks.
