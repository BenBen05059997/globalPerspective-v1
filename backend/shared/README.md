# backend/shared

One copy of the helpers several news Lambdas use. Not a Lambda and not a layer: each Lambda reaches
these files through its committed `src/_shared -> ../../../shared/src` symlink, and
`scripts/lambda.sh package|diff` stages `src` with links followed, so the zip carries real files
under `_shared/`. An edit here changes every Lambda that requires the file on its next deploy.

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → **4 One reader** → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → 9 Delivery → 10 Watch
This folder is stage 4: world/, the only reader of the raw tables, plus the shared rules, the actor table and the S3 helpers. Timeline: writes no facts or readings; every other stage reads raw tables only through world/. See [ARCHITECTURE_TIMELINE.md](../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Modules (`src/`)
Who uses what: `git grep "_shared/" -- backend` (record CLIs require `../../shared/src/...` directly). The "used by" notes below
are a guide, not a list, and use folder names: `newsPostDevTo/` deploys as `newsDailyBrief`, `newsSensitiveData/` as `newsReadApi`,
`newsInvokeGemini/` as `newsIngest` and `NewsProjectInvokeAgentLambda/` as `newsAgent` (`scripts/functions.json`).

LLM and time
- `llm.js`: `chat()` over fetch, no deps. Providers `deepseek` (OpenAI-style; `GROK_API_URL`, fallback
  `https://api.deepseek.com`, key `XAI_API_KEY`; legacy names, DeepSeek values), `anthropic` (native Messages API, key `ANTHROPIC_API_KEY`;
  decision 0059), `openrouter`, `gemini`, `other`. A model value with a known-provider prefix, `anthropic:claude-haiku-5-5`, picks the provider
  and the prefix is stripped; a bare model keeps the caller's `provider` (default `deepseek`). Each provider reads only its own key. Thinking is off
  unless asked; Anthropic gets no temperature/top_p and, with `json`, a JSON instruction in the system text; `jsonText(text)` cuts the JSON part out of an answer for callers that ask for JSON in the prompt only. Transport failures retry with
  backoff, 4xx never; an Anthropic `json` answer that is complete but does not parse gets one more identical request (the second answer is returned as is; a cut-off answer is not retried). `timeoutMs` (default 120 s, below the shortest model-calling function, newsDriftCorrector at 180 s) limits the whole call: every attempt gets the time left, and a retry or the JSON re-ask is made only while half of the limit is left. `chat()` returns an answer cut off at the token limit as it is, with `finishReason: 'length'` (Anthropic: stop reason `max_tokens` or `model_context_window_exceeded`); a job that stores answers passes the result to `failIfCutOff(r, item)`, which logs `[llm] cut-off job=<function> item=<id or ->` (the id on one line, 80 characters at most) and throws an error marked `cutOff: true`, so the item fails for that run and no partial text is stored (the topic selection of `newsInvokeGemini` salvages whole topics on purpose and does not call it). Every request prints a `[usage]` line (Anthropic usage is mapped to `prompt_tokens` / `completion_tokens`; `latencyMs` is the time since the call began, so a call's last line holds its whole duration). Used by the
  Lambdas that call a model, `newsAgent` included.
- `dayZero.js`: `keepDayZero` (an entry counts as today only if it was archived today, UTC) and `archiveRowKey(date)` (`archive#YYYY-MM-DD`, UTC). Used by the analysis and brief Lambdas and the read API. `archiveEntries.js`: `readArchiveEntries({days, getRow, project, onError})`, the archive walk (`today-archive`, then `archive#<day>`) of the thread, country, systems and weekly Lambdas.
- `archiveReads.js` (decision 0035 step 5d): the `ARCHIVE_READS=ddb|inbox|compare` switch for reading the archive from the entries inbox (`record/inbox/entries/DAY.jsonl`, under `ENTRIES_INBOX_PREFIX`) instead of NewsCache. `readMode`/`readBy` (the switch and the compare logging, also used by the agent's `inbox-reads.js`), `archiveRowReader({mode, prefix, ddbGetRow, readDay})` (a drop-in `getRow` for `readArchiveEntries`: `archive#DAY` and `today-archive` replayed from the inbox, compare on whole entries with the inbox side cut to 3 sources for `today-archive`), `s3EntriesDay(prefix)` (the world-bucket day reader, SDK required on first use). An unset prefix or unknown mode reads DynamoDB. Known compare difference: `today-archive` entries differ in `archivedAt` only, by about 0.15 s (the agent stamps `today-archive` and `archive#DAY` separately; the inbox matches `archive#DAY`); readers use it only for the 24 h cut-off, so it counts as clean.
- `firebaseAuth.js`: `makeFirebaseVerifier({projectId, logLabel})` -> `verifyFirebaseToken('Bearer <jwt>')` -> payload | null (RS256 alg, numeric exp, aud, iss, signature against Google's certs fetched with a 10 s limit and `res.ok` check; no firebase-admin). Used by `newsBoard`, `newsRecommend`, `newsSavedItems`, `newsSensitiveData`.
- `httpReply.js`: `httpReply(status, body)`, the JSON reply with Content-Type only (never a CORS header: the Function-URL CORS config owns CORS). Used by `newsClientErrors`, `newsSavedItems`, `newsRecommend`, `newsPostLinkedIn`. `jaccard.js`: `jaccard(setA, setB)` (`newsPostDevTo`, `newsDriftCorrector`).

Countries and places
- `countries.js` + `iso3Names.json`: the one country table (`{ISO3: {name, iso2, aliases[], places?[]}}`, short display names such as
  "UAE", "DR Congo") and its resolver: `resolveCountry(text) -> {iso3, name} | null`, `isCountry`, `parentCountry` (West Bank ->
  Palestine). Frontend copy: `shared/lib/countries.js` + `shared/data`.
- `resolveIso3.js`: `resolveIso3(text) -> {iso3, name}` (a place resolves to its country) and `iso3List(names)` for the Lambda
  writers; a thin wrapper over `countries.js`.
- `placeFilter.js`: real-country rule (`isCountryName` = the resolver), `canonicalName`, `usableCountryRecord`.
- `riskDimensions.js`: the 4-axis risk vector -> headline score and level (worst axis leads), and `tierFromScore`.
- `situations-core.js`: GDACS observation and situation fold (`buildSituation`, `coolSituation`, `buildStorySituation`; a threaded
  story's situation is `news#<ISO3>#<threadId>` with absorbed old ids in `aliases[]`). Pure, no AWS. Used by the GDACS ingest and the tracker.
- `links.js`: the site's page addresses for emails and posts, same rules as the frontend `shared/lib/links.js` (`storyHref`,
  `countryHref`, `mapHref`, `briefingHref`, `forecastHref`, `forecastAnchorId`, `todayHref`, `breakingHref`, `entityHref`) plus `absoluteUrl(path, site)`. `escapeHtml.js`: `escapeHtml(s)` (& < > "), the email renderers' text escape.

The record
- `record.js`: the record's and board's pure rules: `canonicalUrl`, `entryIdentity`, `sourceIdOf`, `actorIdOf`, `factId`, `noteId`,
  `sha1`, `pairKey`, `normalizeActor`, `stringTexture`, `PIN_BUDGET`, `pinBudgetOk`, `normalizeBoard`, `cheapGrounds` (shared
  actors, places and outlets, and score co-movement; never 'strong'). Used by `newsBoard`, `newsStoryRecord`, the selector's raw
  capture, `newsRecover`, `notes.js` and the record CLIs. Frontend mirror of the board block: `shared/lib/board.js`.
- `dropRedatedRepeats.js`: `dropRedatedRepeats(entries)`, the page's rule that a headline the archive re-wrote under a later date counts only on its earliest day. The same function text as the frontend's `shared/lib/dropRedatedRepeats.js` (checked by `scripts/check-shared-sync.mjs`); `newsStoryRecord` counts a story's steps after it.
- `placement.js`: where a fact sits in the record: `currentAssignments`, `placeEntries`, `resolveAliases` (latest assignment wins,
  merged stories fold into the survivor). One implementation for the `newsStoryRecord` views, `newsPredictionResolver` gather and
  `newsRecordReview` select. Pure.
- `s3json.js`: `makeS3Json({client, GetObjectCommand, PutObjectCommand, bucket})` -> `getJson`, `getJsonEtag`, `putJsonIf`,
  `putOnce` (`If-None-Match: *`), `putLatest`, `getLines`, `appendLines` (JSONL append with eventId dedupe and an If-Match retry).
  The client is injected so it tests without the SDK. Used by the record writers and readers, the note writers, the agent, the selector,
  the resolver, the review, `newsRecover`, `newsBoard`, `world/` and the record CLIs.
- `manifest.js`: `makeManifest(s3json).addDays(key, dates)`, the conditional day-manifest rewrite (412 re-read and union) for
  `record/facts/manifest.json` and each `record/notes/<subtype>/manifest.json`.
- `notes.js`: the one builder and writer of notes (decision 0042, schema `backend/record/schema/note.schema.json`): `buildNote`
  (throws on anything the schema rejects), one builder per subtype (`entryNote`, `archiveEntryNotes`, `storyAnalysisNote`,
  `driftNote`, `storyDriftNote`, `countryNote`, `countryHistoryNote`, `countryFactsNote`, `storyHistoryNote`, `linkNote`, `webNote`, `dailyBriefNote`, `weeklyBriefNote`),
  and `makeNoteWriter({s3json, prefix}).write(subtype, notes)` (manifest first, then `appendLines` deduped by `noteId`). Every note
  writer, Lambda or CLI, uses it.
- `entriesInbox.js` (decision 0051): the line format and replay rule of `record/inbox/entries/DAY.jsonl` (`inboxLines`, `replayDay`,
  `replayToday`, `mergeArchiveDay`, `trimAi`, `latestSelection`, `lateMarker`). The agent writes with it; `newsStoryRecord`,
  `archiveReads.js`, `world/` and the record CLIs replay it; `newsDriftCorrector` uses `latestSelection` and `newsHealth` `lateMarker`.
- `forecastsInbox.js` (decision 0052): the line format and replay rule of `record/inbox/forecasts/DAY.jsonl` (`drawnLine`, `threadLine`,
  `replay`). The agent writes with it; `newsStoryRecord` and `record/cli/build-forecasts-inbox.mjs` read with it.
- `noteReads.js`: the readers of the notes for the rows SummarizeAndPredict used to hold (decision 0053): `countryIntelligence`, `countryHistory`, `countryDrift`, `storyDrift`, `storyAnalysis`, `threadHistory`, `countryFacts`, `driftFeed` (same field names, no gating), `makeNoteReader` (a subtype's days from its manifest, cached), `s3NoteReader`, `readMode` (env `NOTES_READS` = `ddb` | `compare` | `notes`), `viaMode`/`lambdaSource`/`rowReaders` (a Lambda's read under the flag; `compare` logs `[notes-compare]`). Used by the read API, seven other Lambdas and `record/cli/compare-reads.mjs`.
- `recordReads.js` (decision 0054): the `RECORD_READS=ddb|record|compare` switch. Readers in the shape of the DynamoDB rows they replace
  (NewsCache `latest` and `today-archive`, `THREAD_ANALYSIS`, `COUNTRY_INTELLIGENCE`, `WEEKLY_BRIEF#`) built from the record views
  (`makeRecordReads`, `lazyRecordReads`, `liveRecordReads`), plus `readMode`, `readBy`, `SAME` and `diffValues`; a view older than 9 h
  answers nothing and the caller reads DynamoDB. Used by `newsBoard`, `newsBreakingAlert`, `newsEmailSender`, `newsPostDevTo`,
  `newsPostLinkedIn`, `newsRecommend`, the read API and `record/cli/compare-record-reads.mjs`.
- `briefNotes.js`: `writeBriefNote({subtype, item, lambda, runId})`, the brief writers' one helper (decision 0048). Gated by env
  `NOTES_PREFIX`: unset writes nothing; best-effort, a failure logs `[notes]` and never fails the run. Used by `newsPostDevTo` and
  `newsWeeklyBrief`. The brief writers and the analysis Lambdas' `recordNotes.js` build their S3 writer with `s3NoteWriter(prefix)` (`s3NoteWriter.js`; env `WORLD_BUCKET`, `AWS_REGION`).
- `briefs.js`: `briefWithIso3`, `weeklyWithIso3`, `briefCountries`: the countries every reader gets on the daily and weekly brief
  (filled from names when the stored row has no `iso3`). Used by the read API's brief actions and by the record's brief views, so
  they answer the same.
- `questionPool.js` (decisions 0038, 0043): the weekly sample's pool and draw rule (`SAMPLE_K`, `LEAD_MIN`/`LEAD_MAX`,
  `eligibleQuestions`, `draw`, `poolOfDraw`, `rowsOfFacts`, the ISO-week day helpers). Pure. Used by `newsPredictionResolver` (draws),
  `newsStoryRecord`'s track-record view and `record/cli/check-eligible.mjs`.
- `questionState.js`: where a forecast question stands in the weekly sample and in its outcome (decision 0043), and `isoWeekOfDay`.
  `questionScoring.js`: Brier score, skill against the base rate and the cluster-bootstrap interval of the sampled questions. Both pure,
  used by `newsStoryRecord`'s views and track-record view; `newsPredictionResolver` uses `isoWeekOfDay`.
- `outlets.js`: the one outlet table (`getOutletMeta`, `normalizeOutlet`) and `registrableDomain` /
  `TWO_LEVEL_SUFFIXES`. Unknown domains keep `outlet: null`. `categoryLabels.js`: `CATEGORY_LABEL`, the twelve category display names (digest, posts, RSS).
- `rss.js`: RSS / Atom / RDF item parser (`parseRssXml`, `ageLabel`, `itemLink`, `decodeEntities`), shared by `newsInvokeGemini`,
  `newsSituationIngest` and `newsRecover` (which `record/cli/recover-day.mjs` runs) so a Wayback snapshot is read as the live feed is.
- `regions.js` (decision 0058): the one ISO3 -> region table (`REGIONS`, `regionOf`, `presetIdOf`, `regionsOfCountries`). Used by
  `newsStoryRecord` (`index/regions.json`, story regions) and `newsBoard` (presets).

The raw-table reader
- `world/`: the one reader of the world's raw tables (`archive#` days, `THREAD_ANALYSIS`, `THREAD_HISTORY#`, `COUNTRY# HISTORY#`,
  `DRIFT#`/`DRIFTLOG#`, `PRED#` scenarios, `Q#` verdicts, `WEB#INDEX`, `web/latest.json`, the `latest` topic pool) plus the shared
  derivations (story birth, branches, coverage and missing days (which days have archive data; not the Run object's coverage),
  `tierFromScore`, outlets). **Rule: nobody else parses these rows.** Consumers require `./_shared/world` and pass an injected client
  (`makeDynamoClient` / `makeS3Client`, no SDK import, no aws CLI). Used by `newsStoryRecord`, `newsBoard` and the record CLIs
  (`backfill-forecasts`, `backfill-history`, `build-entries-inbox`, `build-forecasts-inbox`, `check-eligible`, `check-history`);
  other Lambdas still parse their own rows and move to it as they are touched. Front door: `src/world/README.md` (row table, exact derivation
  rules, decisions). When step 5 retires a table, its reader here is what changes.

## Invariants and limits
- `llm.js`: Anthropic defaults `max_tokens` to `4096`; Claude Sonnet 5.5 rejects `thinking.type: 'disabled'` (HTTP 400) and requires `'between_tools'`; Anthropic 5.5 rejects non-default `temperature`/`top_p`/`top_k`; Gemini OpenAI-compat rejects `reasoning_effort`; Anthropic `stop_reason: 'refusal'` arrives as HTTP 200 and throws `LLM refusal`; transport retries default to `1` with `1s * 2^n` backoff.
- `firebaseAuth.js`: Google certs cache `1 h` per warm Lambda (only after `res.ok`), requires `alg === 'RS256'` and numeric `exp`; omitting `projectId` skips `aud`/`iss` checks (non-strict, unlike `newsSharedAnalysis/src/auth.js`); `newsBoard` uses it alongside `newsRecommend`, `newsSavedItems`, and `newsSensitiveData`.
- `entriesInbox.js`: `MAX_ARCHIVE_ENTRIES = 50`, `MAX_AI_CHARS = 1500` (summaries trim cleanly at line break/sentence/space+`...`; other fields cut at 1500+`...`), `TODAY_WINDOW_MS = 24h`, topics with `> 10` sources keep all sources in `latest.sources`.
- `manifest.js` / `s3json.js`: 412 conditional-write retries default to `5` in `manifest.addDays` and `3` (after initial attempt) in `s3json.appendLines`.
- `noteReads.js`: `countryHistory`/`countryDrift` cap at `90`; `makeNoteReader` caches `300s` (`batch = 24`); `lambdaSource` defaults to `NOTES_CACHE_SECONDS = 60s` (`reset()` per invocation); `rowReaders.country(name)` matches exact DynamoDB record name only (aliases like `"USA"` return `null`).
- `placeFilter.js`: `usableCountryRecord` requires a real country AND `generatedAt` within `30 days` (`RECORD_MAX_AGE_MS`).
- `questionPool.js`: `LEGACY_LEAD_MAX = 84` (pre-0045 window used by W41/W42); `poolOfDraw` tries `90` then `84` days to reproduce a draw.
- `questionScoring.js`: `computeScoring` returns `null` below `150` resolved questions (`STAGE2_AT`); `reliability` uses 10-point bins dropping bins with `n < 20`; cluster bootstrap runs `2000` resamples with fixed seed `n * 2654435761`.
- `record.js`: `PIN_BUDGET = 12` (retired pins excluded); co-movement thresholds `MOVE_MIN = 8` pts, `LAG_MAX_DAYS = 3`, `COMOVE_WINDOW_DAYS = 30`, `COMOVE_MIN_PAIRS = 2` (shared outlets alone stay `'weak'`).
- `recordReads.js`: `TODAY_SOURCES = 3`, `THREAD_TTL_DAYS = 90` (synthesized since notes lack `ttl`), `makeRecordReads` memo `ttlMs = 60s`, `threadAnalysisRow` follows `aliasOf` up to `5` hops.
- `regions.js`: `ATF`, `BVT`, `HMD`, `IOT`, `SGS` stay unassigned intentionally; `EUU` maps to Europe while `WLD`, `LAT`, `UNK` yield no region.
- `riskDimensions.js`: `clampScore` maps `null`/`undefined`/`''` to `null` (preserving sparsity; explicit `0` stays `0`).
- `situations-core.js`: re-check cadence `TIER_CADENCE_MIN = {high: 30, elevated: 120, moderate: 360, low: 360}` min; `coolSituation` preserves pre-cool tier while cooling (closed after `3` checks); news grouping joins on `>= 2` shared non-live URLs (`LIVE_URL_PATTERNS` excluded, `MEMBER_URL_CAP = 200`) from `>= 2` outlets, or identical title + shared country, or (trial) identical `iso3` + `opened_at` gap `<= 12h` + Jaccard `>= 0.40` (no chaining; oldest open situation survives); corroboration caps news tier at `moderate` (1 outlet) / `elevated` (2 outlets) / uncapped (`>= 3`), escalation velocity requires `prev.outlets >= 2`, and `threadId` latches for the situation's lifetime (`leadThreadId` tracks lead story's thread when merged).

## Scripts (`scripts/`)
- `claude-compare-lib.js`: helpers for the Claude model comparison of 2026-11-16 (decision 0060): a logged `chat()` wrapper, a 429
  retry and the blind A/B judge. It reads the Anthropic key from `~/.gp-anthropic-key.txt` when required. Used by the
  `scripts/claude-compare*.js` of `newsSourceAudit`, `newsDriftCorrector` and `newsPredictionResolver`, and by
  `claude-compare-rejudge.js` (re-runs the judge over those results). Local tools, not deployed.

## Checks
- Tests: `cd backend/shared && node --test test/*.test.*` (world fixtures are in `test/world.fake.js`).
- Copies that cross the frontend/Lambda boundary (name tables, the country resolver core, the link rules core, the board rules core)
  are compared by `node scripts/check-shared-sync.mjs`.
