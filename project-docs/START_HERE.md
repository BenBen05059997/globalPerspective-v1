# Start here

Code and live AWS are the truth; docs hold intent and decisions (decisions/0021, 0026). Old docs are deleted, git history keeps them.

## 1. Map
Read order (at most 12; stop when you have what the task needs):
1. [CLAUDE.md](../CLAUDE.md): rules, authorization, verify.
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

- Code lives in: Lambdas `backend/<group>/<name>/src/` (shared helpers `backend/shared/src/`, deployed name to dir in `scripts/functions.json`); frontend `global-perspectives-starter/frontend/src/` (`app/` -> `features/` -> `shared/`); edge `cloudflare/front-worker/`; checks `quality/`; forecast harnesses `predictions/`.
- Facts come from code and live AWS: `aws lambda list-functions`, `aws events list-rules`, `aws scheduler list-schedules`, `App.jsx`, the served bundle hash. Never trust a doc for state.

## 2. Where we left off (2026-12-06)
State below was read from live AWS and the world bucket on 2026-12-06 unless a date says otherwise.

Shipped and live: story kinds and the reader pages (decisions [0063](decisions/0063-story-kinds-start-move-measure.md), [0064](decisions/0064-reader-promise-story-and-step-today-tab.md), [0065](decisions/0065-story-name-from-the-weekly-review.md), released 2026-11-19), the board look ([0066](decisions/0066-board-look-judged-links-and-change.md), 2026-11-20), and the link sign (solid square for this story, striped square for the other, only on medium or strong links; "feeds into" / "fed by" with strength bars) on the story page, Home cards, map story card, country sheet, Stories web list and board rows. The last verified site release is commit `173b54e7` (Worker version 6ee8fe19, marked verified 2026-11-22; from the git-ignored `.site-releases/`). The social poster (`newsPostLinkedin`, deployed 2026-11-24) draws the story card as the post picture, puts our story forecast in the post text, and keeps the old map picture as the fallback.

Open:
- Story names: the weekly review ran on Sonnet with prompt `review-7` on 2026-11-23 (W47, 392 `name` readings) and 2026-11-30 (W48, 126), both status ok; 513 of the 1,200 stories in `index/active.json` carry a `name`. Names rejected for shape: 4 in W47, 5 in W48 (counted in the Run, `record/runs/review-2026-W4x.json`). Decision 0065 still says `review-7` has not run the golden-week gates; this was not re-checked. The review of 2026-11-16 (W46) failed on DeepSeek and was never re-run, so `record/readings/` has no `2026-W46.jsonl` (W43, W44, W45, W47, W48 exist). Next run: Monday 2026-12-07 01:00 UTC (`TriggerRecordReview`, ENABLED).
- Two replay pass lines of 0063 failed as written (same-story rate 70.4% against 80%, live picks left out); old split stories are not merged. The followed-story list reads the `archive#` rows, which step 5 plans to retire: it needs a replacement source first (0063 Dependencies).
- Not deployed: commit `1c2a2e9d` (the /ops money panel key `models`, "AI models"). Live `newsHealth` was last deployed 2026-11-16 and still writes the key `deepseek` in `monitoring/ops.json`, and the served site predates the commit. Deploy `newsHealth` and release the site together, or the panel reads a key the writer does not have.
- Decision [0058](decisions/0058-one-story-description-regions-themes.md): the public board reads `index/themes.json` (0066). Nothing reads `index/regions.json`. Steps 7 to 9 (other pages read the shared fields, the guard, coverage) are not built, and direction in members' own boards is later.

Models: every scheduled model-calling job runs on Claude (live env, read 2026-12-06): `newsIngest`, `newsAgent` (summary and forecast), `newsRecordReview` and the resolver's draft on Sonnet 5.5; the situation ingest, daily and weekly brief, thread and systems analysis, country briefing, drift note and source audit on Haiku 5.5 (decisions [0059](decisions/0059-anthropic-provider-direct-call.md), [0060](decisions/0060-claude-models-by-job-measured.md); table in [COSTS.md](architecture/COSTS.md) section 4). DeepSeek is called only by parked `newsAnalyze` and stays in the env as the way back. The daily brief, country briefing and drift note ask the model once more when its answer is not readable JSON (2026-11-21).

Hosting (cut over 2026-11-14, decision [0019](decisions/0019-frontend-hosting-two-worker-cloudflare.md) holds the rollback steps and the captured DNS record): `globalperspective.net` is a Custom Domain of the site Worker `globalperspective-site` (Workers Static Assets); the front Worker `globalperspective-rss` and its two routes are unchanged and still in front. Releases go only to Cloudflare; GitHub Pages keeps the older build from `a44c59b4` as an emergency copy and is not retired. The observation window (48 hours plus one verified release) is met; retiring Pages needs an operator yes, and `docs/` cannot be deleted until `docs/config.js`, the blog pages, `sitemap.xml` and `WHITEPAPER.md` move out (packaging reads them). `--target production` refuses uncommitted packaged source or a HEAD not in `origin/main`, and `BOARD_ENDPOINT` is a required `config.js` field. The served bundle is `index-C4ruGVVF.js` (read 2026-12-06); read it again from `https://globalperspective.net/`. `config.js` (sha256 starts 42c6a03fa234535a) sends error reports to /api/errors.

Foundation (the site rebuilds from the record alone, decision 0035): steps 0-4 are done; the weekly review `newsRecordReview` is live. `newsHealth` (`HEAL=dry`) and the `/ops` page are live ([ARCHITECTURE_OPS.md](architecture/ARCHITECTURE_OPS.md)). No pipeline alarms, by the operator's choice.

Step 5, retire the DynamoDB world tables (operator 2026-10-31): flags, blockers and order of work are in [STEP5_AUDIT.md](architecture/STEP5_AUDIT.md); decisions [0053](decisions/0053-country-and-story-readers-on-notes.md) to [0056](decisions/0056-models-by-measured-quality.md); where the board build stands in [ARCHITECTURE_BOARD.md](architecture/ARCHITECTURE_BOARD.md) section 10. Open:
- Reader switches move from `compare` to the record only at zero differences. `newsEmailSender` is still `RECORD_READS=compare`; its weekly `[record-reads] email weekly_brief` line read `equal` on 2026-11-22 and 2026-11-29, so the next move is `record`. `newsWeeklyBrief` is still `ARCHIVE_READS=compare`: its archive days were `equal` on 2026-11-22 and 2026-11-29 except the gap day 2026-11-15, and `today-archive` shows `DIFFER` on both runs (cause not investigated). `newsAgent`, `newsThreadAnalysis`, `newsSystemsAnalysis`, `newsCountryIntelligence` and `newsDriftCorrector` are `inbox`. `newsIngest` still reads `archive#` titles directly.
- Read API actions without a record path, writers still putting to DynamoDB, then export and delete per family, each with an operator yes (STEP5_AUDIT sections 3, 4, 6).
- Forecast loop ([0055](decisions/0055-sampled-first-and-record-gap-void.md)): watch the resolver logs for `sampled`, `others`, `overflow` (not re-read). Record gaps 13-14 Oct and 21-24 Oct; the outage slots of 2026-11-14 and 15 were written late ([0061](decisions/0061-late-written-stories-for-the-outage-slots.md)).
- Models by recorded test (0056 method, 0060 choice): the review prompt is `review-7`; Haiku broke the "no uncited pending clause" rule in 7 of 25 lines in the Claude test, so the review runs on Sonnet.
- Schedules (read 2026-12-06): `TriggerSelectionShadow` is still ENABLED (cron `20 4,12,20`) past its planned end; `TriggerFreshnessMonitor` is ENABLED (cron `30 0/2`) and is to be disabled once `newsHealth` goes from `HEAL=dry` to `HEAL=on` (not done); `TriggerWeeklyBrief` and `TriggerWeeklyEmailSend` are ENABLED. DISABLED: `TriggerErrorDigest`, `TriggerBreakingAlert`, `TriggerBreakingEmailSend`, `TriggerDriftEmailSend`. Breaking alerts are paused for a redesign (`newsBreakingAlert` `DRY_RUN=true`; the bell and strip were unmounted 2026-11-06). `newsSourceAudit` has no `SNS_TOPIC_ARN`, so it emails nothing; `newsModelGuard` (DeepSeek balance, daily 12:00 UTC) is the one alert email kept on `GlobalPerspectiveAlerts`.
- Old-name Lambdas: `newsPostDevTo` and `newsSensitiveData-dev` still exist, unscheduled and deploy-blocked, until the operator deletes them. Also present: `newsAnalyze`, `newsAnalyze-sandbox`, `newsPolarBilling`, `newsPolarBilling-sandbox`, `newsSelectionShadow`, `newsRecover`. Schedule names and env `GROK_*`/`XAI_*` are not renamed yet (STEP5_AUDIT).
- Open pull requests on GitHub: 15 (10 from the operator's account, 5 Dependabot).

Working model: one coordinator session reviews, merges and deploys; lanes (git worktrees) or Sonnet agents build. Stale docs are found and rewritten whole by Sonnet agents, checked against code and AWS. Lane briefs go in `.board/` (ignored via `.git/info/exclude`); page-check sessions keep their rules, releases and a status file per page group in `.board/pages/` (the account and static pages are not checked yet, design undecided). Dev machine is an Apple-silicon Mac; Lambdas stay x86_64 (`scripts/lambda.sh` cross-installs linux/x64 deps). Release records live in the git-ignored `.site-releases/`.

Waiting on the operator:
1. Board decisions: a board summary writer (model and price), a schema field for alert choices, a coverage note in the board feed. Design canvas: https://claude.ai/artifact/6TnZPszLnubW6VBTzoN6qo; overview: https://claude.ai/artifact/69GUFsy8aSACTZYvMpvpyd. Delete the test board "QA test 2026-11-03" on the operator's account.
2. Derive `iso3` from old `regions` for history ([0047](decisions/0047-history-before-record.md)).
3. Selection go (P7d) and one ingest or two ([0057](decisions/0057-one-ingest-or-two.md), proposed); gap benchmark rebuild or drop; retiring GitHub Pages ([decision 0019](decisions/0019-frontend-hosting-two-worker-cloudflare.md), [front-worker README](../cloudflare/front-worker/README.md)); delete the leftover untracked `amplify/` in the main checkout.
4. AWS CLI is signed in as the root user; an Identity Center or admin-user login is safer.
5. `newsAnalyze` versus repo: the deployed zip differs from the repo (parked credits code); leave it or remove the Lambda (billing code: needs yes). `newsAnalyze` and `newsPolarBilling` stay on `nodejs20.x`.

Open smaller items:
- Foundation leftovers: [ARCHITECTURE_TIMELINE.md](architecture/ARCHITECTURE_TIMELINE.md) section 7.
- Colour bugs unverified: map labels clip at the right edge and Europe labels overlap; Alerts list and Intel feed show the same stories on home; the country list "Highest Risk" rail should sort by score (`features/countries/CountryListPage.jsx`).
- Record data: over-joined threads and duplicate stories the review cannot merge without neighbours; the review flags off-story entries as assignment proposals in the readings.

Parked (each has a decision record): analysis credits (0002); breaking and drift email rules DISABLED until the first follower (`TriggerBreakingEmailSend`, `TriggerDriftEmailSend`); the breaking alert (`TriggerBreakingAlert` DISABLED, `DRY_RUN=true`, redesign to come).
