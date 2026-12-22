# Global Perspectives: Architecture

This is the map, not the inventory. Lambdas, schedules, env keys, routes, feature folders and S3 prefixes are read from the source of truth: `scripts/functions.json`, `aws lambda list-functions`, `aws events list-rules`, `aws scheduler list-schedules`, `src/app/App.jsx`, `ls src/features`, `aws s3 ls`. When this file and those disagree, they win. Area designs: [the record](ARCHITECTURE_TIMELINE.md), [forecast loop](ARCHITECTURE_FORECAST_LOOP.md), [weekly review](ARCHITECTURE_WEEKLY_REVIEW.md), [board](ARCHITECTURE_BOARD.md), [storage rules](DATA_STRATEGY.md), [world model](WORLD_MODEL.md). What is stopped or waiting right now: `project-docs/START_HERE.md`.

The live frontend is the build the Worker `globalperspective-site` serves (read the bundle name from `https://globalperspective.net/`). `docs/` is the packaging source and the GitHub Pages fallback copy, and its `index.html` names an older bundle. A change in `src/` reaches the site only through a release (see Hosting below).

## Purpose
Global Perspectives (globalperspective.net) is an AI global-news intelligence site. Scheduled Lambdas pull news (RSS) and hazard feeds (GDACS, GDELT), use an LLM to select and explain the stories that matter, track situations on a world map, score country risk, make forecasts that are settled later in public, and send a weekly brief. Reading is free and needs no account. A paid membership (Polar) buys following countries and deeper history, not access to content.

The site's memory is the record: an append-only set of facts, readings and notes in S3 (decision 0035). Pages read static views built from it. The older DynamoDB world tables are still live and still read for what no view holds yet; step 5 retires them.

## Bird's-eye view
### Context
```mermaid
flowchart LR
  reader([Readers and members])
  operator([Operator])
  subgraph gp[Global Perspectives]
    site[Site: React SPA]
    back[AWS backend: Lambdas, DynamoDB, S3]
  end
  cf[Cloudflare Worker globalperspective-rss]
  sw[Worker globalperspective-site: static assets]
  fb[Firebase Auth]
  polar[Polar billing]
  news[News RSS sources]
  haz[GDACS and GDELT]
  wd[Wikidata and ACLED]
  llm[LLM APIs: Anthropic, DeepSeek]
  jev[Jev scorer, shadow only]
  mail[Resend email]
  soc[LinkedIn and Bluesky]
  reader --> cf
  cf -->|SPA files| sw
  cf -->|world and record JSON| back
  reader --> site
  site <-->|read API, member calls| back
  site -->|sign in| fb
  site -->|checkout| polar
  polar -->|webhook| back
  news --> back
  haz --> back
  wd --> back
  back -->|prompts| llm
  back -->|shadow scoring| jev
  back -->|weekly brief, operator alerts| mail
  back -->|posts| soc
  operator -->|deploys, corrections| back
```
Every Lambda that calls an LLM takes its model from a live env value (`GROK_MODEL`, `PREDICTION_MODEL`, `REVIEW_MODEL`, `AUDIT_MODEL`, `DRAFT_MODEL`); the value also names the provider ("LLM providers" below). Each job's model is chosen by a recorded test (decisions 0056 and 0060). DeepSeek ran out of credit on 2026-11-14, so on 2026-11-16 all twelve model-calling jobs moved to Claude, five at about 14:20 UTC and seven at about 15:17 UTC; no scheduled job calls DeepSeek now (live env read 2026-12-06; models per job: decision 0060, [COSTS.md](COSTS.md) section 4). Parked `newsAnalyze` keeps its own client and `deepseek-v4-pro`. The exception is `newsSelectionShadow`, which calls the external Jev scorer. The weekly email rule (`TriggerWeeklyEmailSend`) is ENABLED with `EMAIL_SEND_DRY_RUN=false`; the breaking and drift email rules are DISABLED; the Scheduler entries for `newsPostLinkedin` (every 3 hours, JST) and `newsDailyBrief` (daily 23:00 JST) are ENABLED (all read 2026-12-06).

### Containers
```mermaid
flowchart LR
  spa[React SPA]
  worker[Worker globalperspective-rss]
  subgraph read[read-api]
    proxy[newsReadApi via API Gateway /proxy]
    fn[Function URLs: newsSavedItems, newsRecommend, newsSharedAnalysis, newsClientErrors]
  end
  board[board: newsBoard]
  subgraph member[membership-studio]
    ana[newsAnalyze]
    bill[newsPolarBilling]
  end
  pipe[pipeline: selection, agent, analyses, countries]
  sit[situations: ingest, tracker, GDACS, GDELT]
  pred[predictions: resolver]
  rec[record: newsStoryRecord, newsRecordReview]
  dist[distribution: weekly brief, email, posters, breaking alert paused]
  mon[monitoring: monitors and audits]
  ddb[(DynamoDB tables)]
  s3[(S3 world bucket)]
  ext[RSS, GDACS, GDELT, Wikidata, Anthropic, DeepSeek]
  spa -->|SPA shell, /data/*| worker
  worker -->|signed GETs| s3
  spa -->|actions| proxy
  spa -->|user records, shares, errors| fn
  spa -->|board actions| board
  spa -->|checkout| member
  proxy -->|topics, analyses, tier| ddb
  proxy -->|track record JSON| s3
  fn --> ddb
  board --> ddb
  board -->|views| s3
  bill -->|tier| ddb
  ext --> pipe
  ext --> sit
  pipe --> ddb
  pipe -->|story-map, audit, article inbox, notes| s3
  sit --> s3
  pred --> ddb
  pred -->|verdict and draw inbox, heartbeat| s3
  rec -->|facts, readings, views| s3
  dist -->|reads briefs and prefs| ddb
  mon -->|alerts| sns[SNS]
```
Two stores, split by kind of data ([DATA_STRATEGY.md](DATA_STRATEGY.md) holds the rules). DynamoDB holds per-user mutable records, a few operational tables, and the older world tables (`NewsCache`, `SummarizeAndPredict`, the `PRED#` rows of `GlobalPerspectivePredictionLog`) that step 5 retires (decision 0035; scope and order in [STEP5_AUDIT.md](STEP5_AUDIT.md)). The private S3 "world" bucket holds everything computed about the world, the record included. Pages read the record's views first, through the Worker, and fall back to the read proxy's actions for what a view does not hold yet. The browser never talks to S3 directly, only through the Worker's `/data/*` route.

## Codemap
Paths are named, not linked; search for them.

### Backend: `backend/<group>/<dir>/src/`
Lambdas are grouped by feature (decision 0024): `backend/<group>/<dir>/` with `src/`, `test/` and a README. The group list, what each Lambda is for and how a Lambda folder is laid out are in [backend/README.md](../../backend/README.md); `scripts/functions.json` maps each deployed name to its repo dir, runtime, group and schedules. Nothing is deployed with Amplify. Folder and deployed name differ for `newsIngest` (dir `newsInvokeGemini`), `newsAgent` (dir `NewsProjectInvokeAgentLambda`), `newsDailyBrief` (dir `newsPostDevTo`) and `newsReadApi` (dir `newsSensitiveData`), renamed 2026-11-03/04. The old-name functions `NewsProjectInvokeAgentLambda-dev` and `newsInvokeGemini-dev` were deleted 2026-11-05; `newsPostDevTo` and `newsSensitiveData-dev` still exist, unscheduled and deploy-blocked, until the operator deletes them; `newsPostLinkedIn` deploys as `newsPostLinkedin`; the Scheduler entry for country intelligence is named `countryIntelliegence` (the typo is real). `backend/membership-studio/_sandbox/` holds the deploy script for the `-sandbox` twins of `newsAnalyze` and `newsPolarBilling`; `newsAnalyze/deployed-snapshot/` is what actually runs, `newsAnalyze/src/` is not.

**Invariant:** code shared between Lambdas lives once, in `backend/shared/src/` (see its README). Each consumer reaches it through a committed `src/_shared` symlink; `scripts/lambda.sh` copies the real files into the zip. Never copy these into a Lambda.

Country names are canonical at the writers (United States, DR Congo, UAE; `resolveIso3`), so one country is one record; briefs, forecasts, drift notes and shares carry related ids (`iso3[]`, `threadId`).

### Frontend: `global-perspectives-starter/frontend/`
React + Vite SPA. Build output goes to the repo-root `docs/`.
- `src/app/`: routing (`App.jsx`), redirects for retired URLs, layout and chrome, the error boundary.
- `src/features/<name>/`: 12 feature folders (`account`, `analysis-studio`, `board`, `breaking`, `briefings`, `countries`, `home`, `map`, `ops`, `static`, `threads`, `track-record`), each owning its pages, components, hooks and lib. `map` owns `/`, `home` owns `/today` (a tab in the top bar and phone tab bar, between Map and Stories; decision 0064), `threads` owns `/weekly` and the story pages, `countries` the country pages, `board` `/board`, `ops` `/ops` (the operator's page, noindex, the nav link only after the `ops` action answers 200), `briefings` `/briefings`, `track-record` `/track-record`, `analysis-studio` only the shared-run page `/analyze/s/:id` (`/analyze` is a redirect in `app/`). `/weekly`'s Countries tab links to `/weekly/countries`, which `App.jsx` routes to `countries`' `CountryListPage`, so `threads` never imports `countries`. Routes: `App.jsx`.
- `src/features/<name>/index.js`: a feature's public API, only what other features and `app/` import (route pages are not in it; `App.jsx` lazy-loads them by path). `account`, `analysis-studio` and `static` have none.
- `src/shared/`: `api/` (`restProxy.js` the one client for the proxy and the Function-URL endpoints; `recordViews.js` the one reader of `/data/record/views/`; `viewsFresh.js` the 9-hour freshness rule; the per-view readers), `contexts/AuthContext.jsx`, `styles/` tokens, `lib/` pure helpers, `hooks/` shared data hooks, `ui/` shared blocks, `map/` the map drawing kit.
- Reader pages (decision 0064): one promise sentence (`shared/ui/ReaderPromise`), the words "story" and "step" and the three kind chips (`EntryRole`, `KindKey`), story cards (`StoryCard`) and closed rows (`FoldRow`) in `shared/ui/`; the "?" help panel (`app/layout/HelpPanel.jsx`) opens over any page. Today groups one card per story by kind. The Map (`/`) opens on one lead story shown as a card, the top row of one ordered list of today's stories; each row folds the story's map alerts under it, the alerts of no story sit in a closed row "Other alerts on the map", and an official alert at GDACS level Red gets its own line above the list. The order, the lead, the level and every line come from `index/today.json`; the map lights the lead story's countries (the newest step's country strongly), and a pin of a story shows the story's level. The router runs with `useTransitions={false}` and the nav pages' code preloads once the browser is idle, so moving between tabs never shows the loading mark (`app/App.jsx`). The Board link shows to every visitor wherever a board backend is configured (top bar; on a phone, the "?" panel's page list for a signed-out visitor). A judged link between two stories is drawn by one sign (`shared/ui/LinkSign`: a solid square for this story, an arrow, a striped square for the other story, with the places); only medium and strong links carry it, weak ones keep their words, and the link words are "feeds into" and "fed by" with strength bars. It shows on the story page, Home cards, the map's story card, the country sheet, the Stories web list and board rows.
- `worker/` + `wrangler.jsonc`: the Workers Static Assets site (`globalperspective-site`). It has served `globalperspective.net` since the cutover on 2026-11-14 (a Custom Domain; the front Worker still sits in front of it).

**Invariant:** imports flow `app -> features -> shared`. ESLint `no-restricted-imports` fails a `shared/` file that imports `@/features` or `@/app`, and a `features/` file that imports `@/app`. Another feature is imported only through its index (`@/features/<name>`); tests and lazy `import()` are exempt. Feature-to-feature imports must not form a cycle (`quality/check_feature_cycles.mjs`, run by pre-commit with the other `quality/check_*.mjs`).

**Invariant:** imports inside `src/` use the `@/` alias. The exceptions are the few files that Node tooling outside `src/` imports by relative path; they carry a header comment saying so.

### Edge: `cloudflare/front-worker/`
The repo copy of the `globalperspective-rss` Worker that fronts production (`production/worker.mjs`), the captured baseline (`baseline/worker2.mjs`) and the candidate wrapper (`candidate.mjs`). Details and upload steps are in [cloudflare/front-worker/README.md](../../cloudflare/front-worker/README.md).
- **Public data paths (`/data/*`):** SigV4-signed read-only proxy to the private world bucket. Live `DATA_ALLOWED` serves `world/*.json`, `situations/state/*.json`, `stories/state/*.json` and `record/views/*.json`. Under decision [0070](../decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md) (**built, not released**), `stories/state/*.json` is removed from `DATA_ALLOWED` (returning 404 like any unlisted path; only `newsAgent` reads `stories/state/` directly from S3), leaving `world/*.json`, `situations/state/*.json` and `record/views/*.json`.
- **AI crawler & bot pre-rendering (`BOT_PATTERNS`):** serves pre-rendered HTML for documented search engines, link previews and AI crawlers/assistants from the record's public views while `manifest.builtAt` is under 9 hours old (falling back to read-API actions where backed). Under decision [0070](../decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md) (**built, not released**): adds `exasearchbot` and `exauser`; renders every story page (`/weekly/thread/:id`, analysed or unanalysed) with `stepCount`, `dropRedatedRepeats`-filtered steps, outlets + links (Option 5A), stored `publishedAt` dates only, `writtenLate` notices, separated `Model judgment` and the 150-question unlock note; adds full crawler pages for `/today`, `/weekly` (from `index/weekly.json`) and `/weekly/countries` (from `index/countries.json`, 30-day briefing cutoff); and emits `<link rel="alternate" type="application/rss+xml" href="https://globalperspective.net/rss">` in every pre-rendered `<head>`.
- **Sitemap (`/sitemap.xml`):** live production serves the 21-URL static file packaged on `globalperspective-site`. Under decision [0070](../decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md) (**built, not released**), the front Worker generates `/sitemap.xml` dynamically from live views while `manifest.builtAt` is under 9 hours old: the fixed public paths (kept in step with `scripts/sitemap.mjs`), every country in `index/countries.json`, and every non-alias story in `index/active.json` with `stepDays >= 2` (omitting one-day stories), falling back to the packaged static `/sitemap.xml` if views are stale.
- **Other edge routes:** `/rss` proxies the read API's `rss` action (repaired in decision [0070](../decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md), **built, not released**: newest-first, whole-sentence `<= 700`-char descriptions, `&amp;`-cleaned URLs, `primary`-first outlets with stored `publishedAt` only, `writtenLate` and AI-headline attribution); `POST /api/errors` forwards browser errors to `newsClientErrors` (dropping `DATA_CENTRE_ASNS`); real 301s for retired addresses; SPA fallback (200 for `APP_ROUTES`, 404 otherwise).

### Operator tools
- `scripts/`: `lambda.sh` (diff, package, deploy, rollback one Lambda, driven by functions.json, load-checking staged packages via `verify-lambda-package.mjs`), `audit-lambda-drift.sh`, `errors.mjs`, `gen-pipeline-blocks.mjs`, `sitemap.mjs` (static sitemap generator + route indexing table), `count-ai-visits.mjs` (read-only Cloudflare GraphQL daily AI visit counter writing `.board/ai-access/visits/YYYY-MM-DD.tsv` — **built, not scheduled yet**, decision [0070](../decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md)), and on-demand checks (`link-crawl.mjs`, `auth-guard-check.mjs`, `contract-check.mjs`, `situations-log.mjs`, `check-shared-sync.mjs`).
- `cli/`: the public `global-perspectives` (`gp`) terminal CLI (`1.3.1` **built, not published** under decision [0070](../decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md): `gp thread <id>` reads public `stories/<id>.json` for both analysed and unanalysed stories; `gp countries --json` reads `index/countries.json`).
- `quality/`: the style and doc ratchets (`check_*.mjs`: colour literals, shared blocks, px, feature cycles, docs, links, AWS inventory), `boot_tokens_guard.mjs`, and offline eval helpers (`quality/analysis/`, `SEVERITY_CODEBOOK.md`). The gate: `npm run verify` in the frontend is `eslint .` then `vitest run`; the pre-push hook (`.githooks/`) runs it when frontend files are in the push, the pre-commit hook runs offline frontend style/boot ratchets when frontend `src` css/js/jsx is staged and `check_docs`/`check_links`/`check-shared-sync` when backend or docs are staged (`check_aws_inventory.mjs` runs on demand), and `deploy.sh` runs verify and `npm run test:hosting` before it builds.
- `predictions/`: `settle-correct.js` (list settled and due questions; correct a verdict with a reason), `verify-draw.mjs`.
- `backend/<group>/cli/`: operator CLIs next to their Lambdas: `distribution/cli/`, `pipeline/cli/threads.mjs` (list-joins, merge, split; print-only without `--apply`), `record/cli/` (note backfills, the history copy, day recovery, actor reconciliation, assignment benchmark).
- `deploy.sh` (repo root): frontend verify, build, package and release targets.

## Data flows
Times are UTC unless noted; exact cron expressions and ENABLED/DISABLED state come from `aws events list-rules` and `aws scheduler list-schedules`. Per-Lambda triggers, reads and writes are in each Lambda's README; the record's own writers and readers are in [ARCHITECTURE_TIMELINE.md](ARCHITECTURE_TIMELINE.md) section 6.

### 1. Topic selection and daily stories (DynamoDB)
```mermaid
flowchart LR
  s1[Scheduler InvokeGoogleGemini 04:15 12:15 20:15] --> a[newsIngest]
  nc -->|archive# rows, 14 days: stories we follow| a
  a -->|staging| nc[(NewsCache)]
  a -->|every article| ib[(S3 record/inbox/articles)]
  s2[Scheduler InvokeNewsAgent 04:25 12:25 20:25] --> b[newsAgent]
  nc --> b
  b -->|TOPIC, THREAD pointers| sp[(SummarizeAndPredict)]
  b -->|forecasts| pl[(PredictionLog)]
  b -->|entry notes| nt[(S3 record/notes)]
  s3[rule TriggerDailyAnalysis 04:40, TriggerNewsSystemsAnalysis 05:00] --> c[newsThreadAnalysis, newsSystemsAnalysis]
  sp --> c
  c --> sp
  c -->|story_analysis, link, web notes| nt
  sp -->|topics, today, thread_analysis, systems_analysis| px[newsReadApi]
  px --> pg["/today, /weekly, story pages (newest days)"]
```
`newsIngest` (three times a day) picks the day's topics with the LLM and stages them in `NewsCache`, after writing every fetched article raw to `record/inbox/articles/` (decision 0040). The picking step (decision 0063, live since 2026-11-19) first reads the `archive#` rows of `NewsCache` for today and the 14 days before and numbers one line per story (`followedStories`, `selection.js`: STORIES WE FOLLOW). The model picks events that start a story, move a followed story or are a measured change (`event_type: measure`), and names a followed story by number (`follows: "S12"`); code maps the number to `continues_thread` and `continues_topic` on the staged topic. An event that connects to no story is left out. Ten minutes later `newsAgent` writes each topic's summary, cause trace and forecast to `SummarizeAndPredict`, assigns story (`threadId`) ids (a topic with `continues_thread` joins that story first, any age; otherwise by title, then by keyword score in a 7-day window; `threading.js`), logs the forecast and writes the entry notes; `newsThreadAnalysis` and `newsSystemsAnalysis` then write per-story analysis and causal webs, as DynamoDB rows and as notes. `newsSelectionShadow` (`TriggerSelectionShadow`, 04:20/12:20/20:20, ENABLED) scores a candidate selector with the external "Jev" model and writes only `audit/selection-shadow/`; nothing reads it, and whether it continues is an operator decision. Detail: [backend/pipeline/README.md](../../backend/pipeline/README.md). The record's views carry the entries, analyses and links these produce; `newsReadApi` still answers what the views do not hold (today's topics, the home map's topic card, the board's pin titles, member extras).

### 2. Situations and the map (S3)
```mermaid
flowchart LR
  g[rule TriggerGdacsIngest every 20 min] --> gi[newsGdacsIngest]
  gi -->|inbox, corpus/gdacs| s3[(S3 world bucket)]
  h[rule TriggerSituationIngest hourly] --> si[newsSituationIngest]
  si -->|corpus, stories/state| s3
  t[rule TriggerSituationTracker every 30 min] --> tr[newsSituationTracker]
  s3 --> tr
  tr -->|situations/, world/latest.json| s3
  s3 -->|/data/world, /data/situations| w[Worker]
  w --> m["Map page /"]
```
No LLM except the headline classifier in `newsSituationIngest`. `newsGdacsIngest` is the only writer of the situations inbox; `newsGdeltConflict` writes `corpus/gdelt/` and nothing reads it since 2026-11-01; `newsSituationTracker` is the only writer of `situations/` state and `world/`. The map fetches `/data/world/latest.json` and `/data/situations/state/<id>.json` through the Worker. A merged situation keeps its oldest member's `threadId`, so each alert in `world/latest.json` also carries `leadThreadId`, the story its label names; the map links and groups by that (decision 0063). Detail: [backend/situations/README.md](../../backend/situations/README.md).

**Invariant:** each S3 prefix has one writer (DATA_STRATEGY.md §4). Add a writer only by changing that table first.

**Invariant:** `*.member.json` is never served. The Worker's member check is a stub that always refuses, so any key containing `.member.` returns 401 until a real JWT check exists.

### 3. Forecasts and the track record
```mermaid
flowchart LR
  ag[Agent Lambda] -->|each forecast| pl[(PredictionLog)]
  ag -->|forecast and thread lines| fi[(S3 record/inbox/forecasts)]
  r[rule TriggerPredictionResolver 10:30 daily] --> pr[newsPredictionResolver]
  pl --> pr
  pr -->|verdict rows| pl
  pr -->|verdict lines| ib[(S3 record/inbox/verdicts)]
  pr -->|draw lines| dw[(S3 record/inbox/draws)]
  sr[newsStoryRecord] -->|views/track-record.json, forecasts/| rv[(S3 record/views)]
  fi --> sr
  pr -->|heartbeat| rv
  rv -->|Worker| tp["/track-record"]
  rv -->|settle check| fm[newsFreshnessMonitor]
```
The agent logs each forecast to `GlobalPerspectivePredictionLog` and to `record/inbox/forecasts/`. `newsPredictionResolver` runs the forecast loop (decision 0038): nightly verdicts from the record's own facts, a weekly committed random draw of 22 pre-registered questions that the public track record scores, and (decision 0055) sampled questions checked first, with "record gap" voids counted apart. `newsStoryRecord` turns verdict and draw lines into facts and builds `record/views/track-record.json`, which the track-record page reads with no fallback (decision 0044). The commitment state (`SEED#`, `SAMPLE#`, `Q#`, `SETTLE#`) stays in the prediction log. Yes, no and void verdicts are final at once (decision 0034); the operator appends a correction with `predictions/settle-correct.js`. Design and constants: [ARCHITECTURE_FORECAST_LOOP.md](ARCHITECTURE_FORECAST_LOOP.md); Lambda detail: [backend/predictions/README.md](../../backend/predictions/README.md). The snapshot path (`newsPredictionsSnapshot`, the `prediction_snapshot` and `prediction_track_record` actions) was removed 2026-11-01.

### 4. Country risk and living analysis
```mermaid
flowchart LR
  f[Scheduler Fact, Mondays JST] --> fu[newsCountryFactsUpdater]
  fu -->|FACTS| d[(SummarizeAndPredict)]
  c[Scheduler countryIntelliegence 05:15] --> ci[newsCountryIntelligence]
  d --> ci
  ci -->|COUNTRY, HISTORY| d
  ci -->|country notes| nt[(S3 record/notes)]
  dr[rule TriggerDriftCorrector 05:30] --> dc[newsDriftCorrector]
  d --> dc
  dc -->|DRIFT, DRIFTLOG| d
  dc -->|drift notes| nt
  nt -->|countries views| cv[(S3 record/views)]
  cv --> cp["/weekly/country/:name"]
  d -->|country_history, country_facts| px[newsReadApi]
  px --> cp
```
`newsCountryFactsUpdater` (weekly) writes Wikidata and ACLED facts; `newsCountryIntelligence` (daily) writes each country's analysis and a dated history; `newsDriftCorrector` (daily) grounds any move in tier, score or trajectory in a real archived event and writes a note. The original analysis is never overwritten, and no pipeline Lambda runs a web search. The country pages read the country views; member drift depth, country facts and the corrections ledger stay on the proxy actions. Detail: [backend/pipeline/README.md](../../backend/pipeline/README.md).

Risk tiers are 0-24 low, 25-49 moderate, 50-74 elevated, 75-100 high: `src/shared/lib/riskTiers.js` on the frontend, `tierFromScore` in `backend/shared/src/riskDimensions.js` on the backend (`world/tier.js` wraps it).

**Invariant:** a risk tier is never a traffic-light colour. Risk shows as a number, a tier word and a ring weight; the `--tier-*` tokens are neutral greys that get brighter with the tier, and `TierChip` has no fill. vitest fails if a `--tier-*` token gets a hue (`shared/styles/__tests__/tierNeutral.test.js`) or `TierChip.css` gets a background (`shared/ui/__tests__/blocks.test.jsx`).

### 5. Briefs, email and distribution
```mermaid
flowchart LR
  w[rule TriggerWeeklyBrief Sunday 06:00] --> wb[newsWeeklyBrief]
  wb -->|WEEKLY_BRIEF| d[(SummarizeAndPredict)]
  e[rule TriggerWeeklyEmailSend Sunday 14:00] --> es[newsEmailSender]
  d --> es
  u[(UserPrefs)] --> es
  es -->|Resend| sub([Subscribers])
  l[Scheduler InvokeLinkedIn, InvokeDev JST] --> po[newsPostLinkedin, newsDailyBrief]
  d --> po
  po -->|newsPostLinkedin| soc([LinkedIn, Bluesky])
  po -->|DAILY_BRIEF| d
  d -->|actions| px[newsReadApi]
  px --> bp["/briefings"]
  rv[(S3 record/views/briefs)] -->|while fresh| bp
```
`newsWeeklyBrief` (Sunday 06:00) and `newsDailyBrief` (daily, JST) write the briefs to DynamoDB and, since decision 0048, as `daily_brief` / `weekly_brief` notes into the record; `newsStoryRecord` builds the brief views, which `/briefings`, the Worker's bot pre-render and the email sender read first (decision 0054), falling back to the DynamoDB rows. `newsEmailSender` weekly mode (Sunday 14:00) sends through Resend to subscribers with `digestOptIn`, logging each week so it is never sent twice; its `breaking` and `drift_alert` rules are DISABLED. Breaking alerts are paused (operator, 2026-11-06, for a redesign): `newsBreakingAlert` has `DRY_RUN=true` and its rule `TriggerBreakingAlert` is DISABLED. Before the pause it emailed each detection to one operator address only (7 proposals, none confirmed), and an alert shows on the site only after the operator confirms it (`review.js`); the bell and strip were unmounted in frontend release 9 (commit 431fc4b1, bundle index-De4cN7vP, served 2026-11-06 00:27 JST). Subscriber breaking and drift emails stay DISABLED, and the weekly email is unchanged. Alerts are separate from verdicts, which have no human gate. `newsPostLinkedin` posts to LinkedIn and Bluesky. The post picture is the story card, drawn from the story's public record views (`storyCardPost`, which GETs the views from the site; a link card frames the two linked stories first, and a link between stories in the same places does not lead the picture, the forecast does). The post text carries our story forecast (LinkedIn in full, Bluesky as fits). The Bluesky picture embed carries the card's own shape (1200 x 630) and the link is a link facet. The old world-map picture stays as the fallback when no card can be drawn. The daily brief, country briefing and drift note call `llm.js` with `json: true`, so an unreadable JSON answer is asked once more (LLM providers below). Detail: [backend/distribution/README.md](../../backend/distribution/README.md).

**Invariant:** user-facing sends are switched on only by the operator. A disabled email rule stays disabled until an explicit decision.

### 6. Analysis Studio (retired) and the country sheet
The lens Studio is gone from the site (decisions 0030, 0033). `/analyze?stories=<id,...>` redirects to the first id's story page when it is a thread id (`thread-...`), otherwise to the countries list (`app/LegacyRedirects.jsx`; the front Worker sends the same as a real 301 and never bot-renders `/analyze/s/*`). Kept:
- Shared-run pages: `newsSharedAnalysis` still serves shares from `GlobalPerspectiveShares` (read by id is public, `noindex`); the SPA renders them at `/analyze/s/:id` so links already out there work. The site can no longer create a share.
- `newsAnalyze` and the prompt, validator and context libraries in `src/features/analysis-studio/lib/`: no page calls them; the share Lambda copies some (checked by `scripts/check-shared-sync.mjs`) and the offline eval harness in `quality/analysis/` imports them.
- The country page (`/weekly/country/:countryName`) is the "sheet": fact and judgment marks on every section, a computed "What we don't know", Copy as text, Print and a private "Your view". It reads stored data only; no model runs on view.

**Invariant:** the deployed `newsAnalyze` differs from `newsAnalyze/src/` (the repo carries parked credits code). Never deploy the repo file over it without a fresh go-live decision; `lambda.sh` refuses functions marked `deployBlocked` in functions.json.

### 7. Billing (Polar)
`newsPolarBilling` (Function URL): the Polar webhook, `create_checkout` and `get_membership` write and read `tier` and `subscriptionStatus` on the user's row in `GlobalPerspectiveUserTable`. Credit packs are parked (decision 0002). Detail: [its README](../../backend/membership-studio/newsPolarBilling/README.md).

### 8. The record
The site's memory is one append-only record in the world bucket (`record/`): **facts** (what happened, appended nightly with no model by `newsStoryRecord`, from 2026-03-07 after the history copy of decision 0047), **readings** (what it meant, written weekly with hindsight by `newsRecordReview`, citing facts), **notes** (what a model wrote about something the record names, one writer per subtype through shared `notes.js`, decision 0042) and **views** (rebuilt from the three by `newsStoryRecord`, the only builder; served through the Worker at `/data/record/views/`; rebuilt after every ingest and brief, decision 0050, with today's entries as provisional until the nightly run). Nothing is edited in place. Other writers never write facts: they append to inboxes that `newsStoryRecord` converts. Each non-article entry of a story view carries `role` (`start`, `move`, `measure` or null), stamped by `newsStoryRecord` over the whole story before the 400-entry cap (decision [0063](../decisions/0063-story-kinds-start-move-measure.md), live since 2026-11-19). The builder also stamps the story's step facts (`stepCount`, `stepDays`, `firstStep`, `newestStep`) and, from the weekly review's `name` reading, a short `name` (decision [0065](../decisions/0065-story-name-from-the-weekly-review.md); null until the review names the story). `index/today.json` carries, besides each entry's `storyId` and `role`, a `stories` map of one card per story (with `editionRole`, `alsoToday` and the watch questions) and `latest.roles`, the edition's count of stories by kind. For the home page's first screen each card also carries `read` (when the story's read was written, the steps since, whether it is behind), `move` (the last change of the read's score, with the change note that explains it), `stepDates` and `watchDated` (the watch questions that name a date), and the file carries `firstScreen` (`leadId` and `order`). Pages show all of these and never compute them (decision 0058 rule 7). Pages read the views first and keep the old action as a fallback when `manifest.json` `builtAt` is over 9 hours old or a view does not hold the answer (`shared/api/viewsFresh.js`); the remaining readers and what step 5 waits on are in [STEP5_AUDIT.md](STEP5_AUDIT.md). The board (`newsBoard`) keeps boards in `GlobalPerspectiveSavedItems` as `board#<id>` and reads the views.

Story stamp and themes (decision [0058](../decisions/0058-one-story-description-regions-themes.md), deployed 2026-11-14): `newsStoryRecord` stamps every story with one set of fields (`storyStamp.js`: title, `line`, cleaned `iso3`, `regions`, `tier` with `riskAt`, `lastEntryAt`, `category`, `themeId`) on the index rows, the story view, `index/web.json` and `index/analyses.json`. Regions come from one table, `backend/shared/src/regions.js` (10 board regions); `newsBoard` presets import it. Two more views are built with the rest: `index/themes.json` (groups of 3 or more stories joined by judged links, `themes.js`) and `index/regions.json` (one entry per region). The public board reads `index/themes.json` (decision 0066, `features/board`); nothing reads `index/regions.json` (no frontend code, no Lambda), and 0058's later steps (other pages on the shared fields, the guard, coverage) are not built. A story view also carries `primaryIso3` (and its newest step does), and a survivor's links view holds the links of the stories merged into it, so a merged story keeps its link line. Under decision [0070](../decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md) (**built, not released**), `newsStoryRecord` omits third-party outlet `snippet` excerpts from public `stories/*.json` and `index/today.json` (while keeping `snippet` on private `entry` facts for `newsPredictionResolver`) and preserves valid per-source `publishedAt` timestamps on new `entry` facts and story views.

Design, ten stages, object model and open items: [ARCHITECTURE_TIMELINE.md](ARCHITECTURE_TIMELINE.md). Decisions 0035 to 0070: [decisions/README.md](../decisions/README.md). Rebuild test: `backend/record/newsStoryRecord/scripts/rebuild-test.js`.

## Links, identity and product rules
### One link system
Every reader destination has one canonical address built by one module (`shared/lib/links.js`, backend mirror `backend/shared/src/links.js` for emails, guarded by `scripts/check-shared-sync.mjs` and the `check_links.mjs` ratchet). `<EntityLink kind id>` in `shared/ui` renders the link and hover preview. Pages never build paths by hand.

| Entity | Key | Address |
|---|---|---|
| Story | `threadId` (stable; topic ids change every run) | `/weekly/thread/:threadId` |
| Country | ISO3 | `/weekly/country/:displayName` (the page resolves aliases and codes and redirects to the canonical name) |
| Situation | situation id (country + thread) | `/?focus=<id>`; no thread: link its country |
| Map focus | story / country | `/?story=<threadId>`, `/?country=<ISO3>` |
| Forecast | `qid` | `/track-record?q=<qid>`, inline `#q-<qid>` on the story page |
| Briefing | date / week | `/briefings?date=YYYY-MM-DD`, `/briefings?mode=weekly&week=YYYY-MM-DD`; old `/daily`, `/weekly-brief` get real 301s from the Worker |

Country identity: one source, `backend/shared/src/iso3Names.json` (`{name, aliases[]}`), one resolver `resolveCountry(text) -> {iso3, name} | null`. Display names are short ("UAE", "DR Congo"). Non-countries (Strait of Hormuz, West Bank) are plain text; a place inside one country links to that country.

### Hosting and the Cloudflare cutover
Since 2026-11-14 (07:49 UTC) `globalperspective.net` is a Custom Domain of the Worker `globalperspective-site` (Workers Static Assets; `wrangler.jsonc`, `worker/index.js`). The front Worker `globalperspective-rss` and its two routes (`globalperspective.net/*`, `globalperspective.net/rss*`) are unchanged and still in front: RSS, bot pre-render, `/data/*` and the redirects stay there, and its pass-through fetches for the shell and files now reach the site Worker. GitHub Pages (`docs/` on `main`) no longer serves the domain; it stays as the fallback and is not retired. `www` is a proxied CNAME still pointing at `benben05059997.github.io`; the `www` to apex 301 is a Cloudflare Redirect Rule and does not depend on Pages. The decision, the captured DNS record and the rollback steps are in decision [0019](../decisions/0019-frontend-hosting-two-worker-cloudflare.md). Worker details: [cloudflare/front-worker/README.md](../../cloudflare/front-worker/README.md).
- Site Worker config: `html_handling` and `not_found_handling` are `none`, `run_worker_first` is true; `worker/index.js` gives extensionless navigations the app shell and leaves a missing script, style, image or blog page as a real 404 (empty body, `no-store`). It answers `x-robots-tag: noindex` on `workers.dev` only. A candidate (`globalperspective-site-candidate`) exists on `workers.dev`; it cannot show the map, because it does not serve `/data/*` and the API rejects its origin.
- Releases: `./deploy.sh --target production` packages and uploads a new version of `globalperspective-site`. It refuses uncommitted packaged source and a HEAD not contained in `origin/main` (`scripts/release-site.mjs`), and `BOARD_ENDPOINT` is a required `config.js` field in `scripts/prepare-site-assets.mjs`. After the smoke checks, `--target mark-verified` records the last good artifact and Worker version in `.site-releases/last-verified.json`. Release records and rollback archives live only in the git-ignored `.site-releases/`.
- Observation window (started at the cutover; 48 hours plus one verified release; Pages is never retired automatically): releases go only to Cloudflare (no dual publish; decided 2026-11-14). Pages keeps the build from commit `a44c59b4` as an emergency copy, so a fallback to Pages would serve that older build. Retiring Pages needs an operator yes.
- Rollback: a release is rolled back by restoring the previous Worker version (a Worker rollback restores a version and its assets, not DNS, deleted secrets, changed bindings or data). The cutover is rolled back by removing the Custom Domain and adding CNAME `@` to `benben05059997.github.io`, Proxied, TTL Auto; there is a short gap (Cloudflare will not replace an existing record in one step, so the cutover itself had a gap of about 7 to 14 seconds where `/` answered 530).
- What packaging reads from `docs/` and what it generates (`scripts/prepare-site-assets.mjs`): it copies the Vite `dist/` and reads three things from `docs/`: `config.js` (operator-owned, validated against the required fields), the blog pages listed in `REQUIRED_BLOG_FILES` (`scripts/sitemap.mjs`, from `docs/blog/`) and `WHITEPAPER.md`. It generates the static fallback `sitemap.xml` from the `<Route path>` values of `App.jsx` and the blog list (`sitemapXml`, `readAppRoutes` in `scripts/sitemap.mjs`); every fixed-address route is classified once in `ROUTE_INDEXING` (indexed addresses or not indexed), and a route missing from that table makes packaging fail. `version.json` (commit and build time) comes from the Vite build, and a package without it is refused. `docs/sitemap.xml` is no longer read; the legacy Pages release writes it from the same generator. This packaging (`f01e3c53`), the feed link in the shell and the front-Worker changes of 2026-12-07/08 went live with the release of 2026-12-14 (commit `8ca2a884`): the served `/sitemap.xml` is currently that 21-URL static file and `/version.json` answers. Under decision [0070](../decisions/0070-ai-access-crawler-pages-sitemap-rss-and-clean-views.md) (**built, not released**), the front Worker intercepts `/sitemap.xml` to add briefed countries (`index/countries.json`) and active stories with `stepDays >= 2` (`index/active.json`) while `manifest.builtAt` is fresh, keeping `scripts/sitemap.mjs`'s static output as the fallback.
- Not done yet: retiring Pages (operator yes). `docs/` cannot be deleted first, because packaging still reads `docs/config.js`, `docs/blog` and `docs/WHITEPAPER.md`; they have to move out of `docs/` first.
- Header differences from Pages, not faults: the shell, blog, sitemap, robots and `config.js` now send `cache-control: public, max-age=0, must-revalidate` (Pages sent max-age 600 or 14400), and no longer send `access-control-allow-origin: *`.
- The `next.globalperspective.net` chained test was waived by the operator on 2026-11-14: the browser origin does not change, so the Firebase, API CORS and Maps allow-lists were expected to need no change. The first chain test was production itself; the operator reported sign-in working, and the home map and the Google Maps views passed a signed-out browser check the same day.
- Each of these needs a fresh operator yes: candidate upload, front-Worker patch, every production release, every Pages push, retiring Pages, changing DNS or the Custom Domain, the Firebase authorized domains.

## Cross-cutting concerns
### Auth
Firebase Authentication in the browser (`src/shared/contexts/AuthContext.jsx`: email magic link and Google). `App.jsx` wires `getIdToken` into `restProxy.js` (`setAuthProvider`), which sends `Authorization: Bearer <id token>`. Lambdas that need identity verify the token themselves (Google's securetoken certs, RS256, issuer for `FIREBASE_PROJECT_ID`): `newsAnalyze`, `newsPolarBilling`, `newsSavedItems`, `newsRecommend`, `newsReadApi`, `newsSharedAnalysis`, `newsBoard`.

**Invariant:** public data never needs sign-in. No proxy action requires auth; `newsReadApi` only reads the tier best-effort (falling back to `free`) to shorten two member extras (`country_history` drift notes, `corrections_feed`). Record views carry no member data: the country view holds only the newest drift note. Frontend data hooks must not gate on `user`; membership limits are enforced server-side.

### Runtime config
`docs/config.js` is operator-owned and loaded at runtime; it sets the `window.*` endpoints and keys (proxy, share, billing, saved items, prefs, client errors, board, `FIREBASE_CONFIG`, `GOOGLE_MAPS_API_KEY`). None is bundled into the build. Local dev uses `frontend/public/config.js` (template `public/config.example.js`).

### Endpoints and CORS
`newsReadApi` is behind API Gateway (REST API `NewsSensitiveProxyRestAPI`, `GET`/`POST /proxy`) and dispatches on `action`. The other browser-facing Lambdas use Function URLs (list: `scripts/functions.json`).

**Invariant:** a Function URL gets CORS from exactly one place. If the code emits `Access-Control-Allow-Origin` (`newsPolarBilling`, `newsAnalyze`, `newsSharedAnalysis`), the Function-URL CORS config stays empty; if it does not (`newsSavedItems`, `newsRecommend`, `newsClientErrors`, `newsBoard`), the config must be populated. Both at once sends a duplicate header and the browser fails with "Failed to fetch". Grep the source before touching either side.

### LLM providers
Every LLM-calling Lambda calls its model through shared `llm.js` (`newsAnalyze`, parked, keeps its own client); the model is the live env value (job-by-job list: [COSTS.md](COSTS.md) section 4). The provider is part of that value: a bare name such as `deepseek-flash` is DeepSeek (`api.deepseek.com`), and `anthropic:claude-sonnet-5-5` or `anthropic:claude-haiku-5-5` is Anthropic (`api.anthropic.com`, called directly with `fetch`, key `ANTHROPIC_API_KEY`); decision 0059. Both providers are supported; every scheduled job runs on Claude since 2026-11-16, and DeepSeek stays in the code and the env as the way back (only parked `newsAnalyze` still calls it). There is no automatic fallback; a job is moved by changing its env value, and back the same way. For Anthropic calls with `json: true`, `llm.js` sends one more identical request when a complete answer does not parse (decision 0060); a cut-off answer is not retried, so output caps matter more on Claude (0060 lists the ones raised). `newsSelectionShadow` is the exception (external "Jev" scorer).

**Invariant:** env names lie. `GROK_*` and `XAI_*` keys hold DeepSeek settings (`GROK_MODEL` holds the model of any provider); read the live value (`aws lambda get-function-configuration`), never infer the provider from the name.

### Cost and usage logs
There is no central cost store. Callers of `backend/shared/src/llm.js` (`newsAgent` included) and `newsSelectionShadow` `console.log` a `[usage]` JSON line (function, step, model, tokens) into CloudWatch Logs. `newsModelGuard` turns a fixed daily-burn constant (`DAILY_BURN_USD`, measured once from these logs on 2026-10-18) into a runway estimate in its balance alert; `newsAnalyze` logs no usage.

### Monitoring
Alert email goes through SNS `GlobalPerspectiveAlerts`, and the operator cut it back on 2026-11-06 because `/ops` shows the same facts: `newsModelGuard` (DeepSeek balance, retired DeepSeek model ids; it does not watch Anthropic) is the one email kept; `newsFreshnessMonitor` still publishes (rule ENABLED, read 2026-12-06) and is to be disabled once `HEAL=on` (planned, not done); `newsErrorDigest` is DISABLED (the Quality panel's client-errors check replaces it); `newsSourceAudit` still runs and logs but has no `SNS_TOPIC_ARN`, so it emails nothing. What each watches is in [backend/monitoring/README.md](../../backend/monitoring/README.md). `newsHealth` (live since 2026-11-04; hourly, no model, no alerts) writes the public pipeline panel `record/views/health.json` and the private money panel `monitoring/ops.json`, which only `newsReadApi` action `ops` serves, to the uids in `OPS_OPERATOR_UIDS` ([ARCHITECTURE_OPS.md](ARCHITECTURE_OPS.md)). With `HEAL=on` it also re-runs a missing day's agent once and, failing that, invokes the unscheduled `newsRecover` (group `record`, deployed 2026-11-06; rebuilds the day's raw articles from GDELT and Wayback, no model); `HEAL` is `dry` (read 2026-12-06; to be set `on` after a dry tick is reviewed). The money panel's model-spend key is `models` (2026-11-27, "AI models", every provider), live with `newsHealth` and the site release of 2026-12-06.

Global Perspectives has no CloudWatch alarms (read live with `aws cloudwatch describe-alarms`): the per-function, proxy, DynamoDB and situation-tracker alarms were removed 2026-11-02 to 2026-11-04 by the operator, who does not want pipeline alarms for the record, the review or LLM 402 / insufficient balance. Do not propose them. Billing: `AWS-Bill-Over-5-Dollars` (us-east-1) and budget `Monthly-AWS-Budget` ($20) notify by email. `PPA*`, `ppa-*` and `so-v3-engine` alarms and `ppa-alerts` belong to other projects in the account. Known behaviour: stages swallow LLM errors, so Lambda `Errors` can stay 0; expected refusals (LinkedIn `429 share limit`, "no new topics") count as errors. Capacity, IAM or code changes are operator-asked work (CLAUDE.md, Authorization). Active checks (the `scripts/` list above) are run by hand; there is no CI by design.

### Deploy
- Frontend: `./deploy.sh` with no target verifies, builds and packages locally, nothing more. `--target candidate|production` uploads to the Cloudflare site Worker (`production`, the live site, refuses uncommitted packaged source or a HEAD not in `origin/main`, `scripts/release-site.mjs`); releases are not also published to Pages; `--target stage-pages` and `--target legacy-pages` are emergency fallback tools only, until Pages is retired. Each upload target needs explicit operator approval. Details: `.claude/skills/deploy-frontend/DEPLOYMENT_NOTES.md`.
- Lambdas: `scripts/lambda.sh <name> diff|package|deploy|rollback` packages `<dir>/src` from functions.json (no node_modules unless the live zip ships them, no tests), verifies the staged package loads without missing modules (`scripts/verify-lambda-package.mjs`), checks differing/deployed-only files against git's object store (diff exits `0` identical, `1` repo-ahead, `3` deployed-only; deploy refuses exit `3` unless `--force`), backs up first, and refuses `deployBlocked` functions. `scripts/audit-lambda-drift.sh` is the read-only fleet-wide diff.
- Quality & tooling checks (`quality/`, `scripts/`): `quality/check_docs.mjs` caps `START_HERE.md`, `CLAUDE.md` and frontend feature READMEs at 80 lines (excluding generated pipeline blocks) and checks `README_SECTIONS`; `quality/check_aws_inventory.mjs` skips (`0`) only if `aws` is absent (credential/network errors exit `2`, drift exits `1`); `quality/boot_tokens_guard.mjs` forbids retired `--c-*` tokens and allows only `rgba(95,212,255,0.28)` outside token fallbacks in `BootLoader.css`; `scripts/deploy-pages-legacy.sh` strips `docs/assets/*.map` and keeps `docs/404.html` byte-identical to `docs/index.html`; `scripts/replay-news-grouping.mjs` uses each situation's final `evidence.headlines` URLs, so replayed merges can appear earlier than live, never later.
- Worker: code-only updates through the Cloudflare API that keep its routes, bindings and secrets (see `cloudflare/front-worker/README.md`); never a bare `wrangler deploy`.

**Invariant:** `docs/` is build output. Never hand-edit it; change `global-perspectives-starter/frontend/src` and rebuild. `docs/config.js` is the one operator-owned file in it.

**Invariant:** the deployed zip may differ from the repo. Diff first before editing or deploying any Lambda.

**Invariant:** environment variables are a second deploy surface. Features turn on and off by env alone (for example `DRY_RUN` on `newsBreakingAlert`, `NOTES_PREFIX` on the note writers, `REVIEW_CONCURRENCY` on the review). When changing env, fetch the full map, merge, and write it back whole.

## Deliberately absent
- No read paywall: content is free; membership buys following countries and deeper history.
- No Amplify, no CI, no secrets manager (Lambda env holds secrets by choice).
- No direct browser access to S3, and no public bucket.
- No economy product (decision 0049): no `/economy` route, tab, FX box or markets read actions; `GlobalPerspectiveMarkets` is deleted. The `ECON#THREAD#`, `PAIR#` and `WEEKLY_MARKETS#` rows in `SummarizeAndPredict` are gone too (none in the key scan, read 2026-12-06); the backup is under `backup/economy-2026-10-31/`.

## Tables and storage
DynamoDB holds the user tables, a few operational tables (`GlobalPerspectiveBreakingAlerts`, `GlobalPerspectiveClientErrors`, `NewsProject-linkedin-posts`, the `EMAILLOG#` rows) and the commitment state in `GlobalPerspectivePredictionLog`; those stay. The world tables (`NewsCache`, `SummarizeAndPredict`, the `PRED#` rows) are still live and read until step 5 retires them; `GlobalPerspectiveMarkets` was deleted 2026-11-01. The private S3 world bucket holds everything computed about the world. Rules and prefix owners: [DATA_STRATEGY.md](DATA_STRATEGY.md); per-table fate and order: [STEP5_AUDIT.md](STEP5_AUDIT.md).
