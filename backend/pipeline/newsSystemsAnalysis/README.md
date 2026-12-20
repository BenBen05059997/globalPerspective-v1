# newsSystemsAnalysis

Daily cross-domain causal "web" per country. Reads 30 days of topic archives plus thread analyses, groups threads by country (real countries only, `src/_shared/placeFilter.js`), and asks an LLM for a node/edge graph for the top `SYSTEMS_TOP_N` countries (code default 5; live 10, read 2026-12-06). Then rebuilds per-story web records and one index from all current webs (`src/webRecords.js`). Event `{ countries: [...] }` overrides the targets; `{ dryRun: true }` returns prompt sizes and coverage with no LLM call and no writes.

## Deployment
- Deployed name `newsSystemsAnalysis` · runtime `nodejs22.x` · group `pipeline` (scripts/functions.json)
- Trigger: `TriggerNewsSystemsAnalysis` `cron(0 5 * * ? *)` UTC, ENABLED, EventBridge rule
- Deploy: `scripts/lambda.sh newsSystemsAnalysis diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). The zip ships node_modules (package installs prod deps).

## Reads / writes
- DynamoDB `TOPICS_DDB_TABLE`: reads `today-archive` and `archive#YYYY-MM-DD` (key `id`)
- Archive window source (decision 0035 step 5d), env `ARCHIVE_READS`: `ddb` (default, also when unset or unknown) reads the rows above; `inbox` replays `<ENTRIES_INBOX_PREFIX>inbox/entries/DAY.jsonl` (needs `s3:GetObject` on `record/inbox/entries/*`; a missing day = empty; no DynamoDB archive read); `compare` reads both, uses DynamoDB and logs `[archive-compare] <key>: equal | DIFFER n [..]` on whole entries. `inbox`/`compare` need `ENTRIES_INBOX_PREFIX` (e.g. `record/`), else it stays `ddb`. Shared code: `src/_shared/archiveReads.js`.
- DynamoDB `SUMMARIZE_PREDICT_TABLE`: reads `THREAD#<id>`/`THREAD_ANALYSIS`; writes `SYSTEMS#<country>`/`SYSTEMS_ANALYSIS`, `WEB#INDEX`/`LATEST`, `THREAD#<id>`/`WEB`
- Env `NOTES_READS` (decision 0053, `ddb` default | `compare` | `notes`): the `THREAD_ANALYSIS` read comes from the record's `story_analysis` notes instead; `compare` answers from DynamoDB and logs `[notes-compare]` differences. The role needs `s3:GetObject` on `record/notes/story_analysis/*`. Live (read 2026-12-06): `NOTES_READS=notes`, `ARCHIVE_READS=inbox`, `NOTES_PREFIX=record/`.
- S3 `WORLD_BUCKET` (fallback `globalperspective-world-280362093938`): after the DynamoDB writes, writes the same snapshot (`runId`, `index`, `records`, raw per-country `webs`) to `web/YYYY/MM/DD.json` (UTC date; a same-day rerun overwrites) and `web/latest.json`; a failure is logged and does not fail the run. Role has write-only `s3:PutObject` on `web/*`.
- S3 `WORLD_BUCKET`, link notes (decision 0042): each edge of a country web stored in this run is also written as a `link` note to `<NOTES_PREFIX>notes/link/DAY.jsonl` through shared `notes.js` (`src/recordNotes.js`): subject = `pairKey(from, to)`, part = the web's country ISO3, `threadId` null, payload = the edge (`from`, `to`, `country`, `confidence`, `lagDays`, `mechanism`, `cited`), `cites` = eventIds of the cited entries (shared `entryIdentity` over the archive entries' source urls; one not found is left out). A web holding both directions of a pair keeps the stronger edge as the note and the other as `payload.reverse` (the links view makes it a row of its own). Each web is also one `web` note (`<NOTES_PREFIX>notes/web/DAY.jsonl`, written first): subject = the country ISO3, part `''`, payload = `country`, `nodes` (the stories in the web, with or without an edge: `threadId` and the model summary that titles a story the archive no longer has) and `backbone` (the deterministic shared-actor edges: `from`, `to`, `sharedActors`, `weight`), `at` = the web's `generatedAt`; a web with no edge has no link note, so this is how the record knows it exists. The links view (`web`) reads coverage and the shared-actor backbone from it. The node summaries are not notes (still `SYSTEMS#`). A country with no ISO3 is skipped and logged. Best-effort: a failure logs `[notes]` and never fails the run. `NOTES_PREFIX` defaults to `record/shadow/`; set `record/` to go live. Needs role access: Get/Put on `record/notes/link/*`, `record/notes/web/*` and the same under `record/shadow/`, plus `s3:ListBucket` on the world bucket so a new day file reads as missing (the existing `web/*` policy is write-only).
- Other env names: `SYSTEMS_TEST_COUNTRIES` (comma list restricting targets), `MAX_TOKENS` (default 3000), `TEMPERATURE` (default 0.3)

## Models
- `GROK_MODEL` (the name is old; the value is a model id) through the shared client `src/_shared/llm.js`. Live since 2026-11-16: Claude Haiku 5.5 (decision 0060: quality equal to Sonnet). Code fallback `deepseek-v4-pro`. The prefix `anthropic:` uses `ANTHROPIC_API_KEY`; a bare name such as `deepseek-flash` uses DeepSeek (`GROK_API_URL`, fallback `https://api.deepseek.com`, key `XAI_API_KEY`). Claude needs `MAX_TOKENS` 6000 here (a 15-thread country needed 4,298 tokens on Haiku and was cut off at 3000); the live env holds 6000 and the code default is 3000. Temperature and top_p are not sent to Claude, so `TEMPERATURE`/`TOP_P` only apply to DeepSeek. Thinking is off. The required key follows the `GROK_MODEL` prefix via `providerKey()` (`ANTHROPIC_API_KEY` for `anthropic:`, `XAI_API_KEY` only for DeepSeek); the code logs `Missing <keyVar>` and stops when that key is unset.

## Gotchas
- `SYSTEMS#` rows carry a 14-day `ttl`, but the table's TTL is disabled, so old webs never expire; readers judge freshness from `generatedAt`.
- A web-index failure is logged and does not undo the country webs already written.
- Cites are kept only if the model was shown that entry (short `E12` codes mapped back to topicIds).
- `dayZero`, `placeFilter` (+ name tables) and `llm` come from `backend/shared/src` through the `src/_shared` symlink; `scripts/lambda.sh` zips them as real files. Shared-module tests live in `backend/shared/test`.

## Invariants and limits
- Graph & validation caps: countries need `>= 4` entries and `>= 2` threads (threads need `>= 2` entries), max `15` threads/country (`MAX_THREADS_PER_COUNTRY`), max `8` actors/node (`MAX_ACTORS_PER_NODE`), max `3` outgoing causal edges/node (`MAX_EDGES_PER_NODE`), `lagDays` clamped to `[-90, 90]`; confidence downgrades if citations are too thin (`strong >= 3`, `medium >= 2`).
- Backbone edges exclude "ambient" actors (the country itself or any actor in `>= 60%` of nodes, `AMBIENT_FRACTION = 0.6`) and cap degree at `4` per node (`BACKBONE_MAX_DEGREE`), greedily by weight.
- Prompt shows up to `10` (`MAX_SHOWN`) dated entries spread across each story's full span (titles capped at `110` chars).
- `buildWebIndex` ignores `SYSTEMS#` rows older than `30` days (`MAX_AGE_DAYS`), scopes active stories to `14` days (`SCOPE_DAYS`), and keeps each web's own confidence rather than taking max across webs.
- A cut-off answer (`failIfCutOff`) fails that country and leaves its stored web intact.

## Tests
- `cd backend/pipeline/newsSystemsAnalysis/src && npm test` (`node --test ../test/*.test.js`)
