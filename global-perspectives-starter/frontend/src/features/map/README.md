# map

The front page of the site (`/`). This folder is called `map` because the page is a world-map console: a globe (deck.gl) or
radar (d3) of tracked situations beside one list of today's stories that opens on the lead story as a card. Visitors use it to see
what is happening now and open a story or country from it. Its first line is the promise sentence (`OrientationBanner`, decision 0064). On phones it becomes tabs plus a bottom sheet; the MAP tab shows the map and the lead's card on its first screen.

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report → **9 Delivery** → 10 Watch
This folder is stage 9: the home map (/). Timeline: reads world/latest.json from the map pipeline; target: a map view of the facts. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
- Live, public; map data never gates on sign-in. No feature flag. The SITUATIONS / COUNTRY RISK layer switch and the Globe / Radar switch are both live. Radar behaviour: decision 0023.

## Routes
- `/` -> `SituationHome` (lazy; the route fallback is `BootLoader` with `WAITING_SENSORS`)
- `/map` -> `/` keeping query and hash (`src/app/MapRedirect.jsx`); `/breaking` -> `/` the same way (route in `app/App.jsx`, `MapRedirect`)
- Query (built by `mapHref` in `@/shared/lib/links.js`, read in `lib/deepLinks.js`): `?focus=<situation id>`, `?story=<threadId or story id>`,
  `?country=<ISO3, ISO2 or name>` (an unknown code says so), `?layer=` (followed on every URL change). "Not on the map" / "no longer
  tracked" show only after the data really loaded without the id; while loading it says loading, after a failed load "unavailable".
  The detail file is fetched for the resolved situation id. A grouped situation answers to `aliases[]` for `?focus=` and every `threadIds[]` entry for `?story=` (`lib/threadKeys.js`).
## Frontend
- `SituationHome.jsx` - the console: selection, focus, boot sensors, layer and view state. Globe: `@/shared/map/SituationMap3D.jsx` (lazy); radar: `@/shared/map/RadarMap.jsx`
- `components/` - `StoryList` (header, `LeadCard`, rows), `LeadCard` (the lead story), `OtherAlerts` (`AlertRow`, the `PinFold` under a story's row, `RedAlertLines`), `Hud*` panels (status line, brief, sensor, country-risk feed), `StoryCard` (its "Linked stories" block: "→ Feeds into" / "← Fed by" rows, each medium or strong link with the shared `LinkSign`; places from `useLinksView` of the story), `MapLegend`, `MapAbout`, `OrientationBanner` (the promise sentence, plus the kind chips on desktop only); phone uses `@/shared/ui/Tabs` and `BottomSheet`. The brief panel ("Map summary") and the sensor panel ("Data checks") are closed `FoldRow`s from `@/shared/ui`; the kind chips on a phone are in the Map key (`MapLegend`, `kinds`)
- `api/worldData.js` - the only fetch of the world bundle; `hooks/` - `useWorld` (the same file exports `useSituationDetail`), `useStoryCardData`, `useCountryRiskLayer`, `useGdacsStatus`, `usePausedSince`
- `lib/` - pure helpers: `firstScreen` (rows in the stamped order, the lead, each pin's story and the story's level on it, where each pin goes), lead lighting (`leadLighting`, the maps lead's), alert stack, boot sensors, deep links, card mentions, layer mode, phone sheet, story shading, `threadKeys` (a situation's `threadId` plus `threadIds[]`; used by deep links and story shading, so a grouped situation shades its countries and hides its topics once)
- Public API (`index.js`): `HudStatusLine`, `useGdacsStatus`, `usePausedSince` (used by `app/layout/Layout.jsx`),
  `WAITING_SENSORS` (used by `app/App.jsx`)
- Imports from other features: `@/features/briefings` -> `useWeeklyBrief`; `@/features/countries` -> `CountryCardV2`;
  `@/features/threads` -> `useWebIndex`, `deriveFromIndex`
- Shared: `@/shared/map/*` (legend, radar, globe, country-risk layer), `useGeminiTopics`, `useDailyBrief`, `useArchiveDayMap`
- Situations with no change for 30+ days are hidden and counted, never dropped silently (`situationFreshness`). Exception: a GDACS alert the feed still lists (`listed: true` in the bundle) stays drawn as "older" however long since it changed; it leaves the map only when GDACS stops listing it and the tracker closes it.

## Backend
- Group guides: [situations](../../../../../backend/situations/README.md), [pipeline](../../../../../backend/pipeline/README.md)
- `newsGdacsIngest` (rule `TriggerGdacsIngest`, every 20 min) and `newsSituationIngest` (`TriggerSituationIngest`, hourly) feed
  `newsSituationTracker` (`TriggerSituationTracker`, every 30 min, live `DRY_RUN=false`), which writes `world/latest.json`.
- `newsIngest` and `newsAgent` (Scheduler, 04:15 and 04:25 UTC then every 8 h) write the topics;
  `newsCountryIntelligence` (Scheduler `countryIntelliegence`, 05:15 UTC daily) writes the country briefings.

## Data
- `useWorld()` -> `/data/world/latest.json`, polled every 5 min while the tab is visible; `useSituationDetail(id)` ->
  `/data/situations/state/<id>.json`. A 404 reads as unavailable. The one freshness stamp is the map file's age. Dev override: `VITE_WORLD_URL`. No sign-in.
- `useGdacsStatus` re-reads the same file (memory cache 5 min), only while analysis is paused.
- `useGeminiTopics()` -> `topics`, and from `index/today.json` the edition's `stories` (the builder's story cards: `tier`, `name`, `newestStep`, `read`, `move`, `stepDates`, `watchDated`, …), `firstScreen` (`leadId`, `order`), the view's `updatedAt` (the edition day) and the story of each entry's thread (`threadStories`); `useStoryCardData` -> `summary` and the story analysis (the record's story view `analysis`, `thread_analysis` as fallback, `@/shared/api/storyAnalysis.js`); `useWebIndex()` -> the record's web view (`index/web.json`), `web_index` as fallback
  (only once `?story=` is set); `useDailyBrief()` and `useWeeklyBrief()` -> the record's brief views, the `latest_daily_brief` / `weekly_brief` actions for what is newer (decision 0048).
- `useCountryRiskLayer` -> the 30-day archive (via `useArchiveDayMap`, the record's weekly index with `archive_range` for the newest days, decision 0046) for the candidate names, then the record's countries index
  (`index/countries.json`, one request; `@/shared/api/countryBriefingsIndex.js`), `country_intelligence` (15 names per call) only when the index is missing or unreadable (reported), up to 60
  countries, only once the COUNTRY RISK layer is selected. Session cache; public data, no sign-in.
- localStorage: `gp_map_last_seen`, `gp_map_layer`, `gp_map_view`, `gp_map_legend_open`.

## Pipeline
1. gdacs.org -> `newsGdacsIngest` (20 min) -> S3 `situations/inbox/gdacs-latest.json`.
2. RSS feeds -> `newsSituationIngest` (hourly) -> S3 `stories/index.json` and `stories/state/`.
3. `newsAgent` writes `threads/story-map.json`, which links situations to story threads.
4. `newsSituationTracker` (30 min) folds 1-3 into `situations/state/<id>.json` and `world/latest.json`.
5. The Worker (`cloudflare/front-worker/production/worker.mjs`) serves `/data/*` from the private S3 bucket.
6. `fetchWorld` -> `useWorld` -> `SituationHome` -> globe or radar map, the pins in today's list and "Other alerts" on `/`. A first-load world failure (after one 1.5 s retry; hidden, leaving and automated pages are filtered in the sink) and every detail failure go to the error sink; a failed poll while a bundle is held stays silent (stale banner).

## Map markers and labels
The globe labels the three highest-ranked open situations when their markers are visible. In either map view, a selected situation gets an accent ring, brackets and priority for its label. Trend words are shown in the other alerts' rows, detail cards and marker tooltips. Marker shape distinguishes a GDACS diamond from a news dot, and the breathing pulse marks recent changes.
`@/shared/map/mapLabels.js` places them, `RadarMap.jsx` draws them outside the zoomed group in screen pixels. When no situation is selected, radar labels HIGH and ELEVATED situations only, most severe first, then escalating, then newest change, at most 8 drawn. Each takes the first free spot (right, left, above, below the marker) that is inside the map, clear of other labels and of every marker; text width is measured with a canvas; labels over 220 px are ellipsized (full text in a `<title>`). The layout runs again on every zoom and pan. A label with no free spot is dropped; the pin and its button in the list still carry the name.

## The first screen
- **One list** (`StoryList`): "Today's stories · N · Dec 6", in `firstScreen.order`; the builder stamps the order and the lead, the page only draws them (decision 0058). The lead (`leadId`) is the top row drawn as `LeadCard`: level as a word, title (the story's `name` with its tag, else its title), the last change of our read (`LastChange`), the read's date and steps since (`ReadSince`), where, the day strip (`DayStrip`, `born` to the edition day), dated watch questions (`WatchNext`), its pins, "Full story →". Every other story is a `StoryRow` (level word or "Not scored", newest country, one last-change line from `lastChangeText`), its pins folded under it. On a desktop 820 px tall or less the card names 3 other countries and folds its questions into one line; while the card fills the column a "Next: … ↓" bar at its foot leads to the first row. "84 → 80" opens what our read is (`SCORE_NOTE`). With no `firstScreen` the rows are the latest run's stories in their order, then every other stamped story, and there is no card; with no `stories` (the fallback path) one row per story with its category. `leadId: null` with high or elevated stories: one line in the card's place. Edition 7-30 days old: "paused", rows dimmed; 30+ days: no card or rows, counted.
- **Pins**: a pin belongs to a story by its `leadThreadId`/`threadId`, else through the edition entry that carries that thread (`storyIdOfAlert`). A pin of a story with a level shows the story's level on the map, in Map summary and in its detail (`withStoryLevels`); a story with no level leaves the tracker's. Every open pin is a real button: in its story's fold, or under "Other alerts on the map (N)", "not linked to a story in this list" (`AlertRow`, most severe first; "Alerts on the map (N)", open, when the stories feed failed), or, for a GDACS Red alert, on its own line above the list.
- **Map**: with nothing selected, on the stories layer, while the card shows, the map lights the lead (`withLeadLighting`): the newest step's country strong, the others faint, every other story's country dimmed; Map key has a "Lead story" row. A selection takes over.
- **Desktop**: one HUD column on the left: Red lines, the list (or the selected detail; the country-risk list in that layer), Map summary, Data checks. The view bar is one row along the map's foot; Map key's panel and the map's own foot sit above it. Selecting from the column moves focus to "← Today's stories"; back or Escape returns it to the row, else the row whose fold holds the pin, else the Other alerts fold, else the list. Inputs, dialogs, Map key and About keep their own Escape.
- **Phone**: the map is 25% of the screen height, at least 150 px (`PHONE_MAP_SHARE`, `PHONE_MAP_MIN`); only Map key floats on it (a 44 px square of dots, top right); Globe | Radar, the layer switch and "Scan again" open at the top of its sheet, and using one closes the sheet. MAP: map, Red lines, the card, "All N stories →" (to LIST), Map summary; in the country layer "Countries by level →" instead of the card. LIST: every story as a row, the lead first. ALERTS: the other alerts (badge = its rows; none: one sentence, no header or badge). A selection opens the bottom sheet at half on MAP.
- **Grouped situations** (tracker `NEWS_GROUPING`): the card shows the lead title, then the other member titles under "Also reported as" (collapsed, `aria-expanded`, never on GDACS; `AlsoReported` in `SituationHome.jsx`). "Full analysis" opens the alert's `leadThreadId` story, else a single-story situation's `threadId`; a merged situation with no `leadThreadId` gets no link. Rules: [tracker README](../../../../../backend/situations/newsSituationTracker/README.md).

## Docs
- Decisions: [0016](../../../../../project-docs/decisions/0016-map-console-is-home.md), [0023](../../../../../project-docs/decisions/0023-radar-one-sweep-12h-window.md),
  [0022](../../../../../project-docs/decisions/0022-crisis-hues-option-a.md), [0013](../../../../../project-docs/decisions/0013-ds1-design-system-tier-never-a-colour.md)
- Rules: [DATA_STRATEGY.md](../../../../../project-docs/architecture/DATA_STRATEGY.md), [WORLD_MODEL.md](../../../../../project-docs/architecture/WORLD_MODEL.md)

## How to check it
- Tests: `cd global-perspectives-starter/frontend && npx vitest run src/features/map src/shared/map`
- Bundle fresh: `curl -s https://globalperspective.net/data/world/latest.json | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['generated_at'], d['stale'], len(d['situations']))"`
- Tracker: `aws events describe-rule --name TriggerSituationTracker --region ap-northeast-1 --query State`;
  `aws logs tail /aws/lambda/newsSituationTracker --since 1h --region ap-northeast-1`

Last verified: 2026-12-07 (first screen built and checked locally on the 6 Dec files with `npm run dev:fixture`; not released)
