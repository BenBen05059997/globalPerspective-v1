# newsCountryFactsUpdater

Weekly refresh of per-country facts (`FACTS#<name>` records) used by the country-briefing prompts.
40 hard-coded countries: the first 12 (Iran ... Cuba) get Wikidata head-of-state/government leadership
plus ACLED 30-day conflict counts; the rest get capital + population only, resolved from ISO3 via
Wikidata P298. Parsing rules live in `src/facts.js` (population only with its own year; capital only
without an end time; unparseable values dropped). Optional `event.countries` limits the run.

## Deployment
- Deployed name `newsCountryFactsUpdater` · runtime `nodejs24.x` · group `pipeline` (scripts/functions.json)
- Trigger: EventBridge Scheduler `Fact` `cron(0 5 ? * MON *)` (Asia/Tokyo, ENABLED)
- Deploy: `scripts/lambda.sh newsCountryFactsUpdater diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). Zip does not ship node_modules.

## Reads / writes
- DynamoDB `SUMMARIZE_PREDICT_TABLE`: Get then Put `PK FACTS#<country>` / `SK COUNTRY_FACTS` (whole-record replace, `ttl` +90 days).
- S3 `WORLD_BUCKET`, only when env `NOTES_PREFIX` is set (unset = nothing; decision 0053; live `record/`, set 2026-11-02 after the 11-01 20:00Z run's 40 notes equalled their `FACTS#` rows): each stored item is also written as a `country_facts` note (no model) to `<NOTES_PREFIX>notes/country_facts/DAY.jsonl` through shared `notes.js` (`src/recordNotes.js`); best-effort, a failure logs `[notes]` and never fails the run. The role needs Get/Put on `record/notes/country_facts/*` plus `ListBucket` before the env is set. The 11-01 file and the manifest were copied from the shadow prefix to `record/notes/country_facts/`.
- External: `query.wikidata.org` (SPARQL), `www.wikidata.org`, `acleddata.com` (OAuth token + read; `ACLED_USERNAME`/`ACLED_PASSWORD`, skipped when unset).

## Gotchas
- Leadership only for the original 12: Wikidata leadership was stale or wrong for others (Australia, Sudan, DR Congo, Taiwan).
- Capital/population-only countries are written with a Put, so leadership fields are never carried forward for them.
- Time budget `FACTS_TIME_BUDGET_MS` (default 150000): countries not reached are skipped and keep their old record.
- Every Wikidata and ACLED call has a time limit for the whole call (connect, first byte, full answer): 60 s for the batched QID / capital / population queries, 30 s for the per-country calls. A call that runs out, or whose answer breaks off because the server closes the connection halfway, fails like any network error (a batched query keeps the stored values, a leadership query fails that country, ACLED keeps the stored data).
- Hard stop: 15 s before the function's own time limit (read from the Lambda context when the run starts). A call gets min(its own limit, the time left to the hard stop), a call that would start after it fails at once, and no country is started after it. A Wikidata or ACLED that never answers therefore ends the run with failed and skipped countries; it cannot get the function killed. The DynamoDB and S3 calls carry no limit of their own; the 15 s are their room.
- An officeholder's name that cannot be read (no answer in time, any error, no English label or page title) fails that country for the run: its stored record stays as it is, no leadership change is flagged, and the Wikidata id is never stored in place of a name. The country's capital, population and ACLED data are not refreshed in that run either.
- A failed ACLED login is not retried per country. 600 ms sleep between countries for Wikidata rate limits.
- Missing `SUMMARIZE_PREDICT_TABLE` throws.

## Invariants and limits
- Unlabeled Wikidata capitals returning a raw QID (`/^Q\d+$/`) and non-positive/non-finite populations are dropped.
- `TARGET_COUNTRIES` names (`FACTS#<name>`) must match the canonical short display names (`"DR Congo"`, `"UAE"`) used by `newsCountryIntelligence` as `COUNTRY#` keys.
- A country's first record (no prior `leadershipString`) never sets `leadershipChanged: true`.

## Tests
- `cd backend/pipeline/newsCountryFactsUpdater/src && npm test` (`node --test ../test/*.test.js`).
