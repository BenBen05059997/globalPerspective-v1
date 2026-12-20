# newsSituationIngest

The hourly news producer for the situation map. Fetches 25 world RSS feeds (36h max age), classifies new headlines in batches on a small LLM (iso3, latlon, axis, category, severity, entities, English title), clusters them deterministically into stories (`src/classifier-core.js`), and keeps only stories with >=2 outlets or severity >=3 (max 80). newsSituationTracker reads the result.

## Deployment
- Deployed name `newsSituationIngest` · runtime `nodejs22.x` · group `situations` (scripts/functions.json)
- Trigger: `TriggerSituationIngest` `rate(1 hour)` ENABLED, EventBridge rule
- Deploy: `scripts/lambda.sh newsSituationIngest diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). Zip does not ship node_modules.

## Reads / writes
- S3 `WORLD_BUCKET`: writes `corpus/YYYY/MM/DD/HH.jsonl`, `stories/state/<id>.json`, `stories/index.json`; reads/writes `stories/classify-cache.json` (articles classified earlier are reused, kept `CACHE_KEEP_HOURS`, default 48)
- External: the RSS hosts in `RSS_FEEDS`; GDELT DOC API only when `GDELT_ENABLED=true` (off by default)
- CloudWatch metrics namespace `GlobalPerspective/Situations`: `IngestArticles`, `IngestStories`, `ClassifierLLMCallsToday`, `IngestCacheHits`
- Tuning env names: `CLASSIFY_BATCH`, `MAX_BATCHES_PER_RUN`, `CLASSIFY_CONCURRENCY`, `MAX_AGE_HOURS`, `GDELT_PER_QUERY`

## Models
- `GROK_MODEL` (the name is old; the value is a model id) through the shared client `src/_shared/llm.js` (`backend/shared/src`). Live since 2026-11-16: Claude Haiku 5.5 (decision 0060: 105 of 105 test rows parsed and valid on both Claude models, and Sonnet costs 20 times more per call). Code fallback `deepseek-flash`. The prefix `anthropic:` uses `ANTHROPIC_API_KEY`; a bare name such as `deepseek-flash` uses DeepSeek (`GROK_API_URL`, fallback `https://api.deepseek.com`, key `XAI_API_KEY`). Each batch call uses `json: true` and `maxTokens` 8192. Thinking is off.

## Gotchas
- Returns `{ ok: false }` without fetching anything when the API key for `GROK_MODEL` is unset (`ANTHROPIC_API_KEY` for `anthropic:` models, `XAI_API_KEY` for bare DeepSeek names, resolved via `providerKey`).
- RSS is parsed by `src/_shared/rss.js` (shared with newsInvokeGemini) through a small `parseRss` adapter in `src/index.js`: RSS 2.0, RDF (`<item rdf:about>`, `<dc:date>`: DW English, AllAfrica) and Atom; decimal and hex entities. The adapter keeps the article shape `{title, url, description (<=220), source, ageH, publishedAt}`; undated items get `ageH` 0. Since the 2026-11-02 fix DW appears (21 articles in the 12:00Z hour, was 0).
- GDELT is off because Lambda egress IPs get throttled or refused by GDELT (code comment, 2026-09-09).
- `classifier-core.js` entity normalization is checked against NewsProjectInvokeAgentLambda's `entity-normalize.js` by `scripts/check-shared-sync.mjs`.

## Source field contract

Corpus rows retain RSS `publishedAt` in ISO UTC (null if unavailable), `snippet` (trimmed to 200 chars, private corpus/shadow use only), and a deterministic `outlet` display name from the selector’s single outlet table (`backend/shared/src/outlets.js`, shared with the selector). Unknown domains keep null. Public story outputs (`stories/state/<id>.json` and `stories/index.json`) omit `snippet` from `headlines[]` (`{title, url, domain}` only). Shared `resolveIso3` canonicalizes new and cached countries, dropping and counting unknown codes.

If more than half of attempted new classifications are missing, the run returns `ok:false`, `status:failed`, `degraded:true` with counts and emits `[pipeline-status]`. Cache hits do not hide an outage. No feeds or no API key also produces a failure marker. `stories/index.json` retains its last good stories and `updated_at`, adding the degraded marker and `attempted_at`; partial results do not replace story state or corpus. A successful run clears the marker, including a legitimately empty significant-story set. The tracker must be updated alongside this change.

A batch call has an 80 s limit, retry included (`BATCH_TIMEOUT_MS`), so the three waves of 4 calls (12 batches) end inside the 300 s function; a batch past it fails like any failed batch.

## Invariants and limits
- Classification defaults: `CLASSIFY_BATCH=35`, `MAX_BATCHES_PER_RUN=12` (<= ~420 articles/run), `CLASSIFY_CONCURRENCY=4` (sequential calls blow the 300 s Lambda timeout). Raising `MAX_BATCHES_PER_RUN` or lowering `CLASSIFY_CONCURRENCY` requires shortening `BATCH_TIMEOUT_MS` (80 s, retry included).
- A classifier answer cut off at `maxTokens` throws so the batch counts as failed (retried next run), not as 0 rows.
- `stories/classify-cache.json` keys on `url + title` (re-headlined articles re-classify) and preserves first classification time; a cache read failure falls back to classifying everything rather than an empty map.
- Story pin placement averages only the largest cluster of article positions within `CLUSTER_KM` (`1500 km`, unit-vector mean for antimeridian; ties go to highest severity then earliest) and requires it inside a story country's bounding box (`countryBoxes.json`, per-polygon boxes so border points can match a neighbour), else falls back to the first country's centre.
- Entity-key accent folding covers Latin letters only; non-Latin scripts (Arabic, Cyrillic, CJK) act as separators.
- When `GDELT_ENABLED=true`, queries sleep `5200 ms` apart (GDELT 1 req / 5 s limit) and non-JSON HTML overload replies are ignored.

## Tests
- `cd src && npm test` runs `outage.test.js`, `feeds.test.js` (RSS parse, fetch failure paths, S3 helpers; fake fetch and S3) and `classifier-core.test.mjs`. All offline.

A story's `iso3` lists a country only when at least 2 distinct outlets tag it (every tag of a story with fewer than 2 outlets); its own country, the first tag of every article, always counts (`storyCountries` in `src/classifier-core.js`). One article's stray tag (a Singapore outlet's roundup tagged SGP) does not put a country on the story.

`spread_new_iso3` (the tracker prints "spreading to X" and raises a situation from it) lists a country only when it is new versus the previous run's story AND at least 2 distinct outlets tag it in this run's articles (`spreadCountries` in `src/classifier-core.js`). A story with no previous run has no spread. The model's per-article `iso3` list alone is not evidence of spread.
