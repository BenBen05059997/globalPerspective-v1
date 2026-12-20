# track-record

The public accountability page (`/track-record`). Readers use it to see how the site's forecasts perform: the status stage, locked
accuracy, this week's pre-registered question draw, a forecast board with a radar map, a settling log, and a ledger of changed
reads (corrections). A plain-text twin at `/track-record/text` shows the same facts for print and screen readers.

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the track record page. Timeline: reads views/track-record.json (the question scheme from facts, decision 0044; pilot stats a constant); the corrections ledger stays on the gated action. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
- Live, public; sampled-only scoring from `views/track-record.json` (decision 0044). Accuracy stays locked until 150 post-pilot questions are resolved (`ACCURACY_UNLOCK_AT` in `lib/accuracyLock.js`): no Brier score and no skill word before then. The July pilot is excluded from every headline number.
- Live counts (locked, resolved, void, awaiting) change weekly: read `questions.counts` in the served view (How to check it). Question-state wording (happened / not reported / could not be checked / awaiting check) is covered by tests.
- The server caps the corrections ledger by tier (anonymous: newest 5 notes plus an honest `total` and `gated`). `useCorrectionsFeed` sends the auth header when signed in (`restProxy.js` `proxyActionWithAuth`), so members see the full ledger.

## Routes
- `/track-record` -> `TrackRecordPage`; `/track-record/text` -> `TrackRecordText` ("Read as text"); no redirects point here.
- `/track-record?q=<qid>` (`forecastHref`): opens on BOARD, scrolls to `forecastAnchorId(qid)` = `q-<qid>` and highlights it; phone opens on MAP. A qid outside sampled questions gets one honest line.

## Frontend
- `TrackRecordPage.jsx` - the page; local `CorrectionsLedger`; phone tabs Read / Map / Log (`PhoneTabs`). `TrackRecordText.jsx` - same view model, semantic headings, no map.
- Both print a question's state with `lib/questionLine.js` ("open · due 27 Jan", "happened · 3 Nov", "not reported by 27 Jan", "could not be checked · reason", "awaiting check · due DATE") and ledger notes with `lib/ledgerLine.js`; failed reads render `components/Unavailable.jsx` (with Retry).
- `components/ForecastBoard.jsx` (`@/shared/map/RadarMap.jsx`; per-country accuracy forbidden below `30` resolved per country; empty array props to `RadarMap` must be module-level constants), `DrawRow.jsx` (week's draw and check), `SettlingLog.jsx`, `Unavailable.jsx`, `ForecastLinks.jsx` (story only when `clusterKey` is a real `thread-` id, plus countries named in text).
- `lib/trackRecordView.js` - pure view model; supported by `stageWording`, `accuracyLock`, `settlingLog`, `utcDay`, `pilotExclusion` (`PILOT_CUTOFF = 2026-07-25T00:00:00Z` separates 122 July-pilot items from post-pilot resolutions), `accuracyEstimate` / `notReadyCopy` (`GRACE = 3d`, `voidHigh = 25%`, switches to observed `K` at `>= 2` drawn weeks and observed leads at `>= 10` items, else `K = 22`, 7–90d, 90-week horizon; calibration bands require Stage 3: `400` resolved + 6 months), and `forecastPlaces` (canonical display names matched longest-first, never short aliases).
- `lib/sampleRule.js` - browser re-check of weekly draw (`verifyDraw`, WebCrypto sha256); mirrors `backend/shared/src/questionPool.js` (`rankKey`, `draw`); parity through `sampleRuleGolden.json` (`scripts/check-shared-sync.mjs`).
- Public API (`index.js`): `useTrackRecord`, `useCorrectionsFeed` (used by `home` trust strip). Imports from other features: none. Shared: `FollowButton`, `EntityLink`, `RadarMap`, `@/shared/lib/links.js`, `questionStates.js`, `branchWording.js`, `trFormatDate.js`, `driftNote.js`, `Button`.

## Backend
- Group guides: [predictions](../../../../../backend/predictions/README.md); forecasts and drift notes come from [pipeline](../../../../../backend/pipeline/README.md). `newsAgent` (`InvokeNewsAgent`, 3x/day) logs a forecast per topic to `GlobalPerspectivePredictionLog`; `newsPredictionResolver` (`TriggerPredictionResolver`, 10:30 UTC daily, `tick`) commits seeds, draws each ended week's sample, drafts verdicts on Mondays and writes them itself (decision 0034; operator only corrects); `newsReadApi` (`backend/read-api/newsSensitiveData`, `/proxy`) serves the gated corrections feed.

## Data
- `useTrackRecord()` -> `views/track-record.json` (`fetchTrackRecordView`, `/data/record/views/`, decision 0044) via `lib/trackRecordFromView.js`, the only source: missing/unreadable/wrong shape returns no data (honest empty state) and reports once to the error sink. localStorage `gp_track_record`, 30 min. Holds `questions` (built from facts by `newsStoryRecord/src/trackRecord.js`, sampled-only scoring) plus frozen pilot-era fields (`src/trackRecordLegacy.json`, copied 2026-10-31; `legacyPredictionsExcluded` = 2418), `settleHealth` (freshness monitor inputs, not rendered), and `draw` (`{K, pool, picked}`, decision 0052) on the last four drawn weeks reproduced from facts for "Verify this draw" (no week `reviewed`; weeks without `draw` omit verify).
- `useCorrectionsFeed(limit)` -> `corrections_feed`; localStorage `gp_corrections_feed:<limit>:<uid or anon>`, 30 min (keyed by uid so a member's full ledger is never served to the next reader); returns `{ notes, total, gated, loading, error, refetch }`. Failed read reports `corrections-feed`, keeps `notes: []`, and shows unavailable. Notes have `threadId` and `triggerEvent` but no story title, so story rows read "A story" (linked when `thread-` id).
- Neither hook needs sign-in. `useTrackRecord` returns `refetch` (Retry). "How this works" method numbers (`K`, lead days, grace days) come from `questions.method`.

## Pipeline
1. `newsAgent` writes `PRED#<topicId>` to `GlobalPerspectivePredictionLog` each cycle.
2. `newsPredictionResolver` (daily `tick`) commits seeds, draws each ended week's sample, drafts Monday verdicts (Brave Search) and writes them; operator disputes via `predictions/settle-correct.js`.
3. `newsStoryRecord` builds `record/views/track-record.json` (with draw pools and `settleHealth`) from facts in every views run.
4. `newsDriftCorrector` (05:30 UTC) writes `DRIFT#` notes -> `newsReadApi` action `corrections_feed` (gated).
5. Hooks `useTrackRecord` (view only) and `useCorrectionsFeed` -> `buildTrackRecordView` -> `TrackRecordPage` and `TrackRecordText`.

## Docs
- Decisions: [0011](../../../../../project-docs/decisions/0011-track-record-and-studio.md) (lean and sampled),
  [0027](../../../../../project-docs/decisions/0027-forecast-resolver-unparked-as-weekly-settle.md) (resolver as weekly settle)
- Design: [ARCHITECTURE_FORECAST_LOOP.md](../../../../../project-docs/architecture/ARCHITECTURE_FORECAST_LOOP.md)

## How to check it
- Tests: `cd global-perspectives-starter/frontend && npx vitest run src/features/track-record`; parity: `node scripts/check-shared-sync.mjs`; the front Worker's page for robots repeats this page's sentences and its 150 threshold (`cloudflare/front-worker/README.md`): `node --test cloudflare/front-worker/production/worker.test.mjs` fails when they differ
- View served: `curl -s https://globalperspective.net/data/record/views/track-record.json | head -c 300`; the draw check: `node predictions/verify-draw.mjs --public`
- Settle ran: `aws logs tail /aws/lambda/newsPredictionResolver --since 3d --region ap-northeast-1 --filter-pattern '"settle"' --format short`
- Schedules: `aws events describe-rule --name TriggerPredictionResolver --region ap-northeast-1 --query State`

Last verified: 2026-11-04
