# newsRecordReview

The weekly review. For the ISO week that ended, every active story gets one boxed model call; the answer is checked in code; accepted items become readings with hindsight. Output: `record/readings/YYYY-Www.jsonl`, the Run `record/runs/review-YYYY-Www.json`, and accepted auto-merges in `record/inbox/merges/YYYY-MM-DD.jsonl`. The review is the only writer of those keys. It never writes facts or views (`newsStoryRecord` builds the views from readings) and never touches DynamoDB. Design: decision 0039 (written from the operator-approved step 3 spec, 2026-10-22). Status: live since 2026-10-31. Rule `TriggerRecordReview` cron(0 1 ? * MON *) ENABLED with payload `{"shadow":false}`; env `REVIEW_CONCURRENCY` 12, `REVIEW_MODEL` `anthropic:claude-sonnet-5-5` (read 2026-12-06). The prompt in this repo and in the live Runs is `review-7` (`src/prompt.js`; adds the story `name`, decision 0065). Live Runs (read 2026-12-06): 2026-W47 `ok` (488 of 1,059 active stories read, 2 min), 2026-W48 `ok` (285 of 1,155 read, 68 s); 2026-W46 `failed` (all 324 calls failed on `deepseek-flash`, review-5, before the move to Claude; no readings that week). The golden-week table (fixture README) stops at `review-6`; `review-7` has no scored run there.

## The loop

The six-stage loop (select, assemble, read, check, write, build) is drawn in [ARCHITECTURE_WEEKLY_REVIEW.md](../../../project-docs/architecture/ARCHITECTURE_WEEKLY_REVIEW.md) §2. "What a run does" below is this Lambda's own detail.

## What a run does

1. Writes `runs/review-WEEK.json` with `status:"started"`. A Run still at `started` means the invocation stopped before it wrote the final Run; nothing reads that state automatically.
2. Select: reads `views/manifest.json` (its `factsThrough` must reach the week's Sunday, else the run fails) and `views/index/active.json`; reads every facts day in `facts/manifest.json` up to that Sunday once; reads the operator aliases (missing = empty) and the readings of the 8 weeks before. Skips a story with no `entry` or `verdict` fact newer than its last reading's `covers.to` (reason `no_new_fact`, listed in the Run).
3. Assemble: per story, entries (newest 60, `entriesOmitted` says how many were cut), forks (newest 10) with each branch's verdict (legacy `issued_before_method` voids dropped), corrections, merges, the story's latest earlier readings, the operator aliases that touch its actors, and up to 5 neighbouring stories (specific shared actor or country, within 14 days) with their 3 newest entries, so a link or merge can cite both sides.
4. Read: one call per story through shared `llm.js` (model `REVIEW_MODEL`, live `anthropic:claude-sonnet-5-5`, `json:true`, `maxTokens` 6000, `REVIEW_CONCURRENCY` in flight; temperature 0 is sent only to DeepSeek). `src/prompt.js` holds the prompt and `PROMPT_VERSION`; the answer shape is `schema/model-output.schema.json`. A failed call or a non-JSON answer fails that story only (recorded; its old readings stay).
5. Check (`src/check.js`), then write: the week's file is rewritten whole (other stories' stored lines kept, the stories read this run replaced), then the inbox, then the Run (`ok`, `partial` or `failed`). The handler throws when the Run is not `ok`, so the schedule's Errors metric moves.

| Check | Rejects with |
|---|---|
| no cites / an eventId not in the bundle | `no_citation` / `unknown_eventId` |
| link or merge not citing both stories, or an unknown other story | `cites_not_from_both` / `unknown_story` |
| link (and only `link`) the model rates `low` confidence | `low_confidence` |
| chapter citing no dated fact (its span comes from the cited facts) | `no_dated_citation` |
| alias without a Q-number, with an actor not in the bundle, conflicting with the operator file, or already in it | `alias_no_wikidata`, `alias_unknown_actor`, `alias_conflicts_operator`, `alias_in_operator_file` |
| assignment proposal: entry neither shown in this story nor a cited neighbour entry, a target that is not an active story (or `new`), or the entry's own story | `entry_not_in_scope`, `unknown_story`, `already_assigned` (and `unknown_eventId` for any cite the model was not shown) |
| wrong shape or length (line 200, chapter summary 300, mechanism 200), repeat of the same item, over the per-story cap | `bad_shape`, `duplicate`, `over_cap` |

Merge rule (the 5% rule of 0037): a `merge_proposal` is always a reading (a failed auto-merge check still stays as a `merge_proposal` reading); it also goes to the inbox only if the two stories share a specific actor (fewer than 5% of active stories carry it) and a country, their last entries are within 14 days, the reading cites both stories, and confidence is `high`. The older story (earlier `born`) survives. One inbox line per pair and per `from` story.

Assignment proposals (0040 rule 3, operator answer 6: proposals only): reading subtype `assignment`, payload `{entryId, threadId, why}` where `threadId` is an active story or `new`; key = `entryId`; cap 5 per story. They are written to the readings file and nothing else: no inbox line, no fact, no view change. The operator applies one by writing a line `{entryId, threadId, by:'operator', at, reason}` to `record/inbox/assignments/DAY.jsonl`, which `newsStoryRecord` turns into an `assignment` fact. Recovered article headlines placed on a story are bundle items marked `kind:"article"`, citable, no detail. The prompt also forbids clauses about what is missing and naming the bundle (`review-6`).

Story name (decision 0065, `review-7`): reading subtype `name`, payload `{text}`, key empty, one per story. The model gives it in the same call as the line, or null when the current name still fits. The bundle carries that current name as `name`, read from the story's `index/active.json` row (the builder's stamp, so it is there however old the reading is; the 8-week lookback of `previousReadings` does not limit it). A null answer writes nothing and the old reading stands, so a story keeps its name across weeks, with or without new facts. The check keeps it only if the text is non-empty, at most 8 words and 80 characters, cites this story's own eventIds, and is not a copy of a headline the model was shown (the row title or any bundle entry title, compared lower-case with punctuation removed): a copied headline adds nothing, because pages show the headline until a name exists. A rejected name is no name (`name_is_headline` or `bad_shape` in the Run); nothing replaces it. `newsStoryRecord` stamps it as `name`.

Reading: `{schemaVersion, readingId, week, threadId, subtype, payload, cites, covers:{from,to}, supersedes, run, model, promptVersion, confidence}` ([schema](schema/reading.schema.json)). `readingId = sha1(week + threadId + subtype + key)` with key = chapter `from`, `branchId`, `otherThreadId`, alias `canonical`, empty for a line or a name. `supersedes` is the `readingId` of the newest earlier-week reading of the same story, subtype and key, else null. `covers` is the first fact date of the bundle to the week's Sunday.

## Event

| Field | Meaning |
|---|---|
| `week` | `YYYY-Www`; default the ISO week that ended before now |
| `threadIds` | read only these stories (the skip rule still applies) |
| `shadow` | default `true`: every key moves under `record/shadow/` (views, facts, operator file, readings, runs, inbox); `false` is live |
| `dryRun` | select and assemble only: no model call, no write; returns the stories and each bundle's size |

## Environment

`WORLD_BUCKET`, `REVIEW_MODEL` (a model id; the `anthropic:` prefix picks Anthropic, a bare name such as `deepseek-flash` picks DeepSeek), optional `REVIEW_CONCURRENCY` (model calls in flight, default 6), and the shared llm.js keys: `ANTHROPIC_API_KEY` for Anthropic, `GROK_API_URL` and `XAI_API_KEY` for DeepSeek. The runtime supplies AWS SDK v3; the committed `src/_shared` symlink supplies shared code. The handler (`src/index.js`, `SPARE_MS`) stops starting stories when under 60 s of Lambda time remain and records them as `timeout` failures; `src/runtime.js` only passes in the Lambda's remaining time.

## Choices

- Default week is the ISO week that ended before now. The schedule is Monday 01:00 UTC so that is the week that just ended (coordinator, 2026-10-22: the Friday slot in the first spec read the previous week).
- Readings of earlier weeks are found by reading the 8 previous weekly files (there is no listing and no readings manifest). A thing last read more than 8 weeks ago has no `supersedes` link.
- A story skipped for no new fact keeps its older readings; a re-run of a week replaces only the stories it read. `covers.to` is the week's Sunday, and "since the last reading" means entry or verdict facts dated after that Sunday.
- The skip rule counts `entry` and `verdict` facts only; a verdict on a branch is the exception to "no new fact" and always brings a story back.
- Assignment: the model sees this story's newest 60 entries and each neighbour's 3 newest; an entry outside those is out of scope even when it exists. A neighbour's entry must also appear in `cites`. `new` is accepted as a target without a thread id; applying it needs the operator to pick one.
- Alias readings that fail the rule (no Q-number, conflict) are not written as readings; they appear as rejections in the Run, which is where the operator sees the proposals.
- The merge rule's country condition is any shared country (not 5%-specific): the specific actor carries the specificity.
- Links and merges: the prompt shows the model up to 5 neighbours (cheap, no extra reads); the check accepts any active story the model cites correctly, and assembles that story's citable ids from the facts already in memory.
- No branch status from the model (0039 amendment 2026-10-31): a branch's status is its verdict fact, else open/past due from its `due` date, derived where it is shown (`shared/lib/branchWording.js`). Forecasts stay in the bundle as context; a verdict may be cited.
- Chapter dates are not the model's: `from`/`to` are the first and last date of the facts the chapter cites, so `from` (the chapter key) is stable across weeks.
- Bad answers are not re-asked: one call per story per week. `dryRun` makes no model call.
- Shadow mode reads and writes under `record/shadow/` only, including `operator/aliases.json`, so a shadow run needs a shadow copy of the views and facts.

## Deployment

- Deployed name `newsRecordReview`, dir `backend/record/newsRecordReview`, group `record` (`scripts/functions.json`); runtime `nodejs22.x`, timeout 900 s, memory 1024 MB. Deploy with `scripts/lambda.sh` (diff first).
- Schedule: EventBridge rule `TriggerRecordReview`, Monday 01:00 UTC, `cron(0 1 ? * MON *)` (the default week is the one that just ended), input `{"shadow":false}`, ENABLED.
- Role and IAM: `S3 GetObject record/*`; `PutObject` on `record/readings/*`, `record/runs/review-*`, `record/inbox/merges/*` and their `record/shadow/` equivalents. No DynamoDB.
- Model: `REVIEW_MODEL` is Claude Sonnet 5.5 since 2026-11-16 (decision 0060). In the test Haiku wrote "pending / not yet recorded" clauses in 7 of 25 lines against the review's rule and copied 2 details from forecast text; Sonnet had 2 of 25 and no invented fact. The golden week on Sonnet with `review-6` (3 runs) passed every gate (table in `fixtures/golden-week/README.md`). Live Monday runs on Claude since 2026-11-23 (about 490 calls at 12 in flight took 2 minutes). Back to DeepSeek is one env value (decisions 0056, 0060), and DeepSeek needs credit first.
- Env: `REVIEW_MODEL`, `WORLD_BUCKET`, `ANTHROPIC_API_KEY`, `GROK_API_URL` and `XAI_API_KEY` (DeepSeek, kept for a fallback), and `REVIEW_CONCURRENCY` (set live; the code default is 6). The provider and model are the live env value, not the variable names.
- Watch the first full Run's `notReached` after a change: a re-run of the same week re-reads every story (only earlier weeks' readings count for the skip rule), so raise `REVIEW_CONCURRENCY` or split by `threadIds` if it times out.
- Golden week: `node scripts/golden-week.js capture|real|replay DIR` runs this handler on the frozen fixture in memory; results under `fixtures/golden-week/runs/` (see its README). `scripts/golden-week-claude.js haiku|sonnet` runs the same fixture on Claude with a per-call log (the 2026-11-16 comparison; it reads the Anthropic key from a file in the home directory).

## Invariants and limits
- `low` confidence rejects `link` readings only; a `merge_proposal` failing auto-merge rules remains a `merge_proposal` reading; a same-week rerun replaces stored lines only for the stories it read.
- A cut-off answer (`failIfCutOff`) fails that story (preserving earlier readings) rather than counting as "no readings".
- Placed recovered articles in bundles have titles trimmed to `200` chars and cannot be targets of `assignment` proposals (only `entry` facts can).

## Tests

```sh
FRONTEND_NODE_MODULES=<main checkout>/global-perspectives-starter/frontend/node_modules node --test backend/record/newsRecordReview/test/*.test.js
node scripts/check-shared-sync.mjs
node quality/check_docs.mjs
```

Tests are offline: a fake ETag-aware S3, a stub `chat`, a tiny record for 2026-W42. `FRONTEND_NODE_MODULES` is needed only for the schema tests (the frontend's Ajv).
