# Countries

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the country pages. Timeline: uses country views and the country index alongside history and facts actions. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Public pages show risk, changes and coverage. The server controls how much drift history each reader receives.

## Routes
`/weekly/countries` → [CountryListPage](CountryListPage.jsx). `/weekly/country/:countryName` → [CountryPage](CountryPage.jsx). The router decodes names once. Use [canonical links](../../shared/lib/links.js) for aliases.

## Frontend
[CountryCardV2](components/CountryCardV2.jsx) is also used by the map. [CountrySheet](components/CountrySheet.jsx) owns connections, unknowns, private notes and export. See [plain-text citations](lib/countryText.js).

## Backend
[Country intelligence](../../../../../backend/pipeline/newsCountryIntelligence/README.md), [facts](../../../../../backend/pipeline/newsCountryFactsUpdater/README.md) and [drift](../../../../../backend/pipeline/newsDriftCorrector/README.md) have separate writers.

## Data
[Intelligence](hooks/useCountryIntelligence.js) reads the list index or country view. [History](hooks/useCountryHistory.js) keeps server gating. [Facts](hooks/useCountryFacts.js) and [stories](hooks/useCountryStories.js) supply the card.

## Pipeline
Follow [view mapping](lib/viewIntelligence.js) through [direction](lib/countryDirection.js) and [drift rules](lib/countryDrift.js). [Your view](lib/countryYourView.js) stays on the reader’s device.

## Docs
[Country page design](../../../../../project-docs/decisions/0010-country-view-split.md) and [severity codebook](../../../../../quality/SEVERITY_CODEBOOK.md).

## How to check it
From the frontend directory run `npx vitest run src/features/countries` ([tests](__tests__/)).
Check aliases, unknown names, missing coverage and the shared card on the map.
