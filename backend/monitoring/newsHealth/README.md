# newsHealth

The operator's health and cost view (design: [ARCHITECTURE_OPS.md](../../../project-docs/architecture/ARCHITECTURE_OPS.md)). Once an hour it reads the pipeline's own files and AWS metrics and writes two JSON files. It uses no model and sends no alert (the operator removed pipeline alarms 2026-11-02): it only writes what it saw, and a source it cannot read is `nodata` with the error text, never a made-up value.

## Status
- Deployed `newsHealth`, `nodejs24.x`, handler `index.handler`, 256 MB, 120 s. Rule `TriggerHealth` `rate(1 hour)`, ENABLED, no input.
- Env: `WORLD_BUCKET`, `CF_ANALYTICS_TOKEN` (secret), `HEAL` (`on` | `dry` | anything else = `off`, default `off`; check just this setting with `aws lambda get-function-configuration --function-name newsHealth --region ap-northeast-1 --query Environment.Variables.HEAL`). In `dry`, self-healing decides and reports in `now.heal` without writing or invoking; turning `HEAL=on` is the operator's call, after which `TriggerFreshnessMonitor` can be disabled.
- Money section key: `monitoring/ops.json` writes AI-model spend under `models` (the `/ops` page reads `models`); if an older `ops.json` carries `deepseek`, the code reads it once as previous history and writes `models`.
- The `ops` action is in `newsReadApi` (env `OPS_OPERATOR_UIDS`); the `/ops` page shows the files.
- Recovery step of self-healing is the Lambda `newsRecover` ([README](../../record/newsRecover/README.md)).

## Files it writes (world bucket)
| File | Who reads it | What |
|---|---|---|
| `record/views/health.json` | Public, through the Worker (`/data/record/views/health.json`) | The pipeline panel: the last 14 UTC days, one row per stage per day (`ok`, `thin`, `missing`, `failed`, `nodata`, `recovered`, `late`), each with its facts, source and the source's time. Schema: `backend/record/schema/health.schema.json`. |
| `monitoring/ops.json` | `newsReadApi` action `ops`, operator uid only | Private. Sections `models`, `aws`, `readers`, `quality`, `unitCosts`. Not under `record/views/`, so the Worker never serves it. Keeps up to 62 days so the month to date survives the 14-day query window. |

## Stages (health.json)
ingest (`record/runs/DAY.json` `inputs.rawDay`) · agent (line count of `record/inbox/entries/DAY.jsonl`) · record run (run status, counts, failures) · views (`record/views/manifest.json`) · resolver (the heartbeat `record/views/health/settle-tick.json` plus a read-only invoke of `newsPredictionResolver` `{"action":"status"}`) · situations (`world/latest.json`: age, stale, degraded, open) · briefs (daily brief note for the day; weekly on Sundays) · Lambda errors (CloudWatch `Errors` per `news*` function) · compare switches (`DIFFER` lines, one Logs Insights query over the step-5d groups, newsAgent, newsEmailSender). Thresholds and the measurements behind them are in `src/config.js`.

- A day is judged only after the next day's 01:00 UTC (the record run for day D finishes about 23:46 UTC on D); the open day shows `nodata` with "day in progress" where it cannot be judged yet.
- The resolver and situations rows are snapshots: a closed day keeps the row the previous `health.json` held for it, and a day with none says "no snapshot was kept".
- Logs Insights only sees what log retention keeps (newsAgent keeps 7 days); a day with no `[usage]` line at all is `usd: null`, not a free day.

## Money (ops.json `models`, `aws`, `unitCosts`)
- `models`: AI-model spend, every provider, an estimate. The `[usage]` lines (`fn`, `step`, `model`, token counts; shared `llm.js` prints them for both providers, the `anthropic:` prefix stripped from `model`) are summed per hour, function, step and model by one Logs Insights query over every `/aws/lambda/news*` group, and priced hour by hour with `src/prices.json` (operator-owned: DeepSeek list rates with its peak/off-peak windows, and `claude-haiku-5-5` and `claude-sonnet-5-5` from 2026-11-15, taken from a cached price table and not checked against Anthropic's pricing page). Chinese public holidays are not modelled, so DeepSeek days are an upper bound. A model with no price is listed under `unpriced` and adds nothing. No balance is read here (`newsModelGuard` reads the DeepSeek balance only). This is the one source of the AI bill: `/ops` shows it; do not copy it elsewhere.
- `aws`: Cost Explorer `GetCostAndUsage` (daily, by service, UnblendedCost) once per UTC day, the first hourly run that finds no pull for that day. $0.01 a call; the newest day can still grow.
- `unitCosts`: a day's model spend for the matching functions and steps divided by that day's count (entries and forecasts from the run file, country notes, daily brief); the weekly review's spend per ISO week. Mapping in `CONFIG.units`.

## Readers (ops.json `readers`)
Built once per UTC day (again each hour while Cloudflare is not `ok`). Code: `src/cloudflare.js`, `src/readers.js`, `src/pageFamilies.json` (path -> family -> features).
- Cloudflare Web Analytics GraphQL `rumPageloadEventsAdaptiveGroups`, 14 days, by date and path, referrer host, country, filtered by `requestHost: globalperspective.net`. No `CF_ANALYTICS_TOKEN` -> `{status: 'not_connected'}` and no call; an API failure, or no answer within 30 s -> `{status: 'error', error}`.
- Own tables, counts only (projected Scan): `GlobalPerspectiveUserTable`, `GlobalPerspectiveSavedItems`, `GlobalPerspectiveShares`.
- Env: `CF_ANALYTICS_TOKEN` (secret), `CF_ACCOUNT_ID` (defaults to the account id in `scripts/site-release.config.json`, not a secret). Event flag `{"skipReaders": true}`.
- To set or rotate the token: Cloudflare dashboard, My Profile, API Tokens, custom token, Account / Account Analytics / Read, this account only. Then fetch the function's env, merge `CF_ANALYTICS_TOKEN` through a private temp file (`umask 077`, `mktemp`), write the full map with `aws lambda update-function-configuration`, delete the file, and invoke once to read `readers` in the answer. Needs the operator's yes.

## Quality (ops.json `quality`)
Built once per UTC day for the last closed UTC day; a failed check is read again hourly, alone. Code `src/quality.js`, settings `QUALITY` in `src/config.js`. Each check names its `source` and `day`; `{status:'not_available', why}` where the source does not exist, `{status:'error', error}` where a read failed.
| Check | Source | Result |
|---|---|---|
| duplicates, merged | `world/latest.json`; `situations/merges/YYYY/MM/DD/` | groups of open situations with the same normalised title and country set; merges of the day by rule |
| summaries about their sources | `record/inbox/entries/DAY.jsonl`, `ai.summary` | count, phrases, 5 examples |
| pins outside their country | none | `not_available` |
| forecast voids, coverage gaps | `record/inbox/verdicts/DAY.jsonl`; `record/runs/DAY.json` x 14 days | voids by reason; gap days with the reason |
| source audit | `/aws/lambda/newsSourceAudit` log (Logs Insights, 7 days) | last run: checked, drift, errors, single-source; `deadOutlets` is `not_available` |
| client errors by page | DynamoDB `GlobalPerspectiveClientErrors` (projected Scan) | the day vs the median of the 14 days before, per page family |
Event flag `{"skipQuality": true}`.

## Self-healing
Runs first on every tick, before `health.json` is built. Code `src/heal.js`, settings `HEAL` in `src/config.js`.
- Condition: `record/inbox/entries/D.jsonl` has no line, for today or the two days before. Thin days (under 20) are not healed.
- Step 1 (once per day, 21:00-23:00 UTC of D, never inside a scheduled run): staging fresh -> invoke `newsAgent {}`; else invoke `newsIngest {}` and, next tick, the agent if staging is then fresh. Lines present on the next tick -> ledger `healed`.
- **Recovery prefix mismatch in source.** [heal.js](src/heal.js) omits `shadow` on both record attempts, then checks `record/runs/`. The [writer](../../record/newsStoryRecord/src/index.js) defaults to `record/shadow/`. Verify the deployed paths before relying on automated recovery.
- Step 2 (from D+1 00:30 UTC, within 48 h, still empty): `newsRecover {day}` (up to 3 invokes, result in `monitoring/heal/recover/D.json`); with at least 300 articles in the day file, `newsStoryRecord {recovery:true, date:D}` (up to 2 invokes); the Run file must show `notes:"recovery"`, `inputs.recovered:true`, status ok, no failures -> `recovered`. Otherwise `unhealed` with the reason; nothing is retried after an outcome.
- Ledger `monitoring/heal/D.json`, written before each invoke (a failed write means no invoke). A day with an `outcome` is never touched again.
- Shown: agent row status `recovered`, `facts.heal`, a note; `health.json now.heal` = what this tick did.
- Switch: env `HEAL` = `on` | `dry` | anything else (off, the default). `dry` decides and reports with nothing written or invoked. Event flags `{"heal":"dry"}`, `{"heal":"off"}`, `{"dry":true}` can only lower the mode.
- Never: an alert, an email, a second agent run for a day, a forecast on a recovered day, made-up articles. A re-run costs what a scheduled ingest and agent run cost, at most once each per day; recovery uses no model and no paid API.
- Turn on (needs the operator's yes): fetch the env, merge `HEAL=on`, write the full map, keeping `WORLD_BUCKET` and `CF_ANALYTICS_TOKEN`.

## Invariants and limits
- An existing `health.json` or `ops.json` that cannot be read from S3 aborts overwriting that file so history is not lost.
- Agent stage also emits status `late` (never `ok`) when a day holds late-written entries (decision 0061).
- Healer blackout windows: starts nothing `:10`–`:55` of `04`/`12`/`20` UTC or `23:40`–`00:10` UTC, and waits `inflightMin=20` min for an invoked run to show results.
- AWS/pricing gotchas: Logs Insights chunks queries beyond 50 log groups; Cost Explorer is pinned to `us-east-1`; `promptTokens` includes `cacheHitTokens` (DeepSeek reports `prompt_tokens = hit + miss`); Cloudflare GraphQL `rowLimit` is `10000` (API max); `READERS.lambdaFeatures` copies `scripts/functions.json` (checked by `test/readers.test.js`).

## Deploy
`scripts/lambda.sh newsHealth diff|package|deploy` (needs operator authorization per CLAUDE.md). The zip does not ship node_modules (the runtime's AWS SDK v3). Role `newsHealth-role`; its policy is `iam/policy.json` (trust `iam/trust.json`; `iam/read-api-ops-read.json` lets the read API's shared role read `monitoring/ops.json`). The policy reads `record/*`, `situations/merges/*`, `world/latest.json`, `monitoring/ops.json`, `monitoring/heal/*`; scans the three readers tables and `GlobalPerspectiveClientErrors` (projected); gets `staging` from `NewsCache`; runs Logs Insights on `/aws/lambda/news*`, `cloudwatch:GetMetricData`, `ce:GetCostAndUsage`; writes only `record/views/health.json`, `monitoring/ops.json` and `monitoring/heal/*`; invokes `newsPredictionResolver`, `newsAgent`, `newsIngest`, `newsStoryRecord`, `newsRecover`. Not a Function URL; the code emits no CORS headers.

## Local preview (no S3 writes)
```
cd backend/monitoring/newsHealth/src && npm install     # devDependencies only: the AWS SDK clients, for local runs
node index.js --dry [--no-cost]                          # reads live S3, CloudWatch, Logs; prints {"health", "ops"}
HEAL=dry node index.js --dry                             # same, with the heal pass reporting
```
Needs AWS read credentials for ap-northeast-1. Handler test flags: `{"dry": true}` (writes nothing), `{"skipCost": true}`.

## Tests
`cd backend/monitoring/newsHealth/src && npm test` (`node --test ../test/*.test.js`, offline, fakes for every AWS port). Covers day arithmetic, every stage's thresholds, missing and unreadable sources, snapshot carry-forward, the schema, pricing (peak, cache hits, unknown model), unit costs, history retention, the once-a-day pulls, the readers and quality sections, and self-healing (`test/heal.test.js`).
