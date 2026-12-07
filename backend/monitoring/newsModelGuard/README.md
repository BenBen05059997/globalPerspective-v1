# newsModelGuard

Daily guard against DeepSeek model retirements and an empty DeepSeek balance. Since 2026-11-16 every scheduled model job runs on Claude, so the balance and the `deepseek-` id check cover only the DeepSeek fallback and the parked `newsAnalyze`; the guard does not read the Anthropic balance and there is no alarm on it (decision 0060). It checks DeepSeek's `/user/balance` and alerts when `is_available` is false or the USD balance is below `DEEPSEEK_BALANCE_ALERT_USD` (default 3). It then lists every Lambda in the region and flags any model env var (`MODEL_VARS`) set to a `deepseek-*` id that is a deprecated alias (`DEPRECATED_ALIASES`, default `deepseek-chat,deepseek-reasoner`) or is missing from DeepSeek's live `/models` list. It is silent when nothing is wrong. Since 2026-11-06 (operator) this is the one alert email the operator keeps on the topic `GlobalPerspectiveAlerts`. The error digest is disabled and the source audit no longer publishes; the freshness monitor still publishes there until it is switched off (planned, see its README).

## Deployment
- Deployed name `newsModelGuard` · runtime `nodejs22.x` · group `monitoring` (scripts/functions.json)
- Trigger: EventBridge rule `TriggerModelGuard` `cron(0 12 * * ? *)` (UTC, ENABLED)
- Deploy: `scripts/lambda.sh newsModelGuard diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). The zip does not ship node_modules, and `src/` has no package.json.

## Reads / writes
- AWS: `lambda:ListFunctions` (reads every function's env variables).
- External: `api.deepseek.com/models` (`DEEPSEEK_MODELS_URL`) and `api.deepseek.com/user/balance`, using `DEEPSEEK_API_KEY` (15 s limit on each read).
- SNS: `SNS_TOPIC_ARN`.
- Env: `MODEL_VARS` (default `GROK_MODEL,LLM_MODEL,MODEL,AUDIT_MODEL,JUDGE_MODEL,PPLX_MODEL,AI_MODEL`; the live env adds `PREDICTION_MODEL` and `REVIEW_MODEL`), `IGNORE_FUNCTIONS`, `DEPRECATED_ALIASES`, `DEEPSEEK_BALANCE_ALERT_USD`.
- `REVIEW_MODEL` (`newsRecordReview`) is in the live `MODEL_VARS` since 2026-11-04 but not in the code default.

## Gotchas
- Functions whose names end in `-sandbox`, or are listed in `IGNORE_FUNCTIONS`, are skipped.
- Only direct `deepseek-` ids are checked. OpenRouter's `deepseek/...` ids and `anthropic:...` ids are ignored (the pattern is `^deepseek-`).
- Without `DEEPSEEK_API_KEY`, the balance check and the "missing from /models" check are skipped, and only deprecated aliases are flagged.
- The "~N days" line in the alert uses a hard-coded burn rate of `DAILY_BURN_USD = 0.4`.
- Not a Function URL; the code emits no CORS headers.

## Tests
- `node --test backend/monitoring/newsModelGuard/test/*.test.js` (the AWS SDK is stubbed). Use the glob form: the directory form fails on Node 22.
