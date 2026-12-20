# newsCountryIntelligence

Daily country briefings. Reads 30 days of topic archive (`today-archive` filtered by the day-zero rule,
then `archive#<date>`), joins thread analyses, groups by country, and asks `src/refreshPolicy.js` which
countries to re-brief (new / weekly baseline 156 h / open alert in the public world file / coverage jump;
never twice a UTC day; top `COUNTRY_TOP_N` plus up to `COUNTRY_MAX_ALERT_EXTRAS` alert-only countries).
The baseline and the jump also read env `COUNTRY_BASELINE_HOURS`, `COVERAGE_JUMP_MIN` and `COVERAGE_JUMP_FACTOR`
(defaults 156, 8 and 2 in `DEFAULT_CFG`; none is set in the live env, read 2026-12-06).
Each refresh grounds the LLM with editorial facts, `FACTS#` records, prior `DRIFT#` notes,
then writes a 4-axis risk read (`src/_shared/riskDimensions.js`). `{ "dryRun": true }` returns the plan only.

## Deployment
- Deployed name `newsCountryIntelligence` · runtime `nodejs24.x` · group `pipeline` (scripts/functions.json)
- Trigger: EventBridge Scheduler `countryIntelliegence` (sic) `cron(15 5 * * ? *)` (UTC, ENABLED)
- Deploy: `scripts/lambda.sh newsCountryIntelligence diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). Zip does not ship node_modules.

## Reads / writes
- DynamoDB read: `TOPICS_DDB_TABLE` (`id` = `today-archive` / `archive#YYYY-MM-DD`); `SUMMARIZE_PREDICT_TABLE` `THREAD#<id>`/`THREAD_ANALYSIS`, `FACTS#<country>`/`COUNTRY_FACTS`, `COUNTRY#<c>` query `DRIFT#*`.
- Archive window source (decision 0035 step 5d), env `ARCHIVE_READS`: `ddb` (default, also when unset or unknown) reads the rows above; `inbox` replays `<ENTRIES_INBOX_PREFIX>inbox/entries/DAY.jsonl` (needs `s3:GetObject` on `record/inbox/entries/*`; a missing day = empty; no DynamoDB archive read); `compare` reads both, uses DynamoDB and logs `[archive-compare] <key>: equal | DIFFER n [..]` on whole entries. `inbox`/`compare` need `ENTRIES_INBOX_PREFIX` (e.g. `record/`), else it stays `ddb`. Shared code: `src/_shared/archiveReads.js`.
- Env `NOTES_READS` (decision 0053, `ddb` default | `compare` | `notes`): the story analyses, the previous briefing (`readExisting`), the two newest drift notes and the `FACTS#` row are read from the record's notes (`story_analysis`, `country`, `drift`, `country_facts`) instead; `compare` answers from DynamoDB and logs `[notes-compare]` differences. See shared `noteReads.js`; the role needs `s3:GetObject` on those prefixes. Live env (read 2026-12-06): `NOTES_READS=notes`, `ARCHIVE_READS=inbox`, `NOTES_PREFIX` and `ENTRIES_INBOX_PREFIX` = `record/`.
- DynamoDB write: `SUMMARIZE_PREDICT_TABLE` `COUNTRY#<c>`/`COUNTRY_INTELLIGENCE` and `COUNTRY#<c>`/`HISTORY#<date>` (`ttl` 90 days).
- S3 `WORLD_BUCKET`, country notes (decision 0042): each `COUNTRY_INTELLIGENCE` item written is also written as a `country` note to `<NOTES_PREFIX>notes/country/DAY.jsonl` through shared `notes.js` (`src/recordNotes.js`; subject = the country's ISO3 from the shared `resolveIso3`, a name with no ISO3 is skipped and logged; payload = the stored item minus keys, `ttl`, `generatedAt` and `model`). The `HISTORY#<date>` row is a subset of the same item, so it is not a second note. Best-effort: a failure logs `[notes]` and never fails the run. `NOTES_PREFIX` defaults to `record/shadow/`; set `record/` to go live. Needs role access: Get/Put on `record/notes/country/*` and `record/shadow/notes/country/*`, plus `s3:ListBucket` on the world bucket so a new day file reads as missing.
- External: `WORLD_LATEST_URL` (default `https://globalperspective.net/data/world/latest.json`). Bundled: `src/country_facts.json` (editorial facts).

## Models
- `GROK_MODEL` (the name is old; the value is a model id) through the shared client `src/_shared/llm.js`. Live since 2026-11-16: Claude Haiku 5.5 (decision 0060: fewer invented facts than Sonnet, which padded thin countries with invented dates). Code fallback `deepseek-v4-pro`. The prefix `anthropic:` uses `ANTHROPIC_API_KEY`; a bare name such as `deepseek-flash` uses DeepSeek (`GROK_API_URL`, fallback `https://api.deepseek.com`, key `XAI_API_KEY`). The call uses `json: true`, so on Claude an answer that is complete but does not parse is asked once more (shared `llm.js`; added 2026-11-21). Thinking is off. Tunables `MAX_TOKENS` (code default 5000; decision 0060 says 6500 if Sonnet is ever chosen), `TEMPERATURE`, `TOP_P` (DeepSeek only, see below), `LLM_CONCURRENCY` (4). Temperature and top_p are not sent to Claude, so `TEMPERATURE`/`TOP_P` only apply to DeepSeek. The required key follows the `GROK_MODEL` prefix via `providerKey()` (`ANTHROPIC_API_KEY` for `anthropic:`, `XAI_API_KEY` only when selecting DeepSeek); the code logs `Missing <keyVar>` and stops when that key is unset.

## Gotchas
- A failed world-file fetch means no alert refreshes; the weekly baseline still runs. Region / aggregate keys are not briefed (`isCountryName`); aliases (USA/US) canonicalize for alerts only, record keys stay verbatim.
- `dayZero`, `riskDimensions`, `llm` and the name tables come from `backend/shared/src` through the `src/_shared` symlink (zipped as real files by `scripts/lambda.sh`). `src/refreshPolicy.js` re-exports `isCountryName` from shared `placeFilter.js`, so there is no copy to keep in sync.

## Invariants and limits
- Default policy caps: `COUNTRY_TOP_N = 20`, `COUNTRY_MAX_ALERT_EXTRAS = 5`, minimum `2` stories per country to enter `planRun`, and `WORLD_LATEST_URL` fetch timeout `10s`.
- Refresh skips unchanged article counts; alerts come only from active (`emerging`/`escalating`) HIGH-tier or GDACS situations whose `since` is newer than the last briefing; `alert-extra` countries refresh only for `alert`/`new` (never baseline or coverage-jump).
- Only `country_facts.json` entries with `verified: true` override `FACTS#` fields and enter the `"OPERATOR-VERIFIED"` prompt block; merged per-run facts reset on every invocation so warm containers never carry stale auto-fetched data.
- A cut-off answer (`failIfCutOff`) fails that country and leaves its stored briefing intact.

## Tests
- `cd backend/pipeline/newsCountryIntelligence/src && npm test` (`node --test ../test/*.test.js`).
