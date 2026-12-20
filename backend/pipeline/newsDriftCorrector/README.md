# newsDriftCorrector

Living-analysis corrector. Per covered country (and per thread in the latest topics): (1) a deterministic
gate on daily `HISTORY#` / `THREAD_HISTORY#` snapshots asks whether the conclusion moved recently (risk
level / |delta score| >= 8 / trajectory, within `DRIFT_LOOKBACK_DAYS`); most days are a no-op with no LLM.
(2) If it moved, the model picks the single numbered real archive event that explains it, or declares no
single driver. (3) It writes a note and never overwrites the analysis. `src/directionCheck.js` rejects
explanations whose direction contradicts the score delta (one retry, then a numbers-only note).
Served by `newsSensitiveData` (`driftNotes`); `newsEmailSender` `drift_alert` mails fresh country notes.

## Deployment
- Deployed name `newsDriftCorrector` · runtime `nodejs22.x` · group `pipeline` (scripts/functions.json)
- Trigger: EventBridge rule `TriggerDriftCorrector` `cron(30 5 * * ? *)` (UTC, ENABLED). Manual: `{"country":"Ukraine"}`, `{"threadId":"..."}`, `{"dryRun":true}`.
- Deploy: `scripts/lambda.sh newsDriftCorrector diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). Zip does not ship node_modules.

## Reads / writes
- DynamoDB `SUMMARIZE_PREDICT_TABLE`: query `COUNTRY#<c>` `HISTORY#*` and `THREAD#<id>` `THREAD_HISTORY#*`; writes `DRIFT#<date>` (`ttl` `DRIFT_TTL_DAYS`, 60) and `DRIFTLOG#<date>` (no TTL, permanent member history) on the same PK.
- Env `NOTES_READS` (decision 0053, `ddb` default | `compare` | `notes`): the country `HISTORY#` read, the two "already noted" checks and the thread history (`THREAD_HISTORY#`) read the record's notes instead (`country`, `drift`, `story_analysis` + `story_history`; shared `noteReads.js`; S3 `WORLD_BUCKET`, `NOTES_READ_PREFIX` default `record/`, cache `NOTES_CACHE_SECONDS` 60, reset at each invocation). `compare` answers from DynamoDB and logs `[notes-compare]` differences. The role needs `s3:GetObject` on those prefixes.
- S3 `WORLD_BUCKET`, drift notes (decision 0042): each `DRIFT#<date>` written (not the `DRIFTLOG#` copy), country or story, is also written as a `drift` note to `<NOTES_PREFIX>notes/drift/DAY.jsonl` through shared `notes.js` (`src/recordNotes.js`; subject = the country's ISO3 from the shared `resolveIso3`, a country with no ISO3 is skipped and logged; a story's note has subject kind `story` = its threadId, no countries, and is what the story view reads as `analysis.driftNote`). Best-effort: a failure logs `[notes]` and never fails the run. `NOTES_PREFIX` defaults to `record/shadow/`; set `record/` to go live. Needs role access: Get/Put on `record/notes/drift/*` and `record/shadow/notes/drift/*`, plus `s3:ListBucket` on the world bucket so a new day file reads as missing.
- DynamoDB `TOPICS_DDB_TABLE`: `archive#<date>` + `today-archive` (day-zero filtered) for events; `latest` for thread ids.
- Archive window source (decision 0035 step 5d), env `ARCHIVE_READS`: `ddb` (default, also when unset or unknown) reads the rows above; `inbox` replays `<ENTRIES_INBOX_PREFIX>inbox/entries/DAY.jsonl` (needs `s3:GetObject` on `record/inbox/entries/*`; a missing day = empty; no DynamoDB archive read); `compare` reads both, uses DynamoDB and logs `[archive-compare] <key>: equal | DIFFER n [..]` on whole entries. The same switch covers the NewsCache `latest` read (thread ids of the latest run): `inbox` takes the topics of the last complete run in today's day file (`entriesInbox.latestSelection`; none when the last run is incomplete), `compare` logs `[latest-compare]`. `inbox`/`compare` need `ENTRIES_INBOX_PREFIX` (e.g. `record/`), else it stays `ddb`. Shared code: `src/_shared/archiveReads.js`.
- Countries: `DRIFT_COUNTRIES` (comma list; code default is 12 countries). `DRIFT_MAX_EVENTS` events per prompt and `DRIFT_LOOKBACK_DAYS` window: code defaults 25 and 10; live (read 2026-12-06) 40 and 16, with `NOTES_READS=notes`, `ARCHIVE_READS=inbox`, `NOTES_PREFIX=record/`.
- `scripts/claude-compare.js` and `claude-compare-caps.js` are one-off offline model comparisons (2026-11-16, decision 0060); they read public views and write nothing to AWS.

## Models
- `GROK_MODEL` (the name is old; the value is a model id; code fallback `deepseek-flash`) through the shared client `src/_shared/llm.js`. Live since 2026-11-16: Claude Haiku 5.5 (decision 0060; low confidence, Sonnet was slightly more disciplined). The prefix `anthropic:` uses `ANTHROPIC_API_KEY`; a bare name uses DeepSeek (`GROK_API_URL`, `XAI_API_KEY`). `maxTokens` is 1000. The call uses `json: true`, so on Claude an answer that is complete but does not parse is asked once more (shared `llm.js`; added 2026-11-21); the reply is still read through `jsonText`. Thinking is off. The required key follows the `GROK_MODEL` prefix via `providerKey()` (`ANTHROPIC_API_KEY` for `anthropic:`, `XAI_API_KEY` only for DeepSeek); when that key is unset, the country or thread is skipped with status `no-llm-key`.

## Gotchas
- Idempotent per date: an existing `DRIFT#<date>` row is skipped (`alreadyNoted`). `dayZero` and `llm` come from `backend/shared/src` through the `src/_shared` symlink. `src/directionCheck.js` holds the direction-check prose rules (the frontend copy no longer exists).
- A model answer cut off at the token limit (first answer or retry) fails that one move: no note is written for it (not the numbers-only one either), the shared `failIfCutOff` logs `[llm] cut-off job=newsDriftCorrector item=<country or threadId>`, and the other moves of that country or story are still noted. A country or story whose only pending move was cut off reports `parse-fail`, the status of a move that got no note. The move has no `DRIFT#` row, so the next run asks again while it is inside `DRIFT_LOOKBACK_DAYS`. Any other model error still ends that country or story with `status: 'error'`.

## Invariants and limits
- Deterministic move thresholds: scalar or any single risk-axis `|delta| >= 8` (`SCORE_MOVE`), trajectory Jaccard `< 0.6` (`TRAJ_SIM`), and for threads (no `riskLevel`) `threadTitle` Jaccard `< 0.5` (`TITLE_SIM`); every ungrounded consecutive move in the lookback window is noted.
- An out-of-range `triggerEventNumber` in the model reply degrades to `noSingleDriver` rather than inventing an event.
- `directionCheck.js` fails toward silence on neutral/mixed clauses and neutralizes negated-worsening phrases (e.g., `"easing tensions"`, `"reducing ... risk"`) so valid explanations are not falsely rejected.

## Tests
- `cd backend/pipeline/newsDriftCorrector/src && npm test` (`node --test ../test/*.test.js`).
