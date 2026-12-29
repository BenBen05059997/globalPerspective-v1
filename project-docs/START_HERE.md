# Start here

Code and live AWS are the truth; docs hold intent and decisions (decisions/0021, 0026). Old docs are deleted, git history keeps them.

## 1. Map
Read order (at most 12; stop when you have what the task needs):
1. [CLAUDE.md](../CLAUDE.md): rules, authorization, verify, layout, where facts come from.
2. This file: the map and where we left off.
3. [architecture/ARCHITECTURE.md](architecture/ARCHITECTURE.md): the system map.
4. [architecture/ARCHITECTURE_TIMELINE.md](architecture/ARCHITECTURE_TIMELINE.md): the record (facts, readings, views); the stage list as data is [pipeline.json](architecture/pipeline.json).
5. [architecture/DATA_STRATEGY.md](architecture/DATA_STRATEGY.md): storage rules and prefix owners.
6. [decisions/README.md](decisions/README.md): the index; open a record only when touching its area.
7. One area doc: [forecast loop](architecture/ARCHITECTURE_FORECAST_LOOP.md) · [weekly review](architecture/ARCHITECTURE_WEEKLY_REVIEW.md) · [board](architecture/ARCHITECTURE_BOARD.md) · [ops](architecture/ARCHITECTURE_OPS.md).
8. [architecture/STEP5_AUDIT.md](architecture/STEP5_AUDIT.md): only while step 5 is open; delete it when done.
9. `backend/<group>/README.md` for the area (a map of its Lambdas).
10. `backend/<group>/<name>/README.md` or `global-perspectives-starter/frontend/src/features/<name>/README.md` for the code being changed (checked by `quality/check_docs.mjs`).
11. On demand: [WORLD_MODEL.md](architecture/WORLD_MODEL.md) (ontology), [COSTS.md](architecture/COSTS.md) (spend), [quality/SEVERITY_CODEBOOK.md](../quality/SEVERITY_CODEBOOK.md), `.claude/skills/deploy-frontend/` (releases).
12. Never needed for orientation: the root `README.md` (GitHub landing page), `.agents/**`, `internal-docs/LEGAL_NOTES.md`.

## 2. Where we left off (2026-12-29)
Read from live AWS and the world bucket on 2026-12-29 unless a date says otherwise; git state is `origin/main` `cbdd347a` (2026-12-22).

Live:
- Frontend: last verified release is commit `8ca2a884` (site Worker `globalperspective-site` version `9cdff7a6`, bundle `index-fukSSR49.js`, 2026-12-14). `lifted-dark` (branch in the main checkout, tip `f908f737`) is not merged or released (run `.board/j4/strip_comments.mjs` before merging). Decision [0068](decisions/0068-charging-support-link-open-record-founding-offer.md) is accepted in direction and not built (`/membership` still lists $15/$150).
- AI access ([0070](decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md), 2026-12-22): front Worker `globalperspective-rss` version `60173495-daaa-4534-9d5b-4d3837d5e1ed` (rollback `47e6b79d`), with `newsStoryRecord`, `newsSituationIngest` and `newsReadApi` deployed for it.
- Forecast loop: [0069](decisions/0069-a-no-needs-a-look-at-all-feeds.md) (a `no` needs a look at all feeds) is live in `newsPredictionResolver`, `newsHealth` and `newsAgent` since 2026-12-15. Track record (`views/track-record.json`, 2026-12-29): 264 sampled questions (10 yes, 0 no, 47 void [41 record gap], 200 awaiting, 7 past-deadline unchecked), below the 150-resolved unlock gate.
- Weekly review: `ok` on Sonnet with prompt `review-7` every Monday through 2026-W52 (2026-12-28); next run Monday 2027-01-04 01:00 UTC.
- Models, hosting, foundation: every scheduled model-calling job runs on Claude ([0059](decisions/0059-anthropic-provider-direct-call.md), [0060](decisions/0060-claude-models-by-job-measured.md), [COSTS.md](architecture/COSTS.md) section 4); `globalperspective.net` runs on Workers Static Assets behind `globalperspective-rss` ([0019](decisions/0019-frontend-hosting-two-worker-cloudflare.md)), GitHub Pages (`docs/`, build `a44c59b4`) is the emergency fallback only and `docs/` still holds `config.js`, `blog/` and `WHITEPAPER.md`; foundation and step 5 ([0035](decisions/0035-facts-are-the-system-of-record.md), [STEP5_AUDIT.md](architecture/STEP5_AUDIT.md)): steps 0-4 done, `newsHealth` (`HEAL=dry`) and `/ops` live, no pipeline alarms ([0067](decisions/0067-no-pipeline-alarms-ops-shows-failures.md)); `newsEmailSender` (`RECORD_READS`) and `newsWeeklyBrief` (`ARCHIVE_READS`) are still on `compare`, `newsIngest` still reads `archive#` directly.
- Schedules and old Lambdas (`aws events list-rules`, `aws scheduler list-schedules`): `TriggerSelectionShadow`, `TriggerFreshnessMonitor`, `TriggerWeeklyBrief`, `TriggerWeeklyEmailSend` ENABLED; `TriggerErrorDigest`, `TriggerBreakingAlert`, `TriggerBreakingEmailSend`, `TriggerDriftEmailSend` DISABLED. `newsSelectionShadow` runs the older code (rolled back 2026-12-20 when `countryBoxes.json` was missing). `newsPostDevTo`, `newsSensitiveData-dev`, `newsAnalyze*`, `newsPolarBilling*`, `newsSelectionShadow`, `newsRecover` still exist in AWS.
- Not live: `global-perspectives@1.3.1` (CLI, merged, not published to npm; latest there is `1.3.0`); the daily AI visit counter (`scripts/count-ai-visits.mjs`, merged, not scheduled).

Waiting on the operator:
1. AI access ([0070](decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md)): approve the `global-perspectives@1.3.1` npm publish (and decide on the 3 `gp country` CLI follow-up bugs); approve scheduling the daily AI visit counter. The assistant test is repeated two weeks after the release ("before" run of 2026-12-20: `.board/ai-access/eval/before/GRADES.md`).
2. Open product/ops decisions: [0004](decisions/0004-developments-kept-demoted.md), silence-past-due verdict rule (`unclear after 3 drafts`), gap-day scoring fairness, Group A items (incl. `GDACS_STALE_MIN` 45->70 + GDACS fetch timeout), `TriggerSelectionShadow` (link `countryBoxes.json` or disable), board decisions, [0057](decisions/0057-one-ingest-or-two.md), retiring GitHub Pages, merging/dropping `lifted-dark`, [0068](decisions/0068-charging-support-link-open-record-founding-offer.md) build, `newsAnalyze` disposition.
3. Small leftovers: read `latencyMs` on `newsRecordReview`'s `[usage]` lines from the runs of 2026-12-21 and 2026-12-28; privacy/contact titles and blog "190+ countries" copy; [ARCHITECTURE_TIMELINE.md](architecture/ARCHITECTURE_TIMELINE.md) section 7.

Parked: analysis credits ([0002](decisions/0002-analysis-credits-parked.md)); breaking/drift emails; breaking alerts (`DRY_RUN=true`).
