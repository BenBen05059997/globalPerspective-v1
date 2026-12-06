# 67. No pipeline alarms or alert emails; failures show on /ops

Status: accepted (operator, chat, 2026-10-31 and 2026-11-06; recorded 2026-12-06, when the rule was found cited by 0058 and 0060 but never recorded). Supersedes the planned alarms of 0036 section 5, 0037 section 5 item 5 and 0040 (the Run alarm); amends 0027 and 0034 (the freshness monitor's alert stays only until self-healing is on).
Date: 2026-11-06 (recorded 2026-12-06)

## Context
- Records 0036, 0037 and 0040 planned CloudWatch alarms and an SNS topic for the record (a missing facts day, a stale manifest, a missing raw day). 0027 and 0034 rely on the freshness monitor emailing when settling stalls.
- On 2026-10-31 the operator had the four `GP-*` CloudWatch alarms removed ("the alarm are not needed"). On 2026-11-06 the operator agreed to turn off the redundant alert emails: `newsErrorDigest` (rule `TriggerErrorDigest` disabled), `newsSourceAudit`'s email (`SNS_TOPIC_ARN` removed) and `newsBreakingAlert` (`DRY_RUN=true`, rule disabled, the feature to be rethought).
- `newsHealth` and the `/ops` page (`ARCHITECTURE_OPS.md`) show the pipeline, quality and money state, and can heal (`HEAL`).
- 0058 ("No alarms or emails. Failures show on `/ops`") and 0060 ("the no-alarms rule stands") cite this rule; no record held it until now.

## Decision
- No CloudWatch alarms, metric filters or alert emails for the Global Perspectives pipeline, and none listed as open work. A new check goes into `newsHealth` and `/ops`.
- When something fails, read the Run objects, the logs and `/ops`.
- Kept:
  - `newsModelGuard` (the DeepSeek balance), the one email that prevents an outage.
  - The AWS $20 budget and the default cost-anomaly monitor.
  - `newsFreshnessMonitor` and its email (`TriggerFreshnessMonitor`), only until `newsHealth` runs with `HEAL=on`; then it is turned off.
- Alarms named `PPA*` and `so-v3*` belong to other projects in the same account and are out of scope.

## Consequences
- The alarm items in 0036 section 5, 0037 section 5 item 5 and 0040 (steps 8 and the Run alarm with the selector's IAM change) are not built. A `failed` or `started` Run, or a missing Run, shows on `/ops` instead.
- 0027's "the freshness monitor alerts" and 0034's "the freshness monitor still alarms" hold only until `HEAL=on`. Read 2026-12-06: `HEAL=dry`, `TriggerFreshnessMonitor` ENABLED, `newsFreshnessMonitor` has `SNS_TOPIC_ARN`.
- Nothing pages the operator for a pipeline failure; `/ops` has to be looked at.

## Source
Operator, chat, 2026-10-31 (alarms removed) and 2026-11-06 JST (alert emails cut back), as carried in `START_HERE.md` ("Pipeline alarms were removed by the operator's choice") and `ARCHITECTURE_OPS.md`.
