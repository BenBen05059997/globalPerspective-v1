# newsThreadAnalysis

Daily thread-level AI analysis. Reads 30 days of topic archives, groups entries into narrative threads (2+ entries), and re-analyses up to `MAX_THREADS` (default 10) threads, but only those with a new event the stored analysis has not seen (`src/threadPolicy.js`). Each analysis carries a multi-axis risk vector reduced to a legacy score by `src/_shared/riskDimensions.js`. Event `{ dryRun: true }` returns the selection plan with no LLM call or writes.

## Short titles and answer size
- The answer must not grow with the story. `entryShortTitles` is asked only for entries the stored analysis has no title for, at most `MAX_NEW_TITLES` (20, `src/threadPolicy.js`) per run, the newest ones. From the answer only the asked ids are taken. Stored titles are kept and never rewritten. The stored list covers the thread's entries of the 30-day window, oldest first, in the shape `{topicId, shortTitle}` its readers know (thread page, story mode, map timeline, the front Worker's page description, `analysisContext.js`). An entry with no title yet is left out: readers show its own title, and it is asked at the story's next re-read.
- Why (measured 2026-12-06 on seven stored analyses and the logs): asked for every entry, the title list took 163 to 189 characters per entry, of which 84 to 99 were the topic id copied back; the rest of the answer was 5,565 to 7,278 characters whatever the story's size. Answers cut off at the 6000-token cap ended at 14,192 to 14,460 characters. The 44-entry story `thread-saudi-arabia-and-yemen-call-fo-4e946d` was cut off at 6000 completion tokens on every daily run from 2026-11-30 to 2026-12-06, so its read stayed at 2026-11-29.
- Checked 2026-12-06 07:16 UTC, one manual run of this code: the same story's answer was complete at 3,933 completion tokens (44 entries, 13 titles asked, 31 stored titles kept unchanged, none rewritten).
- A cut-off answer (finish reason `length`) fails that thread with `Failed to analyze <threadId>: answer cut off at the token limit (<used> of <MAX_TOKENS> tokens, <n> entries, <n> short titles asked)` and the shared warn line `[llm] cut-off job=newsThreadAnalysis item=<threadId>` (`failIfCutOff` in `src/_shared/llm.js`); nothing is stored for it.
- `entryTopicIds` holds every entry id of the window. Until 2026-12-06 it kept at most 50 ids, so a story with more than 50 entries would have counted as changed on every run (`isStale`); the largest story on that day had 44.

## Deployment
- Deployed name `newsThreadAnalysis` · runtime `nodejs24.x` · group `pipeline` (scripts/functions.json)
- Trigger: `TriggerDailyAnalysis` `cron(40 4 * * ? *)` UTC, ENABLED, EventBridge rule
- Deploy: `scripts/lambda.sh newsThreadAnalysis diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). Zip does not ship node_modules (a `package-lock.json` is in src but is not used).

## Reads / writes
- DynamoDB `TOPICS_DDB_TABLE`: reads `today-archive` and `archive#YYYY-MM-DD` (key `id`)
- Archive window source (decision 0035 step 5d), env `ARCHIVE_READS`: `ddb` (default, also when unset or unknown) reads the rows above; `inbox` replays `<ENTRIES_INBOX_PREFIX>inbox/entries/DAY.jsonl` (S3 `s3:GetObject` on `record/inbox/entries/*`, a missing day = empty) with no DynamoDB read; `compare` reads both, uses DynamoDB and logs `[archive-compare] <key>: equal | DIFFER n [..]` on whole entries. `inbox`/`compare` need `ENTRIES_INBOX_PREFIX` (e.g. `record/`), else it stays `ddb`. Shared code: `src/_shared/archiveReads.js`.
- DynamoDB `SUMMARIZE_PREDICT_TABLE`: reads/writes `THREAD#<id>`/`THREAD_ANALYSIS` (ttl 90 days); writes `THREAD#<id>`/`THREAD_HISTORY#<date>` (ttl 60 days)
- S3 `WORLD_BUCKET`, story analysis notes (decision 0042): after the `THREAD_ANALYSIS` write, the stored analysis is also written as a `story_analysis` note to `<NOTES_PREFIX>notes/story_analysis/DAY.jsonl` through shared `notes.js` (`src/recordNotes.js`; subject = the threadId, cites = eventIds of the entries it was built from). Best-effort: a failure logs `[notes]` and never fails the run. `NOTES_PREFIX` defaults to `record/shadow/`; set `record/` to go live. Needs role access: Get/Put on `record/notes/story_analysis/*` and `record/shadow/notes/story_analysis/*`, plus `s3:ListBucket` on the world bucket so a new day file reads as missing.
- Other env names: `MAX_TOKENS` (3500), `TEMPERATURE` (0.2), `TOP_P` (0.9), `INTER_CALL_DELAY_MS`

## Models
- `GROK_MODEL` (the name is old; the value is a model id) through the shared client `src/_shared/llm.js`. Live since 2026-11-16: Claude Haiku 5.5 (decision 0060: the judge could not separate it from Sonnet; 1 unparseable JSON answer in 20 on each model). Code fallback `deepseek-flash`. The prefix `anthropic:` uses `ANTHROPIC_API_KEY`; a bare name such as `deepseek-flash` uses DeepSeek (`GROK_API_URL`, fallback `https://api.deepseek.com`, key `XAI_API_KEY`). The call uses `json: true`, so on Claude an answer that is complete but does not parse is asked once more. Live `MAX_TOKENS` is 6000 (code default 3500). Temperature and top_p are not sent to Claude, so `TEMPERATURE`/`TOP_P` only apply to DeepSeek. The required key follows the `GROK_MODEL` prefix via `providerKey()` (`ANTHROPIC_API_KEY` for `anthropic:`, `XAI_API_KEY` only for DeepSeek); the code logs `Missing <keyVar>` and stops when that key is unset.

## Gotchas
- `ttl` attributes are set, but the SummarizeAndPredict table's TTL is disabled, so rows do not expire.
- `riskDimensions`, `dayZero` and `llm` come from `backend/shared/src` through the `src/_shared` symlink (one copy, shared with newsCountryIntelligence and others); `scripts/lambda.sh` zips them as real files. Shared-module tests live in `backend/shared/test`.
- Threads ageing out of the 30-day window never trigger a re-analysis.
- A failed thread does not fail the run: it logs `Failed to analyze <threadId>: <reason>` and is counted in the summary line (`Thread analysis complete: N generated, N skipped ..., N failed`). `newsHealth` reads the Lambda `Errors` metric and the `[usage]` and `[archive-compare]` lines, not these two (checked 2026-12-06), so a failed re-read shows only in this log. The stored read stays as it was.

## Invariants and limits
- Legacy `THREAD_ANALYSIS` rows lacking `entryTopicIds` fall back to count-only staleness (`thread.entries.length > existing.entryCount`, growth only).
- Stale threads are prioritized by newest activity first, then larger entry count, up to `maxThreads`.

## Tests
- `cd backend/pipeline/newsThreadAnalysis/src && npm test` (`node --test ../test/*.test.js`)
