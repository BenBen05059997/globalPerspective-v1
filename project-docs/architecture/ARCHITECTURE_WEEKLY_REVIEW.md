# The weekly review

Status: design adopted by the operator 2026-10-22; live since 2026-10-31. Code in `backend/record/newsRecordReview`. Decision: [0039](../decisions/0039-weekly-review.md). Place in the system: [ARCHITECTURE_TIMELINE.md](ARCHITECTURE_TIMELINE.md). Code and live AWS stay the truth: deployed state, the rule's state and run results are read from AWS (`aws events list-rules`, `record/runs/review-YYYY-Www.json`).

## 1. Why
Facts say what happened each day. They do not say what a story means, which chapter it is in, whether a forecast branch fired, or which stories drive each other. That needs hindsight, so it runs once a week: one model call per active story reads the story's facts and its own earlier readings and writes readings. Every reading cites facts; code rejects what it cannot check. Readings are append-only and a rerun supersedes.

## 2. The loop
```text
WEEKLY REVIEW LOOP  (Monday 01:00 UTC, after the ISO week ends · one call per active story · decision 0039)
|
+- 1 SELECT     no model            [newsRecordReview]
|  +- inputs : record/views/index/active.json, record/views/manifest.json (must be built for the week's last day)
|  +- rule   : active stories only; skip a story with no new fact since its last reading unless a branch got a verdict;
|  |           facts are placed as the views place them (shared placement.js): latest assignment, merged stories folded into the survivor
|  +- output : the week's story list
|
+- 2 ASSEMBLE   no model            [newsRecordReview]
|  +- inputs : the story's facts (record/facts, all days of the story, entries capped at the newest 60), its last readings
|  |           (record/readings), verdict facts, the operator alias file; placed recovered articles are headline-only items (prompt review-5)
|  +- output : one bundle per story; every fact carries its eventId so the model can cite it
|
+- 3 READ       model, boxed        [newsRecordReview]
|  +- rule   : returns JSON only: line, name, chapters (title, summary, cites; no dates), links, merge proposal, alias proposals
|  |           assignment proposals: an entry that does not belong to the story, with the story it belongs to (or new); a flag only
|  |           every item cites >= 1 eventId from THIS bundle (links: >= 1 from each story); no citation -> item rejected
|  +- model  : model from env `REVIEW_MODEL` (`anthropic:claude-sonnet-5-5` since 2026-11-16, [0060](../decisions/0060-claude-models-by-job-measured.md)); a stub model in tests and in the golden-week run
|
+- 4 CHECK      no model            [newsRecordReview]
|  +- rule   : citations exist and belong to the story (or both stories for a link); a chapter's from/to = the dates of its cited facts;
|  |           merge auto-allowed only under the merge rule below;
|  |           assignment: entry of this story, or a cited neighbour entry; target an active story or new; written as a reading, never applied
|  +- output : accepted readings, rejected items with reason (kept in the review Run)
|
+- 5 WRITE      no model            [newsRecordReview -> record/readings/ ; merges -> record/inbox/merges/]
|  +- record/readings/YYYY-Www.jsonl   one line per accepted reading (append-only per week; a re-run supersedes)
|  +- record/runs/review-YYYY-Www.json  started -> ok | partial | failed, counts, rejections
|  +- record/inbox/merges/YYYY-MM-DD.jsonl  accepted auto-merges, for newsStoryRecord to turn into story_merged facts
|
+- 6 BUILD      no model            [newsStoryRecord, nightly]
|  +- reads readings + inbox merges + operator aliases; fills line, name, chapters, confirmedLinks in the views;
|  |   applies story_merged / story_split; applies aliases to actorIds in views only (facts never rewritten)
|
+- LOOP BACK : new entries all week -> nightly facts and views -> Monday review reads them with hindsight -> views show it
```

## 3. Stages in detail
1. Select. Reads the active index (any fact in 60 days) and the views manifest. If `factsThrough` in the manifest is before the week's last day, the run is `failed` and writes nothing. A story with no new fact since its last reading is skipped, unless a branch received a verdict that week.
2. Assemble. Facts for the story across all its days, entries capped at the newest 60 (`ENTRY_CAP`) and forks at the newest 10; the story's previous readings (the last 8 weekly files); verdict facts; the alias file; up to 5 neighbouring stories, each with 3 entry titles, for links and merges. Each fact is shown with its `eventId`. No other input: no raw tables, no DynamoDB, no search.
3. Read. One call, JSON only. The model proposes:
   - `line`: one sentence, at most 200 characters;
   - `name` (prompt review-7, decision [0065](../decisions/0065-story-name-from-the-weekly-review.md)): a short label for the whole story, at most 8 words and 80 characters, citing the entries it covers; the model sees the story's current name and answers null while it still fits;
   - `chapter`s: {title, summary at most 300, cites}; the code sets from/to from the cited facts;
   - `link`s: {otherThreadId, mechanism at most 200, direction drives|driven_by|shared_cause};
   - `merge_proposal`: {otherThreadId, why};
   - `alias`: {variants, canonical, wikidataId};
   - `assignment`: {entryId, threadId, why}, an entry that belongs to another story (a proposal only).
   Model: from env `REVIEW_MODEL` (`anthropic:claude-sonnet-5-5` since 2026-11-16, decision [0060](../decisions/0060-claude-models-by-job-measured.md), after a Haiku-versus-Sonnet golden-week run: Haiku broke the no-pending-clause rule in 7 of 25 lines, Sonnet in 2 of 25; `deepseek-flash` from 2026-11-04, [0056](../decisions/0056-models-by-measured-quality.md), before; the Run of 2026-W46 (2026-11-16) used `deepseek-flash` and ended `failed` with LLM 402, insufficient balance, which is why the model moved), through the shared `llm.js`, prompt version `review-7` (`PROMPT_VERSION` in `src/prompt.js`, live since 2026-11-19), `MAX_TOKENS` 6000 (Sonnet used at most 1,242 output tokens a call).
4. Check. Pure code. An item is rejected, with a reason kept in the Run, when it has no citation; a cited `eventId` is not in the bundle (a link needs one from each story); a chapter cites no dated fact; its shape or length is wrong; or a `link` has `confidence: low`. A merge proposal that fails the auto-merge rule below stays as a `merge_proposal` reading instead of writing to the merge inbox. A `name` is also rejected when it is empty, over 8 words or 80 characters, or the same as the story's title or any headline the model was shown (lower case, punctuation removed); a rejected name is no name, and nothing replaces it. Branch status is not a reading: a branch's status is its verdict fact, else open or past due by its `due` date, derived where it is shown.
5. Write. Accepted readings are written to the week file; the review Run records counts and rejections; accepted auto-merges go to the inbox. A rerun for the same week replaces that story's lines in the week file while setting `supersedes` to the earlier `readingId`.
6. Build. Not the review's job: `newsStoryRecord` rebuilds all views (nightly and at each refresh) and reads readings, inbox merges, `story_split` facts and the alias file.

Merge rule (auto-merge only if all hold): the two stories share a specific actor (the 5% rule of 0037) and a country; their entries are within 14 days; the reading cites entries from both; confidence is high. The older story survives. Otherwise the reading stays a `merge_proposal`, shown to the operator and not applied.

Concurrency: calls run in parallel up to `REVIEW_CONCURRENCY` (live 12; the code default is 6). A story not reached before the Lambda's time runs out is counted as `notReached` in the Run and picked up by a rerun.

## 4. Objects and where they live
| Object | Where | Shape and rules |
|---|---|---|
| Readings | `record/readings/YYYY-Www.jsonl` | One line: `{schemaVersion:1, readingId: sha1(week+threadId+subtype+key), week, threadId, subtype: line\|name\|chapter\|link\|merge_proposal\|alias\|assignment, payload, cites[eventId], covers{from,to}, supersedes: readingId\|null, run, model, promptVersion, confidence: high\|medium\|low}`. Append-only per week |
| Review Run | `record/runs/review-YYYY-Www.json` | started, then ok \| partial \| failed; counts; rejected items with reasons. The one mutable object |
| Inbox merges | `record/inbox/merges/YYYY-MM-DD.jsonl` | `{from, into, at, reason, cites, readingId}`; `newsStoryRecord` turns each into a `story_merged` fact |
| Operator aliases (the who's who file) | `record/operator/aliases.json` | `{schemaVersion:1, aliases:[{canonical:'name:...', variants:['name:...'], wikidataId\|null}]}`; written only by the operator |
| `story_split` | fact kind, via the inbox | `{from, into, at, reason}`; operator only; cancels a merge in the views |
| Golden week | `backend/record/newsRecordReview/fixtures/golden-week/` | frozen facts 2026-10-13..10-19 plus earlier facts of those stories, and expected readings |

Alias rule: review alias readings apply only with a Wikidata Q-number and no conflict with the operator file; otherwise they are proposals. The operator file wins; canonical ids in the views are `wd:Q...`. Aliases are applied by the view builder to `actorIds` (and to the links specificity rule); facts are never rewritten.

## 5. Ownership
- `newsRecordReview` writes readings, review Runs and inbox merges. It reads facts, the views index and manifest, its own earlier readings and the alias file. It writes no view and no fact.
- `newsStoryRecord` is the only view builder. It reads readings, inbox merges, `story_split` facts and aliases, fills the reading fields in the views, and converts inbox merges into `story_merged` facts.
- The operator writes `record/operator/aliases.json`, `story_split` lines (`record/inbox/splits/`) and applies assignment proposals through `record/inbox/assignments/`; the review writes neither.
- Two writers never share a file.

## 6. Verification
- Golden week: the Lambda runs against the frozen fixture with a stub model in tests (deterministic); `backend/record/newsRecordReview/scripts/golden-week.js` runs a real model against it.
- Expected readings were drafted by two independent Claude Opus agents and checked by the operator, the method of the judge benchmark.
- A scored run compares a real model's readings to the expected ones: citation validity must be 100%; line and chapter agreement is judged by the two Claude judges.
- Citation checks run on every live item (stage 4); the rejection rate is in the Run.
- Operator check: merge proposals, alias proposals and assignment proposals are read by the operator.

## 7. State and limits
- Live gate (met 2026-10-31): the golden-week gates passed (prompt review-4; review-5 passed them again on Flash), a live canary on 5 stories was checked by the operator, then rule `TriggerRecordReview` was enabled with the operator's yes. The canary run for 2026-W43 (`review-2026-W43.json`, status ok) read 5 of 615 active stories and wrote 18 readings. The first full run was Monday 2026-11-02 01:00 UTC for 2026-W44; the weekly Runs since are `review-YYYY-Www.json` in `record/runs/`.
- A reading is a model judgment. Citation and date checks prove it points at real facts, not that it is right.
- Entries are capped at the newest 60 per story; older context comes only from earlier readings.
- Branch status comes from verdict facts of the forecast loop (0038), never from the review.
- Not now: retiring `newsWeeklyBrief`. The analyst's weekly (a published brief built on the readings) was dropped 2026-11-03; the repository history keeps its design.

## 8. Decisions
[0039](../decisions/0039-weekly-review.md) (this loop), [0035](../decisions/0035-facts-are-the-system-of-record.md) (two clocks), [0036](../decisions/0036-facts-file-format.md) (kinds, Run), [0037](../decisions/0037-views-from-facts.md) (views, one builder), [0038](../decisions/0038-forecast-loop.md) (verdicts the review reads).
