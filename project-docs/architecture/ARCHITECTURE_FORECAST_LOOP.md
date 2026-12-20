# The forecast loop

Decision: [0038](../decisions/0038-forecast-loop.md) (design agreed by the operator 2026-10-22; evidence rule: our own entries only). Place in the system: [ARCHITECTURE_TIMELINE.md](ARCHITECTURE_TIMELINE.md). Code and live AWS are the truth for what is deployed: the draw is `newsAgent` (renamed from `NewsProjectInvokeAgentLambda-dev` on 2026-11-03), the nightly pass is `newsPredictionResolver` (rule `TriggerPredictionResolver`, 10:30 UTC daily). Diff a deployed zip against the repo before deploying either (`scripts/lambda.sh <name> diff`).

## 1. Why
The product is an analyst tool. A forecast with a verdict is what separates it from a feed and what turns a timeline into a narrative. The loop therefore draws few, checkable outcomes, watches only what moved, and judges on the story's own entries. A forecast that nothing can resolve is worse than none: it promises a check that never comes.

## 2. The loop
```text
FORECAST LOOP  (weekly draw, nightly watch; one story = one thread)
|
+- 1 DRAW     weekly per story, model                 [NewsProjectInvokeAgentLambda  src/forecast-draw.js]
|  +- rule   : only if the story moved (new entry facts) and no fork was drawn for it in the last 7 days (MIN_GAP_DAYS);
|  |           at most 3 outcomes per draw (MAX_OUTCOMES); each is an event DONE (not said), due 7-90 days out, with its own p
|  |           and a named source that would report it
|  |           gates drop: no p, vague source, lead under 7 days, restatement, near-duplicate of an open branch on the story,
|  |           an outcome already true at the draw, institution names that are not exact, a statement as the act (said, not
|  |           done), p of 90 or more due within 14 days (a routine step), the absence of something
|  |           (G-gates in lib.js and questions.js; the three last rules are explained under the diagram)
|  +- output : a PRED# row in the prediction log and a line in record/inbox/forecasts/; newsStoryRecord turns the inbox line
|              into a forecast_drawn fact (never changed; `FORECASTS_SOURCE=inbox` live); branch.text is the event text
|
+- 2 WATCH    nightly, no model                       [newsPredictionResolver  src/watch.js]
|  +- rule   : candidates = open branches on stories with a new entry fact (yesterday or today)
|  |           + open branches whose due date passed 3 days ago (GRACE_DAYS); oldest due first
|  |           SAMPLED FIRST (operator decision 2026-11-04): every due or moved candidate of the pre-registered sample is checked
|  |           first and never cut by the cap; the per-run cap applies to the other questions only (log: sampled, others, overflow)
|  |           a moved story with no entry written since the draw and not past due + 3 is skipped; an article of another feed
|  |           never makes a candidate
|  +- cost   : zero model calls; this keeps the loop cheap
|
+- 3 GATHER   no model, no search                     [src/gather.js, src/pick.js]
|  +- evidence: our own record only, read from record/facts, two parts (decision 0069):
|  |           (a) the story's own `entry` facts published at or after the draw TIME (the draw day counts), up to due + 3 days;
|  |               also operator-assigned recovered articles (latest assignment per id), reassigned entries and the survivor of a
|  |               merged story; a recovered article is a headline only and may support `yes`, but its silence never supports `no`
|  |           (b) the `article` facts of EVERY feed that share words with the question and its story title, from the day before
|  |               the draw to due + 3 days: picked without a model (words weighted by rarity; at least 2 shared words and 25% of
|  |               the weight). Nothing is cut: the first page holds the story's entries, the strongest 12 articles published
|  |               since the draw and the strongest 4 from before it (marked "before issue"); every other candidate follows on
|  |               pages of 16. An article that is a source of one of the story's entries is shown under that entry, not twice;
|  |               copies of one wire story in other feeds come last
|  |           no entry of another story, no web search, no news API
|  +- coverage: record/runs/DAY.json for each day from the draw day to the due day; a day without a Run of status ok|partial with
|  |           archiveDay and rawDay present (the day's articles were saved), or with `inputs.lateWritten` (stories written after
|  |           their slot, decision 0061), is a coverage gap (our outage is not silence in the world)
|
+- 4 JUDGE    boxed model, never sees p               [src/draft.js, src/lib.js]
|  +- yes  = a verbatim quote of at least 12 characters found by code in the title or text of a cited item, then a second
|  |         independent pass (bundle in reverse order) also yes; code refuses a yes that cites an item from before the draw
|  +- no   = only after due + 3 days, only on a complete bundle with no coverage gap, and only when the judge has read EVERY
|  |         page of the bundle and answered no to each (one call a page; the next page is read as long as the answer is no);
|  |         reads "not reported by DUE" (a claim about our coverage); an EMPTY bundle (no entry of the story since the draw and no matching article of any feed) past
|  |         due + 3 is a `no` by rule with no model call (`rule:no_entry_no_article`); any bundle with an item goes to the judge
|  +- void = one of VOID_REASONS (ambiguous_criterion, source_unavailable, event_moot, duplicate, criterion_met_at_issue) or
|  |         issued_before_method; criterion_met_at_issue (already true at the draw) needs a verified quote and a second
|  |         agreeing pass, like a yes (decision 0069)
|  +- else not_yet: the branch stays open until the next trigger; 1 model call a page read, 2 for a page that answers yes
|  |         or criterion_met_at_issue; an unclear draft is
|  |         re-drafted after 5 days (REDRAFT_AFTER_DAYS) and the third unclear draft (MAX_UNCLEAR_DRAFTS, made at or after
|  |         due + 3) writes void `unclear after 3 drafts`
|  +- RECORD-GAP VOID (operator decision 2026-11-04): a draft blocked only by our own record gap (reason `coverage_gap`: bundle complete,
|  |         no `yes`, a hole in record/runs inside the window) made at or after due + 3 settles the question void, voidReason and
|  |         reason `record gap`, with the gap days (`gapDays`). The first such draft is enough, no spacing, so the queue drains
|
+- 5 RECORD   no model            [resolver -> record/inbox/verdicts/ -> newsStoryRecord -> record/facts]
|  +- the verdict is put-once as Q#<qid>/VERDICT in the prediction log and appended as one line to record/inbox/verdicts/DAY.jsonl;
|  |  the nightly facts run reads the run day and six days before and writes the verdict fact (revision 2+ = a correction)
|  +- the pre-registered weekly sample of 22 (SAMPLE_K, decision 0011) is what the public track record scores; other verdicts are
|  |  shown, not scored
|
+- 6 REVIEW   weekly, model                           [newsRecordReview]
|  +- reads the week's verdict facts and entries per active story; a branch outcome carried by another story becomes a confirmed
|     link with hindsight. Branch status is not a reading: it is the verdict, else open or past due (0039 amendment)
|
+- LOOP BACK: new entry facts -> 1 DRAW (the story moved) -> 2 WATCH every night -> 3 -> 4 -> 5
```
**Methodology change, operator decision 2026-11-04.** (1) Sampled-first pass: the nightly cap had starved the sample (551 candidates, 40 checked, 7 of 9 past-due sampled questions never drafted), so the sample is now always checked first and the cap bounds only the unsampled rest. (2) Record-gap void: before, a coverage-gap draft was "not a judgment" and a question whose window crossed a missing record day (for example 2026-10-13/14, 10-21..24) stayed open forever, because it could never become `no`. Now it settles `void` with reason `record gap` and the gap days, shown on the track-record page as "Void — gap in our record". The gap is never evidence of `no`; the yes rule, the normal `no` rule and the unclear-after-3 rule for non-gap drafts are unchanged. A gap draft with an incomplete bundle, or one made before this rule (no `bundleComplete` flag), does not trigger it. It applies to every question, sampled or not; `counts.voidRecordGap` in the track-record view counts the sampled ones.

**Draw gates added 2026-12-15** (after all 21 `no` verdicts were checked against the open web; the gates only stop what the site cannot check, and a question already drawn is never changed). Each was measured on the 1,269 questions drawn in the 30 days to 2026-12-14 before it was kept:
- G14, a statement as the act: "issues a formal statement confirming the arrest" is dropped. Words between the verb and "statement" no longer hide it, and an action word inside what the statement says no longer counts as done; only an action verb before the statement keeps the outcome. "commits to" is a statement verb. Drops 3 of 1,269.
- G14, "states" only as a verb ("states that"): "United States", "State Board" and "a member state" are names. Before this they matched the statement list, and 67 of the 130 outcomes G14 dropped in those 30 days were dropped for that alone (66 on a name, 1 on "a stated date").
- G17, all but certain and near: p of 90 or more with a deadline within 14 days is a routine step that follows the story within hours or days and can already be done when the draw runs (a concession, a posted document). Drops 2 of 1,269. The prompt names the kind, not the numbers.
- G18, the absence of something: "No document is adopted", "the speech contains no reference to X". The judge reads silence in our feeds as "not reported", which is the wrong way round for an absence. Drops 1 of 1,269.
- Left to the prompt, because no rule in code can tell them from good questions: the existence or exact wording of a document or speech, and a figure that only a data site publishes (a "publishes a document" rule would have dropped 22 questions, most of them reported publications; a "files a complaint" rule 9, most of them court or diplomatic filings). The prompt asks for "an event a wire report would state by the deadline".

The per-run cap on candidates is 60 in code (`MAX_CANDIDATES`, `watch.js`); the live Lambda sets `MAX_RESOLVE_PER_RUN` to 40 and that wins. Read the live value from the Lambda.

## 3. Objects and ownership
| Object | Where | Notes |
|---|---|---|
| `forecast_drawn` fact | `record/facts/` | forkId, branches {branchId, text, p, trigger, resolutionSource, due, qid}; written by `newsStoryRecord` from `record/inbox/forecasts/` (`FORECASTS_SOURCE=inbox` live; falls back to scanning `PRED#` rows only when `FORECASTS_SOURCE=log`) |
| `verdict` fact | `record/facts/` | qid, result, voidReason, quote, url, at, decidedBy, evidence, revision; `eventId = sha1('verdict' + qid + revision)`; only `newsStoryRecord` writes it, from the inbox |
| forecasts inbox | `record/inbox/forecasts/YYYY-MM-DD.jsonl` (shadow `record/shadow/inbox/forecasts/`) | a `drawn` line for each `PRED#` row the agent puts and a `thread` line for each reconcile update, written only by the agent (decision 0052); `newsStoryRecord` reads it in place of the `PRED#` Scan (`FORECASTS_SOURCE`) |
| verdict inbox | `record/inbox/verdicts/YYYY-MM-DD.jsonl` (shadow `record/shadow/inbox/verdicts/`) | one line per final verdict, written only by the resolver |
| draws inbox | `record/inbox/draws/YYYY-MM-DD.jsonl` (shadow `record/shadow/inbox/draws/`) | one `commit` line per week's seed hash and one `draw` line per week's sample, written only by the resolver (0043) |
| `question_commit`, `question_draw` facts | `record/facts/` | the week's published seed hash; the revealed seed and the sampled qids; `eventId = sha1(kind + weekId)`; only `newsStoryRecord` writes them, from the draws inbox. The story views derive each branch's `scoring` and `state` from them |
| `Q#<qid>` `SAMPLED`, `DRAFT#`, `VERDICT`, `VERDICT#<n>` | `GlobalPerspectivePredictionLog` | the resolver's working rows, put-once; a correction appends `VERDICT#<n>` |
| `SAMPLE#<week>`, `SEED#<week>` | same table | the pre-registered draw of 22 and its seed commit |
| `record/views/track-record.json` | S3 | the public `/track-record` page's source (decision 0044): the question scheme counted from the `forecast_drawn`, `question_*` and `verdict` facts, plus the frozen pilot-era constants. Built by `newsStoryRecord` with the other views. The view also carries `settleHealth` and the draw pool of the last four drawn weeks (0052), and the resolver finds its questions in the `forecast_drawn` facts (`QUESTIONS_SOURCE`) |
| `record/legacy/predictions/` | S3 | whole `PRED#` rows from before the record that no rule places on a story, copied once (decision 0047); not facts, and none carries a question id, so none is scored |

Draw code lives in `backend/pipeline/NewsProjectInvokeAgentLambda`; watch, gather, judge and record in `backend/predictions/newsPredictionResolver`; review in `backend/record`. The resolver writes only `record/inbox/verdicts/` and `record/inbox/draws/` (and their shadows) under `record/`, reads `record/facts/` and `record/runs/` (its role has both), and needs no search key. Its `BRAVE_SEARCH_API_KEY` env, if present, is unused by the code. An operator dispute is `predictions/settle-correct.js --correct <qid> <yes|no|void> "<reason>"`, which appends a correction (0034: no human gate on verdicts).

Eligibility for the scored sample is the same 7-90 day lead as the draw (decision 0045), in the views and the page text (the snapshot job and the read API's track-record action are retired).

## 4. Pages (wording)
Shared in `shared/lib/branchWording.js`; never "not checked yet", never "DEAD".
| Branch state | Words |
|---|---|
| open | "open · due DATE" |
| yes | "happened · DATE", with the evidence quote when there is one |
| no | "not reported by DATE" |
| void | "could not be checked · reason" |
| before scoring began | "recorded before scoring began" |

`counts.branchesDue` counts resolvable branches only. The legacy void job marked 2,451 old branches that had no question id as void `issued_before_method` (run 2026-10-30).

## 5. Verification
1. Unit and golden tests in the resolver and generator: a non-verbatim quote is rejected; no `no` before due + 3 days; an invalid void reason is rejected.
2. Dry run: `{action:'watch'}` lists tonight's candidates with no model and no writes; `dryRun:true` writes nothing.
3. Shadow output goes to `record/shadow/` on a manual `shadow:true` invoke.
4. Operator spot-check: ten random verdicts a week with quote and URL; disagreements are appended as corrections. The "not reported by" wording stays only while agreement holds (target at least 90% over two weeks).
5. A judge benchmark (a gold set of about 100 questions with frozen evidence, scored by Cohen's kappa against the operator, false "happened" under 5%, rerun on every judge change) is the intended gate for judge prompt or model changes. It is not built: there is no `bench/` folder in the resolver, and the earlier gold material was lost with the old mailbox on 2026-10-25. A first seed exists: `test/fixtures/judgeCases.json` holds real questions the judge got wrong, with the items it was shown, in the shape of the `replay` action (decision 0069).
6. `scripts/no-verdict-proof.js` rebuilds the evidence bundle of every question whose first verdict was `no` from a local copy of the record and prints what the judge would be shown (no model, no writes).

## 6. Limits
- `yes` and "not reported" depend on what our own feeds carried. Silence in our feeds is not proof the event did not happen; a late entry becomes a correction. Since decision 0069 a `no` follows a look at the saved articles of all feeds, not only at the story's entries.
- The look at all feeds finds articles by shared words. A report worded differently from the question is missed, and a question news never answers (a document published, the wording of a speech) still ends in `no`.
- An entry whose earliest source was published before the draw is left out even when our run wrote it after the draw (its stored time is the source's, its title is ours). The matching feed articles are the cover for that.
- Entries reach the judge as titles only: `payload.summary` is null on every entry fact (read 2026-12-15).
- Another story's entries may carry the outcome; only the weekly review's confirmed links catch that.
- A badly written outcome cannot be judged; draw quality is the largest lever.
- The loop needs the pipeline to keep writing entries: while the model provider is down nothing can be judged `yes`.
- Forecasts from before the question scheme (it starts 2026-09-30) have no question id and cannot be scored; they show on story pages as legacy branches. The 1,513 `PRED#` rows that no story could be found for are kept whole under `record/legacy/predictions/` (decision 0047).
- `newsStoryRecord` reads `record/inbox/forecasts/` (`FORECASTS_SOURCE=inbox` live, decision 0052); `newsAgent` still puts `PRED#` rows beside the inbox until step 5 retires them (`STEP5_AUDIT.md`).

Decisions: [0038](../decisions/0038-forecast-loop.md) (this loop), [0011](../decisions/0011-track-record-and-studio.md) (sampled track record), [0034](../decisions/0034-auto-verdicts-no-human-gate.md) (resolver writes verdicts), [0036](../decisions/0036-facts-file-format.md) (fact formats), [0043](../decisions/0043-question-draws-in-the-record.md) (draws in the record), [0044](../decisions/0044-track-record-view.md) (track-record view), [0045](../decisions/0045-eligibility-window-90-days.md) (eligibility window).
