# Step 5 audit: what stands between the DynamoDB world tables and their deletion

Step 5 of decision 0035 is open: the three world tables still exist and are still read and written. This file is the work list; delete it when step 5 ends (`project-docs/START_HERE.md`). Switch values, Lambdas, rules and table contents below were read on 2026-12-29 from AWS (`aws lambda get-function-configuration`, `aws events`, `aws dynamodb scan`, `aws logs`); code facts are from `main`. Line numbers drift: grep the symbol.

## 0. Headline
1. **Nothing in the world tables can be deleted today.** `NewsCache`, `SummarizeAndPredict` and the `PRED#` rows of `GlobalPerspectivePredictionLog` are still written by live Lambdas (section 1) and read by the read API and the writers (sections 3 and 4). TTL is DISABLED on all three tables, so rows only grow.
2. **Kept on purpose:** `newsGdeltConflict` (rule `TriggerGdeltConflict` ENABLED; operator 2026-11-01). `newsPostDevTo` and `newsSensitiveData-dev` still exist, unscheduled and `deployBlocked` in `scripts/functions.json`, until the operator deletes them.
3. **History before the record's first day was copied** (decision 0047); the facts manifest holds 297 days (2026-03-07 to 2026-12-28, `factsManifestDays` in `record/views/manifest.json`). Export before any delete is still required for the families the record holds no note for (section 5).
4. **Some "world" rows are send guards or commitment state and stay:** `EMAILLOG#weekly#`, the `DRIFT#` emailed flag, `WEEKLY_BRIEF#` (feeds the Sunday email), PredictionLog `SEED#` (unrevealed secret), `Q#`, `SAMPLE#`, `SETTLE#`.

## 1. Reader and writer switches, live (read 2026-12-29)
Deployed names are the new ones (`newsIngest`, `newsAgent`, `newsDailyBrief`, `newsReadApi`).

| Switch (code that reads it) | Values | Live |
|---|---|---|
| `ENTRIES_SOURCE` (`newsStoryRecord` `src/store.js`) | `archive` (default), `inbox`, `compare` | `newsStoryRecord`: `inbox` |
| `FORECASTS_SOURCE` (same) | `log` (default), `inbox`, `compare` | `newsStoryRecord`: `inbox` |
| `QUESTIONS_SOURCE` (`backend/predictions/newsPredictionResolver/src/questions.js`) | `log` (default), `record`, ... | `newsPredictionResolver`: `record` |
| `ARCHIVE_READS` (shared `archiveReads.js`; `inbox` and `compare` need `ENTRIES_INBOX_PREFIX`, else it reads `ddb`) | `ddb` (default), `inbox`, `compare` | `inbox` on `newsAgent`, `newsThreadAnalysis`, `newsSystemsAnalysis`, `newsCountryIntelligence`, `newsDriftCorrector`; **`compare` on `newsWeeklyBrief`** |
| `FORKS_READS` (`newsAgent`, the 90-day forecast forks) | `ddb`, `inbox` | `newsAgent`: `inbox` (`FORECASTS_INBOX_PREFIX=record/`) |
| `NOTES_READS` (shared `noteReads.js`; any other value means `ddb`) | `ddb` (default), `notes`, `compare` | `notes` on `newsReadApi`, `newsBreakingAlert`, `newsDailyBrief`, `newsWeeklyBrief`, `newsCountryIntelligence`, `newsDriftCorrector`, `newsSystemsAnalysis`; not set to `notes` on `newsThreadAnalysis` |
| `RECORD_READS` (shared `recordReads.js`; `record` still falls back to DynamoDB when a view has no answer or is over 9 h old) | `ddb` (default), `record`, `compare` | `record` on `newsBoard`, `newsRecommend`, `newsPostLinkedin`, `newsDailyBrief`, `newsReadApi`, `newsBreakingAlert`; **`compare` on `newsEmailSender`** |
| `NOTES_PREFIX` (writers copy what they store into the record as notes) | `record/` live | `newsAgent`, `newsThreadAnalysis`, `newsSystemsAnalysis`, `newsCountryIntelligence`, `newsDriftCorrector`, `newsWeeklyBrief`, `newsDailyBrief`, `newsCountryFactsUpdater` |

`newsIngest` has no reader flag. It reads `archive#<day>` titles from NewsCache directly (`src/index.js`, for `continues_topic` and the followed-story list) and writes `staging` and `seen-today`.

Writers that still put to DynamoDB (grep of SDK calls on `main`):
- NewsCache: `newsIngest` (`staging`, `seen-today`); `newsAgent` (`latest`, `archive#DAY`, `today-archive`, the `staging` processed mark).
- SummarizeAndPredict: `newsAgent` (`TOPIC#` summary, cause chain and prediction rows; the `THREAD#/TOPICS` pointer; prunes `TOPIC#`), `newsThreadAnalysis` (`THREAD_ANALYSIS`, `THREAD_HISTORY#`), `newsCountryIntelligence` (`COUNTRY_INTELLIGENCE`, `HISTORY#`), `newsDriftCorrector` (`DRIFT#`, `DRIFTLOG#`), `newsSystemsAnalysis` (`SYSTEMS#`, `WEB#INDEX`, `THREAD#/WEB`), `newsCountryFactsUpdater` (`FACTS#`), `newsDailyBrief` (`DAILY_BRIEF#`), `newsWeeklyBrief` (`WEEKLY_BRIEF#`), `newsEmailSender` (the `EMAILLOG#` sent marker).
- PredictionLog: `newsAgent` (`PRED#` put and thread reconcile); `newsPredictionResolver` (`Q#`, `SEED#`, `SAMPLE#`, `SETTLE#`, which stay).
- `newsStoryRecord` touches no DynamoDB table with both sources on `inbox`; its table env vars serve only the non-default source values.

Compare results (CloudWatch, read 2026-12-29):
- `newsEmailSender` `[record-reads] email weekly_brief`: `equal` on every Sunday run from 2026-11-22 to 2026-12-27 (six in a row; the one `DIFFER, the record has no answer` was 2026-11-15, cause not investigated).
- `newsWeeklyBrief` `[archive-compare]`: `today-archive` is `DIFFER` on every run since 2026-12-13 (8, 13 and 10 topics on 12-13, 12-20 and 12-27; earlier runs showed `archivedAt` only, the cause of these is not checked); on 2026-12-20 `archive#2026-12-17` (38 entries) and `archive#2026-12-16` (12) also differ. Every other `archive#` day read `equal`.

## 2. Tables and families (what is left)
Other projects' tables (BestWaifuChatLogs, Currecy-past, Currency, Polybot*, ppa-*) are out of scope. Operational and user tables stay (decision 0003): `GlobalPerspectiveBreakingAlerts`, `ClientErrors`, `UserTable`, `UserPrefs`, `SavedItems` (also boards), `Shares`, `ApiKeys`, `NewsProject-linkedin-posts` (social dedupe).

Key scan of 2026-12-29 (item counts: NewsCache 238, SummarizeAndPredict 6,307, PredictionLog 12,312):

| Table | Families now |
|---|---|
| NewsCache | `archive#DAY` 234 (2026-03-07 to 2026-12-29), `staging`, `latest`, `today-archive`, `seen-today` |
| SummarizeAndPredict | `COUNTRY#` `HISTORY#` 1,789, `DRIFT#` 309, `DRIFTLOG#` 283, `COUNTRY_INTELLIGENCE` 56; `THREAD#` `TOPICS` 1,051, `THREAD_HISTORY#` 888, `THREAD_ANALYSIS` 521, `DRIFT#` 410, `DRIFTLOG#` 410, `WEB` 262; `DAILY_BRIEF#` 190; `FACTS#` 40; `TOPIC#` 29; `SYSTEMS#` 26; `WEEKLY_BRIEF#` 23; `EMAILLOG#` 19; `WEB#INDEX` 1 |
| GlobalPerspectivePredictionLog | `PRED#` 7,645, `Q#` 4,523, `SETTLE#` 90, `SEED#` 42, `SAMPLE#` 12 |

The old economy rows (`ECON#`, `PAIR#`, `WEEKLY_MARKETS#`) are gone (none in the scan).

## 3. NewsCache: blockers
- Done: `newsAgent` and the four daily analysis Lambdas read archive days from `record/inbox/entries/` (`ARCHIVE_READS=inbox`); `newsStoryRecord` builds entries from the inbox. The agent still writes `archive#` and `today-archive`.
- `newsWeeklyBrief` is still `compare` (section 1).
- `newsIngest` reads `archive#` titles directly, with no switch and no record path (decision 0063's followed-story list depends on it).
- `staging` and `seen-today` are the handoff between `newsIngest` and `newsAgent` (and `newsHealth`'s heal pass reads `staging`): needs a design decision before NewsCache can go.
- `latest` and `today-archive` are still read by `newsPostLinkedin`, `newsBreakingAlert`, `newsRecommend`, `newsDailyBrief` and the read API behind `RECORD_READS`; with `record` they read the views and fall back to DynamoDB, so they are not DynamoDB-free until the fallback is removed.
- Read API actions `topics`, `today`, `archive_range`, `narrative_thread` and `summary` / `prediction` / `trace_cause` answer from NewsCache and the `TOPIC#` rows only (`readTopicsCache`, `readTodayArchive`, `readArchiveRange`, `readNarrativeThread`, `readSummaryPredictionCache` in `backend/read-api/newsSensitiveData/src/index.js`); `rss` has a record path. The front Worker prerender is record-first and falls back to the actions `topics`, `daily_brief`, `latest_daily_brief`, `weekly_brief`. The frontend still calls the actions (`shared/api/restProxy.js`, `archiveRange.js`, `recordViews.js`, `contentService.js`, threads hooks); which calls are only fallbacks needs checking per call site.
- `newsFreshnessMonitor` probes `?action=topics` (the rule is ENABLED); its settle check reads `record/views/track-record.json` and `health/settle-tick.json` directly (no `SETTLE_SOURCE` switch).
- `newsSourceAudit` calls the read API proxy (`topics`, `summary`) to check source coverage.

## 4. SummarizeAndPredict and PredictionLog `PRED#`: blockers
SummarizeAndPredict:
- The writers read their own rows for refresh policy and merges (`newsThreadAnalysis`, `newsCountryIntelligence`, `newsDriftCorrector`, the `newsSystemsAnalysis` `SYSTEMS#` scan, the `newsCountryFactsUpdater` merge). Without the rows they regenerate everything (paid model calls).
- Read API actions with no record path: `daily_brief`, `latest_daily_brief`, `weekly_brief`, `systems_analysis` (`SYSTEMS#` has no note type), `web_index` (the record has `index/web.json`, which `newsBoard` reads). `thread_analysis`, `country_*`, `corrections_feed` and the previews read the notes behind `NOTES_READS=notes`.
- `newsWeeklyBrief` reads `WEB#INDEX` from `SummarizeAndPredict` alongside `ARCHIVE_READS=compare`.
- `newsEmailSender` (weekly email, rule ENABLED Sun 14:00Z) reads `WEEKLY_BRIEF#` and `EMAILLOG#weekly#` and is on `compare`; the sent marker stays in DynamoDB unless moved by a separate design.
- `newsCountryFactsUpdater` writes `country_facts` notes; its merge still reads `FACTS#`.
- The agent's `TOPIC#` cache and the `THREAD#/TOPICS` pointer.
- Note types in the record: `entry`, `story_analysis`, `drift`, `country`, `link`, `web`, `daily_brief`, `weekly_brief`, `country_facts`, `story_history` (`backend/record/schema/note.schema.json`). No note type: `TOPIC#`, `SYSTEMS#`, `EMAILLOG#`, the `THREAD#/TOPICS` pointer.

PredictionLog `PRED#`:
- Done: forecasts reach the record through `record/inbox/forecasts/`; `newsStoryRecord` `FORECASTS_SOURCE=inbox` (no table scan); `newsPredictionResolver` `QUESTIONS_SOURCE=record`; the agent reads its forecast forks from the inbox.
- Left: the agent's `PRED#` put and thread reconcile are still DynamoDB writes. The `PRED#` rows that no story places are kept whole under `record/legacy/predictions/` (decision 0047); the June-September rows are not migrated as facts (operator 2026-11-03) and go with the `PRED#` export at the end.
- `Q#`, `SEED#`, `SAMPLE#`, `SETTLE#` stay (resolver state, unrevealed seed).

## 5. Record coverage
`record/legacy/predictions/` exists; `record/shadow/` and `record/shadow-history/` still exist in the bucket (trial copies). Before any export or delete, re-measure per family: note count against row count (`backend/record/cli/compare-reads.mjs`, `check-eligible.mjs`). Not verified: entry-by-entry equality of facts and archive.

## 6. Order of work (each switch at zero differences; each delete after an S3 export, with an operator yes)
Done: the forecast inbox and scan removal; country facts notes; `newsBoard` on the record; `QUESTIONS_SOURCE=record`; the agent and four daily Lambdas on `ARCHIVE_READS=inbox`; `newsEmailSender` deployed in `compare`; history copy (0047); briefs in the record (0048).
- b. `newsEmailSender` `RECORD_READS=record`: the compare was `equal` six Sundays in a row (section 1); this is the next switch.
- d. `newsWeeklyBrief` `ARCHIVE_READS=inbox`: the `today-archive` and 2026-12-16/17 differences of section 1 need a cause before the switch. Give `newsIngest`'s `archive#` title read a record path.
- e. Record paths for the read API actions in sections 3 and 4; a design for `staging` / `seen-today`; the freshness monitor off `topics`; remove each frontend fallback after its matching step.
- f. Writers stop their DynamoDB puts (agent first, then the analysis Lambdas, briefs, facts).
- g. Export, then delete per family with an operator yes each, and the full rebuild test after each (decision 0037: delete the views in a copy, rebuild from facts, readings and notes). Order: derived and duplicate families first (`DRIFTLOG#`, `WEB`, `SYSTEMS#`, `TOPICS`), then thread and country families, then `PRED#`, then NewsCache last. `EMAILLOG#` and the PredictionLog commitment state stay unless moved to S3 by a separate design.

Renames still open (approved 2026-11-01), all schedule names still the old ones in AWS: `InvokeGoogleGemini` to `TriggerIngest`, `InvokeNewsAgent` to `TriggerAgent`, `countryIntelliegence` to `TriggerCountryIntelligence`, `Fact` to `TriggerCountryFacts`, `InvokeDev` to `TriggerDailyBrief`, `InvokeLinkedIn` to `TriggerPostLinkedin`, `TriggerDailyAnalysis` to `TriggerThreadAnalysis`. The env keys `GROK_*` / `XAI_*` keep their names (they hold the model setting and key). Do renames before or after a delete that touches the same code, never mid-switch.

## 7. What would break a user-facing send, billing, or user data
- Weekly email (rule ENABLED): `WEEKLY_BRIEF#` and `EMAILLOG#weekly#`; deleting either gives no mail or a duplicate.
- `newsBreakingAlert` (rule `TriggerBreakingAlert` DISABLED, `DRY_RUN=true`) reads thread analysis and country intelligence when run; the breaking and drift email rules are DISABLED but their code still reads `DRIFT#` and sets a sent flag.
- `newsDailyBrief` builds the daily brief; `newsPostLinkedin` posts externally; its dedupe rows live in `NewsProject-linkedin-posts` (leave).
- Billing and user tables are untouched by every step. IAM changes need a fresh yes.
