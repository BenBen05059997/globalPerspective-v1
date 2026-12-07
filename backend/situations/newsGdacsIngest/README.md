# newsGdacsIngest

Keyless, LLM-free ingest of the GDACS disaster feed (UN+EU). Each run fetches the current event list, writes the full current set to the S3 corpus (no reader since newsImpactAudit was removed 2026-11-01), and writes one observation snapshot of all current Orange/Red events to the situations inbox. It holds no situation state: the tracker folds the observations. The pure helpers (`buildObservation`, `buildSituation`, `coolSituation`, `buildStorySituation`) live in `backend/shared/src/situations-core.js`, reached through the `src/_shared` symlink and shared with newsSituationTracker.

## Deployment
- Deployed name `newsGdacsIngest` · runtime `nodejs22.x` · group `situations` (scripts/functions.json)
- Trigger: EventBridge rule `TriggerGdacsIngest` `rate(20 minutes)` (ENABLED)
- Deploy: `scripts/lambda.sh newsGdacsIngest diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). The zip does not ship node_modules (the runtime's @aws-sdk v3 is used).

## Reads / writes
- External: `GDACS_FEED` (default `www.gdacs.org/gdacsapi/api/events/geteventlist/EVENTS4APP`), with a 110 s limit on the fetch, reply body included (the function limit is 120 s; the 10 s left are for building the items and the two S3 writes, which take a few seconds).
- S3 `WORLD_BUCKET`: overwrites `corpus/gdacs/latest.json` (`GDACS_CORPUS_PREFIX`) and `situations/inbox/gdacs-latest.json` (`SITUATIONS_INBOX_PREFIX`). Both are stable pointers, not timestamped files.
- DynamoDB: none at runtime. The GlobalPerspectiveGdacsEvents mirror was dropped in S8·T2 (2026-09-09).

## Gotchas
- `SITUATIONS_INBOX_DISABLED=true` skips the inbox write. Corpus and inbox writes are best-effort: a failure is logged and never fails the run.
- The code no longer reads `GDACS_TABLE` (the DynamoDB mirror is gone); the live env has no variables (read 2026-11-16).
- A fetch that fails ends in the handler's own catch: it is logged as `[gdacs] fetch failed: ...`, the run returns `ok: false` and writes neither file. That covers a fetch past the 110 s limit and a refusal, which is logged with the HTTP status and the first 200 characters of what GDACS replied. The limit is long on purpose: GDACS is often slow, and a slow answer is still a good one.
- A reply with no events at all fails the run (`GDACS returned no events`) and writes neither file, so the tracker keeps the last snapshot rather than closing every disaster. The snapshot can still hold zero Orange/Red events when GDACS replies normally.
- `coolSituation` keeps the pre-cool tier (audit F3).
- Not a Function URL; the code emits no CORS headers.

## Tests
- `cd src && npm test` (offline: fixture GeoJSON, fake fetch and S3; includes a check that the inbox snapshot folds in the tracker). The situations-core tests: `cd backend/shared && node --test test/situations-core.test.mjs`.
