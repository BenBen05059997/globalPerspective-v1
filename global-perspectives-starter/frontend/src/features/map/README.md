# Situation map

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the home map (/). Timeline: reads world/latest.json for the map and index/today.json for the story list. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
The public landing page combines tracked situations with the latest story edition. Keep map freshness separate from the edition date.

## Routes
`/` → [SituationHome](SituationHome.jsx). [MapRedirect](../../app/MapRedirect.jsx) handles `/map` and `/breaking`. See [deep links](lib/deepLinks.js) for focus, story and country selection. See [layer mode](lib/layerMode.js) for the layer switch.

## Frontend
[StoryList](components/StoryList.jsx) and [LeadCard](components/LeadCard.jsx) share the console with [other alerts](components/OtherAlerts.jsx). For globe, radar and label placement see [shared map code](../../shared/map/).

## Backend
[Situation tracker](../../../../../backend/situations/newsSituationTracker/README.md) combines news and GDACS alerts. The [front Worker](../../../../../cloudflare/front-worker/README.md) serves the bundle and situation details.

## Data
[useWorld](hooks/useWorld.js) reads [world data](api/worldData.js). [useCountryRiskLayer](hooks/useCountryRiskLayer.js) loads country risk. Treat a failed request differently from a missing selection.

## Pipeline
[First screen](lib/firstScreen.js) uses edition order and lead stamps. [Thread keys](lib/threadKeys.js) resolve grouped pins. [Lead lighting](lib/leadLighting.js) yields to the current selection.

## Docs
[First-screen design](../../../../../project-docs/decisions/0058-one-story-description-regions-themes.md) and [radar behavior](../../../../../project-docs/decisions/0023-radar-one-sweep-12h-window.md).

## How to check it
From the frontend directory run `npx vitest run src/features/map` ([tests](__tests__/)).
Include `src/shared/map` for map changes. Use [local fixtures](../../../fixtures/README.md) to check keyboard focus, phone sheets and deep links.
