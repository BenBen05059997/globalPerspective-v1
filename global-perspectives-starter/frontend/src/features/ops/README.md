# Operations

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → 9 Delivery → **10 Watch**
This folder is stage 10: the operator page (/ops): money and pipeline health. Timeline: reads public health data and private operator data separately. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Read-only operator dashboard. The server determines access. Keep private cost and usage data out of public views.

## Routes
`/ops` → [OpsPage](OpsPage.jsx). [useOpsAccess](hooks/useOpsAccess.js) controls the navigation link. Signed-out visitors and guests see sign-in guidance.

## Frontend
[Panels](components/) cover money, pipeline, readers and quality. Check [formatters](lib/) when a number, missing day or failure looks wrong.

## Backend
[newsHealth](../../../../../backend/monitoring/newsHealth/README.md) produces both files. The [ops action](../../../../../backend/read-api/newsSensitiveData/src/ops.js) checks operator access.

## Data
[opsApi](lib/opsApi.js) loads private `monitoring/ops.json` through the action and public `record/views/health.json` through the Worker.

## Pipeline
The page requests health after access succeeds. Coordinate file shape changes with the writer and the [health schema](../../../../../backend/record/schema/health.schema.json).

## Docs
[Operations design](../../../../../project-docs/architecture/ARCHITECTURE_OPS.md) and [failure reporting](../../../../../project-docs/decisions/0067-no-pipeline-alarms-ops-shows-failures.md).

## How to check it
From the frontend directory run `npx vitest run src/features/ops` ([tests](__tests__/)).
Development fixtures use `/ops?devOps=1`. Try `nc`, `cferr` and `403` for missing analytics, failed analytics and denied access. The selection persists in the tab.
