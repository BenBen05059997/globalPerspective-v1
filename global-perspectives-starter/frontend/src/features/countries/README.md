# countries

Country views. The URLs sit under `/weekly/...` for historical reasons (the Stories page is `/weekly`). This folder holds the country list with an overview map (`/weekly/countries`), the per-country page (`/weekly/country/:countryName`: Situation, Story Arcs and Coverage tabs) and `CountryCardV2`, the one-screen country card the map console also mounts. Readers use them to see a country's risk, what changed, and which stories touch it. Nothing is generated on view; every page reads stored data. The country page doubles as the country "sheet": each section carries its `ClaimTag` mark, plus a computed "What we don't know", Copy as text, Print and a private "Your view".

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the country pages. Timeline: reads the country views (briefing, what changed) and the country index; member drift depth, facts and the cross-country ledger stay on the actions. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
- Live, public (signed-out reads work).
- No economy blocks: the disruption sort and rail, the macro baseline, the FX box and the card's macro and FX facts are gone (decision 0049).

## Routes
- `/weekly/countries` -> `CountryListPage` (`/weekly?section=countries` redirects here, `app/LegacyRedirects.jsx`)
- `/weekly/country/:countryName` -> `CountryPage`. `useParams()` already decodes the name; decoding again throws on `%`.
  Aliases and ISO3 codes (`USA`, `ARE`, `West Bank`) redirect to the canonical name (`countryHref`) and data is read under it only;
  a non-country gets a neutral title, no map, picker, follow, save or share, and says there is no recent coverage under that name (record days carry only countries).
- Links come from `@/shared/lib/links.js` (Show on map `mapHref`, `storyHref`; card forecasts -> `?q=<qid>`).

## Frontend
- `CountryListPage.jsx` - list with search, region filter and sort (risk, coverage, A-Z) over both blocks (inline above the map on a phone); asks the index for every country in the news, a briefing over 30 days old (`lib/briefingAge.js`, the card's and map's rule) goes under "Other countries", 14-30 days is labelled; a story arc = 2+ entries (`lib/countryArcs.js`, list and page); its coverage counts read `useWeeklyArchive()`, the record's weekly index (decision 0046; adopted 2026-11-03)
- `CountryPage.jsx` - hero, map band, `CountryCardV2`, the three tabs, rails; phone gets Read / Map tabs
- `components/CountryCardV2.jsx` - facts, summary, risk, change, stories, triggers; the name links out
- `components/CountrySheet.jsx` (+css, print) - How it connects (each row "A feeds into B"; a medium or strong row carries the shared `LinkSign`, its places from the links views of the rows' `from` stories, `useLinksViews`; a weak row has words only), What we don't know, Your view (localStorage only), Copy as text, Print
- `components/CountryWhatChanged.jsx`, `BackgroundTimeline.jsx`, `CountryOverviewMap.jsx` (Google Maps; "Map unavailable" without `window.GOOGLE_MAPS_API_KEY`)
- `hooks/` - `useCountryIntelligence`, `useCountryHistory`, `useCountryFacts`, `useCountryStories` (uses `useArchiveDayMap`, not `useWeeklyArchive`, because `/` tests render outside `AuthProvider`)
- `lib/` - pure helpers: `countryDirection`, `countryDrift`, `viewDrift` (country view -> drift notes), `viewIntelligence` (country view -> briefing), `countryFacts`, `countryMatch`, `countryTier`, `countryTriggers`, `countryWatch`; sheet: `countryUnknowns`, `countryConnections` (story-web links, "judged to feed into", negative lag = "order unclear"), `countryChange`, `countryText` (plain-text sheet, numbered absolute footnotes), `countryYourView`
- Thresholds & caps: `countryFacts.js` hides Wikidata facts if `checkedAt > 10d` (`FACTS_MAX_AGE_DAYS`) and population if year > 8y (`POP_MAX_AGE_YEARS`), omitting capital for multi-capital countries. `countryDirection.js` compares median within 3d ("Now") vs nearest 4–10d earlier ("Before"), requiring `|Δ| >= 15` (and named axis `>= 15`; both `>= 95` shows `"at top of scale"`). `countryDrift.js` uses `|Δscore| >= 8`, trajectory Jaccard `< 0.6`, headline `< 0.4` (null axis != 0); `countryForecast.js` checks up to 20 newest topics and returns `null` if any story view fails. `countryYourView.js` caps localStorage at `280` chars & `3` rows (`200/120/10/8`); `countryWatch.js` flags `iso3_affected[0]`, `escalating` & `<24h` (GDACS `elevated`/`high`).
- Public API (`index.js`): `CountryCardV2` (used by `map`). Imports from other features: `@/features/threads` -> `useWeeklyArchive`, `useThreadAnalyses`, `useWebIndex`, `deriveFromIndex`, plus lazy `import()` of `threads/components/WeeklyMap` (a static import pulled it into the main chunk).
- Shared: `@/shared/lib/deadlines.js` (`buildDeadlines`), `useArchiveDayMap`, `@/shared/map/countryRiskLayer.js`, `countryCoordinates.js`, `@/shared/ui/risk/*`

## Backend
- Group guides: [pipeline](../../../../../backend/pipeline/README.md). `newsCountryIntelligence` (Scheduler `countryIntelliegence`, 05:15 UTC daily) writes `COUNTRY#<name>` / `COUNTRY_INTELLIGENCE` and `HISTORY#<date>`; `newsCountryFactsUpdater` (Scheduler `Fact`, Mondays 05:00 Asia/Tokyo) writes `FACTS#<name>`; `newsDriftCorrector` (rule `TriggerDriftCorrector`, 05:30 UTC) writes `DRIFT#` notes; `newsSystemsAnalysis` (05:00 UTC) the story web; `newsReadApi` (repo dir `backend/read-api/newsSensitiveData`) serves all.

## Data
- `useCountryIntelligence` (list page) -> `/data/record/views/index/countries.json` (`@/shared/api/countryBriefingsIndex.js`, memoised 30 min; first risk signal only, no drift), falling back when missing/unreadable (reported once) to `country_intelligence` (15-name cap, `@/shared/map/countryRiskLayer.js`). One country (`CountryPage`, `CountryCardV2`): reads the country view's `intelligence` first (0042 step 4, `lib/viewIntelligence.js`; matches action across 48 views), else action (reported); cached in localStorage `gp_country_intel_v2` (30 min) so thin list items never reach the page. Record files fetched once per load (`lib/countryViews.js`); auth header sent when signed in, not tier-gated.
- `useCountryHistory` -> `country_history` (localStorage `gp_country_history_<name>`, 1 h; auth header sent when signed in so members get full depth, anon gets latest + count). Drift notes read from `/data/record/views/countries/<ISO3>.json` (0042 step 4, `lib/viewDrift.js`) when at least as many and as new as the action's; 404, failure, shorter or older view keeps the action's notes. Snapshots, total and gate always come from `country_history`. Desk (`account` `useDeskChanges`) and corrections ledger (`track-record` `corrections_feed`) stay on actions.
- `useCountryFacts` -> `country_facts` (memory, 30 min); `useCountryStories` -> `useArchiveDayMap` (weekly index + `archive_range` for newest days, 0046) + newest forecast from `forecasts/<threadId>.json` (`lib/countryForecast.js`, `shared/api/forecastViews.js`, 0052; failed view yields no deadlines, reported; no `prediction_snapshot` fallback).
- `useWebIndex` -> `index/web.json`, `web_index` fallback (memory, 30 min): How it connects and story-web coverage line.
- `useWeeklyArchive` -> weekly index + `archive_range` (0046); `useThreadAnalyses` (`light`) -> analyses index, `thread_analysis` fallback.

## Pipeline
1. `newsIngest` / `newsAgent` (3x a day) write topics with `regions` into NewsCache `archive#<date>`.
2. `newsThreadAnalysis` (04:40 UTC) writes `THREAD_ANALYSIS`; `newsCountryFactsUpdater` (weekly) pulls Wikidata into `FACTS#`.
3. `newsCountryIntelligence` (05:15 UTC) reads the archives, thread analyses and facts -> `COUNTRY#<name>` briefing and risk read.
4. `newsDriftCorrector` (05:30 UTC) compares days -> `DRIFT#<date>` notes.
5. `newsReadApi` actions `country_intelligence`, `country_facts`, `country_history`, `archive_range`.
6. Hooks above -> `CountryCardV2`, `CountryPage` (`/weekly/country/:countryName`) and `CountryListPage` (`/weekly/countries`).
7. In the browser, no model: `CountryPage` builds the sheet blocks and the copied text from what it read; "built only from our archive"
   is said only when the analysis has no `groundingSources`.

## Docs
- Decisions: [0010](../../../../../project-docs/decisions/0010-country-view-split.md) (country view split by job),
  [0005](../../../../../project-docs/decisions/0005-one-importance-scale.md), [0049](../../../../../project-docs/decisions/0049-retire-economy.md)
- Rules: [SEVERITY_CODEBOOK.md](../../../../../quality/SEVERITY_CODEBOOK.md)

## How to check it
- Tests: `cd global-perspectives-starter/frontend && npx vitest run src/features/countries`
- One country served (from the repo root):
  `P=$(sed -n "s/^window.SENSITIVE_PROXY_ENDPOINT = '\(.*\)';/\1/p" docs/config.js); curl -s -X POST "$P" -H 'Content-Type: application/json' -d '{"action":"country_intelligence","payload":{"countryNames":["Japan"]}}' | head -c 300`
- Facts: same command with `-d '{"action":"country_facts","payload":{"countryNames":["Japan"]}}'`
- Daily job: `aws scheduler get-schedule --name countryIntelliegence --region ap-northeast-1 --query State`

Last verified: 2026-11-04
