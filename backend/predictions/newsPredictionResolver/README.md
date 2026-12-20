# newsPredictionResolver

Daily prediction settle Lambda (methodology v1, forecast loop 0038). `tick` (default action, idempotent) commits seed hashes for the next two weeks, draws a seeded sample (K=22, rule `v1`) from every ended week's question-schema predictions, settles every due sampled question whose draft is waiting, then runs the nightly WATCH -> GATHER -> JUDGE -> RECORD pass for any open question branch, and writes a heartbeat. Other actions: `draw {weekId}`, `draft {limit}` (the same check pass on demand), `watch {limit}` (lists tonight's candidates, no model, no writes), `status` (read-only counts), `replay {items}` (drafter only, no writes), `correct {qid, verdict, reason, evidence?}` (operator dispute). `dryRun: true` = no LLM, no writes. Nothing waits for a human (decision 0034): a `yes`/`no`/`void` draft is written as the `Q#<qid>`/`VERDICT` row at once, for any question (`sampled` marks the weekly sample): `decidedAt`, `decidedBy` (model id), `confirmedBy: 'resolver'`, `draftSk`, `reason`, `evidence {eventId, quote, date}`, `voidReason` for void. An unclear draft (`not_yet`, `needs_human`) is not written; the third unclear draft (`MAX_UNCLEAR_DRAFTS`) made at or after due + 3 days and 5 days (`REDRAFT_AFTER_DAYS`) apart writes `void` with reason `unclear after 3 drafts`. The resolver does not write `record/facts/`; `newsStoryRecord` turns the inbox lines into verdict facts, and the weekly commit and draw lines (`record/inbox/draws/`, decision 0043) into `question_commit` / `question_draw` facts. A wrong verdict is corrected with `correct` (appends `VERDICT#<n>`, `confirmedBy: 'operator'`, `reason`; CLI `predictions/settle-correct.js --correct <qid> <yes|no|void> "<reason>"`); `newsStoryRecord` turns each revision into a verdict fact and the views take the highest. The drafter never sees a question's probability (`draft.js`).

Design of the loop this Lambda implements (watch, gather, judge, record): [ARCHITECTURE_FORECAST_LOOP.md](../../../project-docs/architecture/ARCHITECTURE_FORECAST_LOOP.md).

## Stages

```text
FORECAST LOOP  (nightly stages of newsPredictionResolver; draw and review live elsewhere)
|
+- 2 WATCH       nightly, no model                   [newsPredictionResolver]   src/watch.js
|  +- inputs : record/facts (yesterday's and today's entry facts), open question branches (forecast_drawn facts + Q# sampled rows)
|  +- rule   : candidates = open branches on stories with a new entry fact (yesterday or today)
|  |                       + open branches whose due date passed 3 days ago (GRACE_DAYS)
|  |           a moved story with no entry dated after the forecast's draw, and not yet past due + 3, is skipped (nothing to judge)
|  |           nothing else is checked; oldest due first; sampled questions first and never capped (operator decision 2026-11-04),
|  |           cap (MAX_RESOLVE_PER_RUN, default 60) on the others only; logged as sampled / others / overflow
|  +- model  : no
|  +- output : list of (branch, trigger)
|
+- 3 GATHER      no model, no network                [newsPredictionResolver]   src/gather.js, src/pick.js
|  +- inputs : candidate branch; record/facts days from the day before the draw to min(today, due + 3), read once each per run
|  +- rule   : two parts, both our own record (decision 0069):
|  |           (a) the forecast's own story's `entry` facts published at or AFTER the draw TIME and up to due + 3 days;
|  |           (b) the `article` facts of every feed that share words with the question and its story title (pick.js, no model),
|  |               ALL of them: the first page holds (a), the strongest 12 published since the draw and the strongest 4 from
|  |               before it (marked `before`); the rest follows on pages of 16 (`more`).
|  |           No entry of another story, no web search. A facts day that fails to read means the question is not judged tonight
|  +- coverage: also reads record/runs/DAY.json for every day from the draw day to the due day (once each per run); a day
|  |           without a Run of status ok|partial AND inputs.archiveDay AND inputs.rawDay present (missing, thin, started, failed,
|  |           no Run, or an unreadable Run) is a coverage gap, logged by day; so is a Run with inputs.lateWritten set (why
|  |           `stories written late`, decision 0061)
|  +- output : evidence bundle {entries: the first page, more: the further pages}, each page oldest first:
|  |           [{eventId, title, summary, date, at, url, picked?, before?}] (+ complete flag: every day read, story known;
|  |           + coverageGaps [{day, why}])
|
+- 4 JUDGE       boxed model                         [newsPredictionResolver]   src/draft.js, src/lib.js
|  +- inputs : branch event text + evidence bundle (never p)
|  +- rule   : yes = verbatim quote >= 12 chars found by code in the title/text of the item it cites (eventId), then a 2nd
|  |           independent pass (bundle in reverse order) also yes; never on an item marked `before`
|  |           no = only after due + 3 days, only on a complete bundle, only with NO coverage gap (else not_yet, reason
|  |           `coverage_gap`: our outage is not silence in the world), and only when EVERY page of the bundle was read and
|  |           each answered no (one call a page); recorded with reason `not_reported_by_due`;
|  |           void = only a VOID_REASONS entry; criterion_met_at_issue needs a verified quote and a 2nd agreeing pass, like
|  |           a yes; else not_yet (stays open)
|  |           record-gap void: latest draft `coverage_gap` with a complete bundle, made at or after due + 3 -> void `record gap` (below)
|  |           empty bundle (no entry since the draw, no matching article): not_yet before due + 3; after it a `no` made by
|  |           rule, no model call
|  +- model  : yes, one call per page plus a 2nd independent pass on yes / criterion_met_at_issue void
|
+- 5 RECORD      no model                            [newsPredictionResolver -> Q#/VERDICT -> newsStoryRecord -> verdict fact]
   +- rule   : put-once Q#<qid>/VERDICT for ANY judged question {verdict, decidedAt, decidedBy (model id), evidence {eventId,quote,date},
   |           reason, voidReason, sampled, draftSk}; corrections append VERDICT#n;
   |           the same verdict is appended as one line to S3 record/inbox/verdicts/YYYY-MM-DD.jsonl (shadow: record/shadow/inbox/verdicts/)
   |           for newsStoryRecord; the resolver never writes record/facts/
   +- draws  : the weekly seed commit and the weekly draw are appended as lines to record/inbox/draws/YYYY-MM-DD.jsonl (shadow: record/shadow/inbox/draws/)
   |           (decision 0043): newsStoryRecord turns them into question_commit / question_draw facts, the views derive each branch's scoring and state
   +- gap    : a `record gap` void also carries gapDays (the verdict row and the inbox line); newsStoryRecord copies them to the verdict fact
   +- output : the weekly sample (sampled:true) reaches the public track record through the record (draws and verdicts inboxes -> newsStoryRecord -> views/track-record.json); `predictions/track_record.json` is no longer refreshed
```

## Deployment
- Deployed name `newsPredictionResolver` · runtime `nodejs22.x` · group `predictions` (scripts/functions.json)
- Trigger: EventBridge rule `TriggerPredictionResolver` `cron(30 10 * * ? *)` (UTC, ENABLED), input `{"action":"tick"}`
- Deploy: `scripts/lambda.sh newsPredictionResolver diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). Zip does not ship node_modules.
- Env names: `PREDICTION_LOG_TABLE`, `WORLD_BUCKET`, `QUESTIONS_SOURCE` (`log` default | `record` | `compare`, decision 0052; live `record` since 2026-11-02 ~13:40Z; the 10:30Z compare had this week's eligible pool (W44) identical, 295 = 295, and its 16 differences in the full list were all questions drawn that day, before the nightly put them in the facts), `SETTLE_HEARTBEAT_KEY` (unset = no heartbeat), `DRAFT_MODEL`, `ANTHROPIC_API_KEY`, `GROK_API_URL`, `XAI_API_KEY`, `LLM_CONCURRENCY`, `MAX_RESOLVE_PER_RUN`; `BRAVE_SEARCH_API_KEY` is set but unused. Timeout 600 s, 1024 MB (bumped from 512 MB for the decision 0069 all-feeds article index).
- IAM inline policies (the heartbeat needs `s3:PutObject` on `record/views/health/settle-tick.json`, decision 0052): `ddb-predictionlog` (PredictionLog), `newsPredictionResolver-record` (GetObject `record/facts/*`; GetObject and PutObject `record/inbox/verdicts/*`, `record/inbox/draws/*` and the shadow prefixes) and `newsPredictionResolver-runs` (GetObject `record/runs/*`, ListBucket).

## Reads / writes
- S3 `WORLD_BUCKET`: reads `record/facts/<day>.jsonl` for the days from the day before the oldest open draw to today, bounded to each question's due + 3 (the story's entry facts, and the article facts of all feeds for the look of decision 0069) through `_shared/s3json.js`; read-only. The articles and their word index are held in memory for the run (about 40,000 articles on 2026-12-14; the function peaked at 382 to 398 MB of 512 MB before this, read 2026-12-15).
- DynamoDB `PREDICTION_LOG_TABLE` (default `GlobalPerspectivePredictionLog`): reads `PRED#` rows with `questionSchema` only when `QUESTIONS_SOURCE` is not `record` (live `record`: no `PRED#` read; below); writes `SEED#<week>`/`COMMIT|SECRET|REVEAL`, `SAMPLE#<week>`/`DRAW`, `Q#<qid>`/`SAMPLED|DRAFT#<iso>|VERDICT|VERDICT#<n>`, `SETTLE#<week>`/`TICK#<iso>`; reads the `Q#` rows. All writes are conditional put-once (immutable).
- External APIs: none for evidence (no web search); the model provider named by `DRAFT_MODEL` through the shared client `src/_shared/llm.js` (Anthropic Messages API for an `anthropic:` value, DeepSeek chat completions at `GROK_API_URL` for a bare name)

## Where the questions come from (`QUESTIONS_SOURCE`, decision 0052)
The weekly draw (the questions issued in the week that pass the 7-90 day lead rule) and the nightly watch (every question branch) find their questions through `src/questions.js`. `log` (code default): the `PRED#` Scans (`store.predRows`, `store.allQuestionPreds`). `record` (live): the `forecast_drawn` facts of `record/facts/DAY.jsonl` (the week's days and one more, 120 days for the watch), each turned back into the row fields by shared `questionPool.rowOfFact` and run through the same `lib.eligibleQuestions` and `watch.questionsFromPreds`; a week whose days do not all have a facts Run `ok` or `partial` is not drawn that night (reported in `errors`, tried again by the next tick). `compare`: both are read, the log is used, every difference is logged as `[questions-compare]` (warn when there is one). The pool and draw rules themselves are shared (`_shared/questionPool.js`, also used by the record's track-record view). `backend/record/cli/check-eligible.mjs` proves the two sources equal against the live log and the stored draws.

At the end of a non-dry `tick` the resolver also writes `{schemaVersion, at, committed, drawn, drafted, settled, errors}` to `SETTLE_HEARTBEAT_KEY` (`record/views/health/settle-tick.json`) for the freshness monitor; best-effort, off while the key is unset.

## Models
- `DRAFT_MODEL` (the only model env this Lambda reads; there is no `GROK_MODEL` step) runs the settle-draft call. Live since 2026-11-16: Claude Sonnet 5.5 (decision 0060: Haiku wrote `yes` where its own reason said the criterion was not shown, in 2 of 3 yes cases, and a wrong `yes` goes into the public record; five test cases only). Code default `deepseek-v4-pro`. `anthropic:` values use `ANTHROPIC_API_KEY`; a bare name uses DeepSeek (`GROK_API_URL`, `XAI_API_KEY`). `json: true`, `maxTokens` 500, thinking off. Concurrency `LLM_CONCURRENCY` (3), candidate cap `MAX_RESOLVE_PER_RUN` (code default 60; live 40, read 2026-12-06). The required key follows the `DRAFT_MODEL` prefix via `providerKey()` (`ANTHROPIC_API_KEY` for `anthropic:`, `XAI_API_KEY` only for DeepSeek); the code throws `LLM key (<keyVar>) is not configured` when unset. Live ticks on Claude run daily (log read 2026-12-06: the 2026-12-05 10:30 UTC tick drafted 42 and settled 30 of 1720 candidates). `scripts/claude-compare.js` is the one-off offline model comparison behind that choice (2026-11-16); it writes nothing to AWS.

## Gotchas
- A missing seed secret or a commit-hash mismatch blocks that week's draw; a new seed is never invented.
- A question is checked once a day at most; an age-only candidate waits 5 days; three counted unclear drafts make it void. The first correction of a settled question is `VERDICT#2` (the original `VERDICT` counts as 1).
- Settle rows carry no `methodologyVersion`, so legacy aggregators ignore them.
- The ISO-week helpers (`weekOf`, `weekStart` in `src/lib.js`) lost the snapshot job's copy: it was removed with that Lambda and the proxy's (`isoWeekOfDay`) with the removed actions, both on 2026-11-01, and `test/weeksParity.test.js` went with them.

## Source field contract

New `Q#/SAMPLED` rows copy `threadId` from their PRED row (null for older rows without it). The sampled question carries no probability.

## Rules in code (where decision 0038 is silent)
- One path for all: the Monday-only draft pass is gone. `tick` runs WATCH -> RECORD every night; `draft` and `watch` (read-only) are the same pass on demand. A sampled question is just a flagged candidate (`sampled:true` on its verdict row); a SAMPLED row also feeds the pass when its PRED row is missing.
- Own-record evidence (operator decision 2026-10-22, widened by decision 0069): the evidence is the forecast's own story's `entry` facts published at or after the draw time (the PRED issue time; the draw day counts) and up to due + 3 days, and the `article` facts of every feed that share words with the question. No web search, no Brave, no page fetching, no entry of another story. `BRAVE_SEARCH_API_KEY` is no longer read; the live env still carries it and the operator can remove it.
- The look at all feeds (`src/pick.js`, decision 0069): no model. The words of the question and its story title are weighted by how rare each is in the saved articles; an article is picked when it shares at least 2 of them and 25% of their weight. No candidate is cut: the first page holds the story's own entries (all of them, never counted), the strongest 12 articles published since the draw and the strongest 4 from the day before the draw up to the draw time; every other candidate follows on pages of 16 (`bundle.more`). One report is one item: an article published since the draw that is a source of one of the story's entries (the same address) is not shown again, its title and text are shown under the entry (each unless the entry shows it already); a source published before the draw stays its own item. The copies of one wire story in other feeds (the same title from another feed within 48 hours) are placed last, never dropped, because each feed writes its own text. The judge sees a picked article as `[feed article]` with its feed snippet as text, and one from before the draw also as `[before issue]`: code refuses a `yes` that cites it, it can only support `void criterion_met_at_issue` (which needs a verified quote and a second agreeing pass). An article without a publish time counts from the start of its day. The story's own entries from before the draw are not shown at all: an entry's stored time is its earliest source's, its title is written later. A picked article never makes a WATCH candidate; the bundle is built for tonight's candidates only. A `yes` on a picked article keeps the article's address in `evidence.url`.
- Evidence also includes operator-assigned recovered `article` facts (threadId null, placed by `assignment` facts; latest `at` wins, ties operator > review > ingest, same rule as the views), entries moved by a reassignment, and the entries of stories merged into the question's story (`story_merged`, a later `story_split` cancels). Assignments and merges can sit on any later day, so GATHER reads every facts day from the earliest open window start to today (one GET per day). The judge sees a recovered article as `[recovered headline, no text]`; a `yes` quote may come from its title, and a recovered day still has no archive Run, so the coverage guard keeps a `no` impossible over it.
- A `no` is judged on a complete bundle only (every facts day in the window read, story identified by `threadId`); a sampled row without `threadId` can never be a `no`. A question with an empty bundle (no entry of the story since the draw and no matching article of any feed) is `not_yet` until due + 3, then a `no` made by rule (`decidedBy: rule:no_entry_no_article`, no model call; rows written before decision 0069 carry `rule:no_entries_after_draw`, which had no look at the articles). The draw time is the PRED issue time; the second pass shows the same page in reverse order; the judge cites an entry by `eventId`.
- Every page before a `no` (`src/draft.js`, decision 0069 item 11): the judge answers one page at a time (the prompt says "part k of n", and never that the items are all the record holds). The next page is read as long as the answer is `no`, or a `no` that only a coverage gap blocks; a `no` and the record-gap void need that answer to every page. A `yes` or a void ends the reading and is checked on its page (quote, second pass); any other answer ends it and the question stays open. Before due + 3 only the first page is read. The DRAFT row carries `nEntries`, `nPicked`, `eventIds` (what was shown) and `nUnread` (candidates not shown; 0 on every `no`). When the run is out of time between two pages no DRAFT row is written (`skippedForTime`) and the question is read again the next night.
- Coverage guard: a `no`, rule-made or by the model, is allowed only if every day from the draw day to the due day has `record/runs/DAY.json` with `status` ok or partial, `inputs.archiveDay` `present` and `inputs.rawDay` `present` (the day's articles were saved; decision 0069), and no `inputs.lateWritten` (stories written after their slot may support a `yes` but cannot prove silence, decision 0061). Otherwise the draft is `not_yet` with `reason: 'coverage_gap'` and `gapDays`, and the gap days are logged (`coverage_gap` line, `out.coverageGaps`). An unreadable Run (for example no IAM grant) counts as a gap, so nothing is lost by the missing grant but no `no` can be made until it exists. A `yes` is unaffected (it needs a verified quote). A `coverage_gap` draft is not an unclear draft: it never counts toward the unclear-after-3 void. Record-gap void (operator decision 2026-11-04): when the latest draft is `not_yet` with reason `coverage_gap` and `bundleComplete` (the judge found no `yes`, every facts day was read, and the only thing blocking a `no` is a hole in our own `record/runs`), made at or after due + `GRACE_DAYS`, `settleQuestion` writes `void` with `voidReason` and `reason` `record gap` and `gapDays`. It applies on the first such draft (no spacing, no repeat), so the queue drains; it applies to any question, sampled or not. The gap is never treated as `no`. A gap draft written before this rule has no `bundleComplete` and is left open until the next check. Sampled-first (same date): `selectCandidates` keeps every due or moved sampled candidate (oldest first) ahead of the others and the cap `MAX_RESOLVE_PER_RUN` bounds only the others; the redraft spacing rule is unchanged for both. The window ends at the due day (not due + 3) by the lane brief.
- `issued_before_method` is not added to `VOID_REASONS`: the brief says "void only with VOID_REASONS" and nothing in the nightly path assigns it.
- Void after unclear drafts: only drafts made at or after due + 3 days, at least 5 days apart, count toward `MAX_UNCLEAR_DRAFTS` (3). Without this, a story that moves nightly would void a question in three days.
- A question is checked at most once per UTC day; an age-only candidate waits 5 days (`REDRAFT_AFTER_DAYS`) between checks, a moved one does not.
- `decidedBy` on the verdict row is the model id; `confirmedBy: 'resolver'`. Evidence is `{eventId, quote, date}`. `correct` accepts any question that has Q# rows.
- Cap: `MAX_RESOLVE_PER_RUN` (env, default 60) is the candidate cap per run; checks stop starting after 7 minutes.
- Inbox line: every final verdict and operator correction is also appended to `record/inbox/verdicts/<decision day UTC>.jsonl` via `_shared/s3json.js` appendLines: {schemaVersion:1, qid, threadId, forkId, branchId, result, voidReason, decidedAt, decidedBy, evidence, reason, revision, sourceKey `inbox:verdicts/DATE#n`}. forkId/branchId follow derive.js (`<PRED pk>/<issue day>[/<trigger id>]`). One nightly writer, so no cross-run If-Match protocol; within a run the appends are serialised and a repeated qid+revision is skipped. `shadow:true` in the event writes under `record/shadow/inbox/verdicts/` (Q# rows are still written); `dryRun` writes nothing. A failed append is reported in `errors`; the Q# row is stored and the line must be re-sent by hand.
- Draws inbox line (0043): `ensureCommits` appends `{schemaVersion:1, type:'commit', weekId, weekStart, weekEnd, commitHash, rule, committedAt, sourceKey}` when it writes a `SEED#<week>/COMMIT` row, and `drawWeek` appends `{type:'draw', weekId, rule, K, eligible, clusters, seedHex, picked:[{qid, hash, clusterKey}], drawnAt, sourceKey}` when it writes `SAMPLE#<week>/DRAW` (the pool stays in the table). Same file rules as the verdict inbox: day = `committedAt` / `drawnAt` UTC, shadow prefix with `shadow:true`, nothing on `dryRun`, a repeated type + weekId is skipped, failures go to `errors`. History is backfilled with `backend/record/cli/backfill-question-draws.mjs`.
- Sample window: due 7 to 90 days out (`LEAD_MIN` 7, `LEAD_MAX` 90, decision 0038). Weeks already drawn are unchanged.
- An unreadable `record/facts` is reported in `errors` and the pass continues on the age rule alone.

## Judge benchmark
Any change to the judge model, prompt or rules must pass the judge benchmark described in `project-docs/architecture/ARCHITECTURE_FORECAST_LOOP.md` (Verification, Judge benchmark) before deploy. `predictions/score-gap-benchmark.mjs` scores resolver verdicts against a benchmark answer key; no runner exists under `bench/` yet.

`test/fixtures/judgeCases.json` holds real questions the judge got wrong, each with the items it was shown and the verdict those items support, in the shape of the `replay` action (first case: a date inside a named period, qid `1663c3b79af0be700855`). `test/judge-cases.test.js` checks the prompt text and the code rules on them without a model; the model's own reading is checked by sending the items to `replay` (model calls, no writes).

`scripts/no-verdict-proof.js DIR` reads a local copy of `record/facts` and `record/runs`, rebuilds the evidence bundle of every question whose first verdict was `no` with this Lambda's own `gather.js`, and prints what the judge would be shown (`--prompt` the whole prompt, `--replay` the questions as `replay` items). No model, no writes.

## Invariants and limits
- Timestamp boundary rules: a question with only a draw date (`YYYY-MM-DD`) is treated as drawn at `23:59:59Z` (nothing on the draw day counts as after it), and a fact with `precision: 'day'` counts from `00:00:00Z` (never "after the draw" on the draw day).
- LLM errors and cut-off answers (`failIfCutOff` -> `needs_human` with `'llm error'` note) never count as unclear drafts toward the 3-draft void.
- Feed-article matching uses distinct lowercased words `>= 3` chars (accents/possessives/stop-words stripped, plural-only stemming on words `> 4` chars); query words absent from all saved articles are excluded from the weight denominator.
- Weekly draw reads `record/facts/` one day past Sunday because a forecast drawn at `23:59:59` can land on the next day's fact file.

## Tests
- `cd backend/predictions/newsPredictionResolver/src && npm test` (`node --test ../test/*.test.js`, offline; also loads `predictions/settle-correct.js`). The store-interface test skips without the AWS SDK on NODE_PATH.
