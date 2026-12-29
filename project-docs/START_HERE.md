# Start here

Read [working rules and permissions](../CLAUDE.md), then open the source and tests for your task.
Each feature and Lambda has a nearby README. For the reasoning, see [architecture](architecture/ARCHITECTURE.md) and [decisions](decisions/README.md).

## Find the code

| Task | Start here |
| --- | --- |
| Trace a page | [Route and feature index](../global-perspectives-starter/frontend/src/app/README.md#routes) → feature README → source and tests. Check [route definitions](../global-perspectives-starter/frontend/src/app/App.jsx) and [data readers](../global-perspectives-starter/frontend/src/shared/api/). |
| Change the UI | [Tokens](../global-perspectives-starter/frontend/src/shared/styles/tokens.css) and [shared components](../global-perspectives-starter/frontend/src/shared/ui/). See [UI decisions](decisions/README.md) 0008, 0013 and 0022. Check [colors](../quality/check_color_literals.mjs), [sizes](../quality/check_style_px.mjs) and [component reuse](../quality/check_shared_blocks.mjs). |
| Find a backend job | [Groups](../backend/README.md) → [deployed name to directory](../scripts/functions.json) → `<dir>/src/`. Common code lives in [shared](../backend/shared/src/). |
| Trace a reported step | [Stages](architecture/pipeline.json) → [facts](../backend/record/newsStoryRecord/src/facts.js) → [views](../backend/record/newsStoryRecord/src/views.js) → [browser](../global-perspectives-starter/frontend/src/shared/api/recordViews.js). See [record design](architecture/ARCHITECTURE_TIMELINE.md). |
| Change storage or migrate a reader | [Prefix owners](architecture/DATA_STRATEGY.md) and [remaining readers](architecture/STEP5_AUDIT.md). Remove the audit and its links when step 5 closes. |
| Check a release | [Front Worker](../cloudflare/front-worker/production/worker.mjs), [site release guide](../.claude/skills/deploy-frontend/SKILL.md), [Lambda tool](../scripts/lambda.sh), [CLI](../cli/index.js). |
| Review a page or write copy | [Audience questions](../.agents/product-marketing-context.md) and [reader promise](decisions/0064-reader-promise-story-and-step-today-tab.md). |

## Verify current state

- Changes and releases — `git log -- <path>`, [served version](https://globalperspective.net/version.json), bundle on [the site](https://globalperspective.net/), `npm view global-perspectives version`.
- AWS in `ap-northeast-1` — `aws lambda list-functions`, `aws events list-rules`, `aws scheduler list-schedules`, `aws s3 ls` for the relevant prefix. Inspect only the needed configuration fields. Read the provider prefix in `*_MODEL` values.
- Health — `/ops` and [ops design](architecture/ARCHITECTURE_OPS.md). Check the service before claiming a change is live.

## Where we left off

Check Warroom before resuming. For parallel work, assign one owner per folder and agree who updates shared files. Keep local instructions in the folder README. The main checkout holds local `AGENTS.md` notes and ignored `.board/` files. Leave the managed notes and trial data in place.

- Story matching — frozen `.board/colab-debate/FIND_PLAN.md` and `.board/world-headlines/sources/find/models/out/trial/colab_trial_log.txt`. Page review — `.board/growth/reader-review-2026-12-29/REVIEW.md`.
- Pending release decisions — `site-truth` (`.board/growth/site-truth/RELEASE.md`), `ai-pages-fix`, Pages retirement and `lifted-dark` (run `.board/j4/strip_comments.mjs` before merging).
- [AI access](decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md) — frozen `.board/AI_ACCESS_SCOPE.md`. Get operator approval before publishing CLI 1.3.1 or scheduling the [visit counter](../scripts/count-ai-visits.mjs). Decide on the [three country lookup issues](../cli/README.md#known-limits). From Jan 5, 2027, compare visits per C4 and repeat the assistant test against `.board/ai-access/eval/before/GRADES.md`.
- Product decisions — [membership](decisions/0068-charging-support-link-open-record-founding-offer.md), [developments](decisions/0004-developments-kept-demoted.md), board, verdicts after three unclear drafts and gap-day scoring. Keep credits and breaking/drift emails off. Keep breaking alerts in dry run.
- Operations decisions — [ingest](decisions/0057-one-ingest-or-two.md), Group A (GDACS timeout and stale threshold), selection shadow (package `countryBoxes.json` or disable) and `newsAnalyze`.
- Follow up on [open record items](architecture/ARCHITECTURE_TIMELINE.md) §7, review latency for Dec 21 and 28, 2026, privacy/contact titles and the blog country count.
