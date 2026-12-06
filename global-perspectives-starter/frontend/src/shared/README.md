# shared

The bottom layer of the frontend: code that two or more features use, or that the shell needs. It is the only
place a page address, a country name, a claim label, a freshness line or a backend call is defined. Features
import from here; here imports from no feature and not from `app/`.

## Subfolders
- `api/` - the single door to the backend (`restProxy.js`), the record view readers (`recordViews.js`, `archiveRange.js`, `briefViews.js`, `todayView.js` (the today view's mappers and `viewFirst`, decision 0051), `countryBriefingsIndex.js`, `storyAnalysis.js`, `forecastViews.js`, `viewsFresh.js`, `linksView.js` (a story's links view, `useLinksView`, `useLinksViews`), `storyCategory.js`), the error reporter, and `useCachedQuery` (the one cached-fetch hook every data hook builds on).
- `contexts/` - app-wide React context: `AuthContext.jsx` (Firebase sign-in, `useAuth`, `getIdToken`).
- `data/` - story-list loading (`contentService.js`, `useGeminiTopics.js`) and the one country table, `iso3Names.json`.
- `hooks/` - hooks used by more than one feature: membership, saved items, preferences, daily brief, the 30-day archive day map (`useArchiveDayMap`), peek, viewport (`useIsMobile`, `useIsPhone`), `useNoIndex`, `useStoryLinkLine`.
- `lib/` - pure helpers with no UI: links, countries, risk tiers, dates and freshness, branch and question wording, board constants, view-to-page mappers (`viewAnalysis.js`), LLM provider catalog (used by the eval client only).
- `map/` - the shared map kit: `RadarMap`, `SituationMap3D` (deck.gl globe), `StoryMap`, country geometry and coordinates (`countryGeo.js` is generated: `node scripts/gen-country-geo.mjs`), the country risk layer, legend and pulse helpers.
- `styles/` - `tokens.css` (the one token set) and `tokens.js` (the same colors for canvas and JS).
- `ui/` - shared building blocks (Button, Card, Chip, Tabs, SectionHeader, TierChip, PhoneTabs, StoryRow, LinkSign, StrengthBars, StoryLinkLine, ...), their CSS (`primitives.css`, `blocks.css`, `atoms.css`), `boot/` (loader) and `risk/` (risk scorecard and delta pill).

## Single-source modules: reuse, do not copy
- Page addresses: `lib/links.js` (`ROUTE`, `storyHref`, `countryHref`, `briefingHref`, `mapHref`, `todayHref`, `forecastHref`, `breakingHref`, `entityHref`, `boardHref`). Never type a route string elsewhere.
  Its rules block is kept identical to `backend/shared/src/links.js` (emails) by `scripts/check-shared-sync.mjs`.
- Countries: `data/iso3Names.json` (copy of `backend/shared/src/iso3Names.json`) read through `lib/countries.js` (`COUNTRIES`, `resolveCountry`, `isCountry`, `normKey`, `parentCountry`). `lib/countryMapping.js` only groups countries by region.
- Claim kind: `ui/ClaimTag.jsx` (FACT, INFERENCE, MODEL JUDGMENT). Entity links: `ui/EntityLink.jsx` (story or country link with a hover peek).
- Branch status wording: `lib/branchWording.js` (`branchStatus`, `dayMonth`: open, happened, not reported by the due date, could not be checked; the one place that words a forecast branch). Board constants: `lib/board.js` (mirrors `backend/shared/src/record.js`).
- Story links: one rule and one sign on every surface (story page, Home card, map story card, country sheet, Stories web list, board rows). `lib/linkLine.js`: `signEligible` (only a medium or strong link carries the sign; a weak or unrated one keeps its words and bars), `pickLinkLine` (the one link a card shows: a judged medium or strong link, one the weekly review also confirmed first, then strongest, then newest), `signPlaces`, `pairPlaces`. `ui/LinkSign.jsx`: a solid square in this story's crisis colour, the arrow, a striped square in the other story's colour, with places in words ("places not given" when the data has none). `ui/StrengthBars.jsx`: three bars and the word. `ui/StoryLinkLine.jsx`: "→ feeds into" / "← fed by", the other story, strength, MODEL JUDGMENT tag, "confirmed in our weekly review" only when it was. Data: `api/linksView.js` reads `links/<id>.json`, and a merged story's links sit on the survivor's view, so `useStoryLinkLine(id, aliasIds)` reads the story's view and its aliases' views.
- Deadlines: `lib/deadlines.js` (`buildDeadlines`: dated triggers of a thread's forecast; threads and countries).
- Freshness: `ui/AsOf.jsx` ("as of 5h ago") built on `lib/age.js`; `lib/freshness.js` (`pausedSince`) for the analysis-paused note.
- Risk: `lib/riskTiers.js` (score to tier), `ui/TierChip.jsx`, `ui/risk/`; colors from `styles/tokens.js`.
- Colors, type scale, radii, spacing: `styles/tokens.css`. Use `var(--token)`; JS and canvas read `styles/tokens.js`.
- The backend door: `api/restProxy.js` (every fetch of our data, the Firebase token via `setAuthProvider`, a cap of 4 requests in flight, identical concurrent calls collapsed). Endpoints come from `window.*_ENDPOINT` set in `config.js`.
- Record views: `api/recordViews.js` (`fetchRecordView`, `fetchTrackRecordView`, `makeRecordViews(getView)`: story (follows a merged story to its survivor), links, country, counts, and the many-at-once `index/` files for analyses, web, countries, weekly and briefs, plus the brief views), read from the Worker's `/data/record/views/`; a 404 is null. Page-shaped readers on top: `archiveRange.js` (30-day archive), `briefViews.js` (daily and weekly briefs, decision 0048), `countryBriefingsIndex.js`, `storyAnalysis.js` (a story's analysis from the story view, else the `thread_analysis` action). Each falls back to its action when a view is missing; a failed read is reported, never shown as empty.
- Error sink: `api/errorSink.js` (`installErrorSink`, `reportBoundaryError`, `reportFetchError`). It posts to `window.CLIENT_ERRORS_ENDPOINT` (the `newsClientErrors` Lambda); read the log with `node scripts/errors.mjs`.
- LLM providers: `lib/llmProviders.js` (pure data for `analysis-studio/lib/llm.js` and the eval harness; no page uses it).

## Rules
- Shared never imports `features/` or `app/` (eslint and `quality/check_feature_cycles.mjs`).
- Reuse the shared block; never re-style one locally. A new block used by two features goes here.
- Fail empty and honest: no placeholder text, no guessed dates; report the failure to the error sink.
- Public data hooks never gate on sign-in; membership limits are enforced by the server.
- Ratchets (run by the pre-commit hook; each count may only go down, baselines in `quality/*_baseline.json`):
  - `quality/check_links.mjs` - hand-typed route strings outside `links.js`
  - `quality/check_color_literals.mjs` - hard-coded colors outside the token files
  - `quality/check_style_px.mjs` - raw px font sizes, radii and spacing where tokens exist
  - `quality/check_shared_blocks.mjs` - local copies of the tier chip, tab switch and section header

## How to check it
- Everything: `cd global-perspectives-starter/frontend && npm run verify`
- Ratchets and import rules (repo root): `for c in quality/check_*.mjs; do node $c; done`
- Frontend/backend copies in sync (repo root): `node scripts/check-shared-sync.mjs`
- Shared tests: `cd global-perspectives-starter/frontend && npx vitest run src/shared`
