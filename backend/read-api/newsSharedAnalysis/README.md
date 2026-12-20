# newsSharedAnalysis

Analysis Studio share links. POST (Firebase JWT) re-fetches and freezes a run's sources from the public proxy, re-runs the Studio checks, refuses on any error, and stores an unlisted share (frozen sources and citations each carry their story's `threadId`); GET `?id=` returns the frozen share (public, owner uid stripped); DELETE `?id=` is owner-only hard delete. No LLM.

## Deployment
- Deployed name `newsSharedAnalysis` · runtime `nodejs22.x` · group `read-api` (scripts/functions.json)
- Trigger: Function URL (POST/GET/DELETE/OPTIONS); no schedule
- Deploy: `scripts/lambda.sh newsSharedAnalysis diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). Zip does not ship node_modules.

## Reads / writes
- DynamoDB: `SHARES_TABLE` (GlobalPerspectiveShares, PK `id`; GSI `uid-createdAt-index` used to count a user's shares per UTC day)
- External: `PROXY_URL` (public restProxy actions `topics`, `summary`, `prediction`, `trace_cause`, `narrative_thread`, `thread_analysis`, called with the reader's own bearer token); Google x509 certs for JWT verification (10 s limit on the fetch)
- Env names: `FIREBASE_PROJECT_ID`, `CORS_ORIGINS`, `DAILY_SHARE_CAP` (default 20), `PROXY_URL`, `SHARES_TABLE`, `RECORD_VIEWS_URL` (`<site>/data/record/views`, live `https://globalperspective.net/data/record/views`: the story's forecast is read only from the record's `forecasts/<threadId>.json` view while the manifest is under 9 hours old and says it has forecasts views; otherwise, or unset, the story has no forecast source, since `prediction_snapshot` is no longer called; decision 0052; `src/forecastFromView.js` is a byte-identical copy of the frontend's `shared/lib/forecastFromView.js`)

## Gotchas
- CORS is emitted in code (`src/cors.js`), so the Function-URL CORS config must stay empty.
- JWT check fails closed when `FIREBASE_PROJECT_ID` is unset (every POST/DELETE gets 401).
- 409 `sources_changed` when the server's numbered sources differ from the ones the run cited.
- Every response carries `X-Robots-Tag: noindex, nofollow`.
- `analysisValidator.js`, `analysisStruct.js`, `webCitations.js`, `analysisContext.js`, `analysisPrompt.js`, `driftNote.js`, `dropRedatedRepeats.js` and `test/fixtures/contextGolden.json` are byte-identical copies of frontend files; `scripts/check-shared-sync.mjs` guards them. Edit both sides.

## Invariants and limits
- Share request caps: `MAX_PROSE_BYTES=32 KB` across all sections, `MAX_BODY_BYTES=200 KB`, `MAX_SECTIONS=4`, `MAX_STORIES=8`, `MAX_WEB_SOURCES=20`; `safeHttpUrl` allows `http(s)` only with no credentials (invalid web-citation URLs become `null` while keeping their slot so `[Wn]` numbering holds).
- Proxy fetch timeout is `8000 ms` (response body included); `forecastFromView` reads at most `MAX_TOPICS=25` topics (a story view returns `null` if asked for a topic newer than the view; a forecasts view answers for whatever forks it has).
- CORS falls back to the first allowed origin (never `*`) for unknown origins and sends `Vary: Origin, Authorization` so browsers do not reuse an anonymous cached GET for the owner.

## Tests
- `cd backend/read-api/newsSharedAnalysis/src && npm test` (`node --test ../test/*.test.js`)
