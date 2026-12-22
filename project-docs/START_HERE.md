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

## 2. Where we left off (2026-12-20)
State below was read from live AWS, S3, the live site, Cloudflare and git on 2026-12-19/20 unless noted.

Shipped and live:
- Frontend: last verified release is commit `8ca2a884` (site Worker `globalperspective-site` version `9cdff7a6`, artifact `2cd3f3e2`, bundle `index-fukSSR49.js`, front Worker `globalperspective-rss` version `47e6b79d`, 2026-12-14). `lifted-dark` (branch in main checkout, tip `f908f737`) is not merged or released (run `.board/j4/strip_comments.mjs` before merging). Decision [0068](decisions/0068-charging-support-link-open-record-founding-offer.md) is accepted in direction and not built (`/membership` still lists $15/$150).
- Wrong `no` verdicts ([0069](decisions/0069-a-no-needs-a-look-at-all-feeds.md), 2026-12-15, `467452b8`): live in `newsPredictionResolver` (1024 MB), `newsHealth`, and `newsAgent` (draw gates G14/G17/G18, `PROMPT_VERSION` 5); 6 wrong `no` verdicts corrected on 2026-12-15.
- Anthropic key replacement & 16–18 Dec backfill ([0061](decisions/0061-late-written-stories-for-the-outage-slots.md)): expired Anthropic key replaced; all 6 lost slots backfilled (76 late stories, 152 entry notes, 0 forecasts; 16 Dec 12, 17 Dec 38->37, 18 Dec 26->23 via shared-URL dedupe), rebuilt and refreshed through `newsStoryRecord`; Today has 0 late entries. `recover-late-slots.mjs` fixes (`983e73ee`, `e5ade306`) are on `origin/main`.
- Audit, backend fixes & J4 cleanup (`origin/main` `931f235f`, 2026-12-19/20): 5 backend fixes deployed across 16 Lambdas (`country_facts.json` `verified: true` gate, provider-scoped LLM key checks, Firebase JWT `res.ok`/`RS256`/numeric `exp` + `newsBoard` shared `firebaseAuth.js`, Today `move.note.event.date` using entry record date, GDELT `precision: 'day'`); `newsSelectionShadow` rolled back to `GBOoO2mH…` on missing `countryBoxes.json`; J4 (`8ff7209b..931f235f`) trimmed harness/rules, synced docs, stripped code comments with AST proof, and added pre-upload Lambda package load checks (`scripts/verify-lambda-package.mjs`, linux/x64 `sharp` stub on macOS).

Built, not released — AI access ([0070](decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md), J3):
- Three code branches + this docs branch off `origin/main` (`931f235f`); nothing pushed, deployed or published:
  - `ai-access-record` (`9881e179`, `93aaabe9`, `90d540c5`, reviewed): read-only daily AI visit counter (`scripts/count-ai-visits.mjs`, baseline + 19/20 Dec saved under `.board/ai-access/visits/`), `newsStoryRecord` public `snippet` removal + per-source `publishedAt` on new facts, and `newsSituationIngest` `stories/state/*.json` `snippet` removal (private `corpus/` kept; `newsSelectionShadow` not deployed).
  - `ai-access` (in progress / review): `globalperspective-rss` adds Exa bots (`exasearchbot`, `exauser`), full crawler pages for every story (analysed or unanalysed, Option 5A), `/today`, `/weekly` and `/weekly/countries`, dynamic `/sitemap.xml` (briefed countries + active stories with `stepDays >= 2`), RSS `<link rel="alternate">`, and closes `/data/stories/state/*`; `newsReadApi` repairs `/rss`.
  - `ai-access-cli` (`f33f8be2`, `0b972d02`, reviewed): `global-perspectives@1.3.1` fixes `gp thread <id>` (including unanalysed stories, `stepCount`, `dropRedatedRepeats`, `ANALYSIS (our model's judgment)`) and `gp countries --json`; `"files": ["index.js"]`; not published to npm.

Models, hosting, foundation & schedules:
- Models: every scheduled model-calling job runs on Claude ([0059](decisions/0059-anthropic-provider-direct-call.md), [0060](decisions/0060-claude-models-by-job-measured.md), [COSTS.md](architecture/COSTS.md) §4). DeepSeek stays only in parked `newsAnalyze` and env fallback.
- Hosting ([0019](decisions/0019-frontend-hosting-two-worker-cloudflare.md)): `globalperspective.net` runs on Workers Static Assets (`globalperspective-site`) behind `globalperspective-rss`. GitHub Pages (`docs/`, build `a44c59b4`) is emergency fallback only; `docs/` still holds `config.js`, `blog/` and `WHITEPAPER.md`.
- Foundation & Step 5 ([0035](decisions/0035-facts-are-the-system-of-record.md), [STEP5_AUDIT.md](architecture/STEP5_AUDIT.md)): steps 0–4 done, `newsHealth` (`HEAL=dry`) and `/ops` live, no pipeline alarms ([0067](decisions/0067-no-pipeline-alarms-ops-shows-failures.md)). Still on `compare`: `newsEmailSender` (`RECORD_READS`) and `newsWeeklyBrief` (`ARCHIVE_READS`); `newsIngest` reads `archive#` directly. Track record (`views/track-record.json`, 2026-12-20): 220 sampled questions (8 yes, 0 no, 42 void [37 record gap], 162 awaiting, 8 past-deadline unchecked), below the 150-resolved unlock gate.
- Schedules & old Lambdas: `TriggerSelectionShadow`, `TriggerFreshnessMonitor`, `TriggerWeeklyBrief`, `TriggerWeeklyEmailSend` ENABLED; `TriggerErrorDigest`, `TriggerBreakingAlert`, `TriggerBreakingEmailSend`, `TriggerDriftEmailSend` DISABLED. `newsPostDevTo`, `newsSensitiveData-dev`, `newsAnalyze*`, `newsPolarBilling*`, `newsSelectionShadow`, `newsRecover` still exist in AWS.

Waiting on the operator:
1. AI-access release ([0070](decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md), J3): merge branches (`ai-access-docs` last); run the 30 "before" assistant questions (`.board/AI_ACCESS_SCOPE_CHANGE.md`); approve C1 release (`newsStoryRecord` deploy + immediate view rebuild, `newsReadApi` and `newsSituationIngest` deploys, `globalperspective-rss` upload); approve `global-perspectives@1.3.1` npm publish (and decide on the 3 `gp country` CLI follow-up bugs); approve scheduling the daily AI visit counter.
2. Open product/ops decisions: [0004](decisions/0004-developments-kept-demoted.md), silence-past-due verdict rule (`unclear after 3 drafts`), gap-day scoring fairness, Group A items (incl. `GDACS_STALE_MIN` 45->70 + GDACS fetch timeout), `TriggerSelectionShadow` (link `countryBoxes.json` or disable), board decisions, [0057](decisions/0057-one-ingest-or-two.md), retiring GitHub Pages, merging/dropping `lifted-dark`, [0068](decisions/0068-charging-support-link-open-record-founding-offer.md) build, `newsAnalyze` disposition.
3. Small leftovers: check `newsRecordReview` `latencyMs` after 2026-12-21; privacy/contact titles & blog "190+ countries" copy; [ARCHITECTURE_TIMELINE.md](architecture/ARCHITECTURE_TIMELINE.md) §7.

Parked: analysis credits ([0002](decisions/0002-analysis-credits-parked.md)); breaking/drift emails; breaking alerts (`DRY_RUN=true`).
