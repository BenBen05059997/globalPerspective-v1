# Breaking alert redirects

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: breaking alert redirects. Timeline: resolves old alert links through the alerts endpoint. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
The bell and banner are unmounted. Keep detection paused, dry run on and subscriber sends off. Enabling sends requires fresh approval.

## Routes
`/breaking` returns to the map. `/breaking/:id` follows [LegacyRedirects](../../app/LegacyRedirects.jsx) to the associated story or the map.

## Frontend
[useBreakingAlert](hooks/useBreakingAlert.js) resolves a single link. [NotificationBell](components/NotificationBell.jsx), [BreakingStrip](components/BreakingStrip.jsx) and [feed polling](hooks/useNotifications.js) are retained for reference.

## Backend
[newsBreakingAlert](../../../../../backend/distribution/newsBreakingAlert/README.md) detects candidates. [newsRecommend](../../../../../backend/read-api/newsRecommend/README.md) serves confirmed alerts. [newsEmailSender](../../../../../backend/distribution/newsEmailSender/README.md) owns delivery.

## Data
Trace `get_alert` and `list_alerts` in [restProxy](../../shared/api/restProxy.js). A missing endpoint or unconfirmed alert cannot supply a public detail.

## Pipeline
Detection and [operator review](../../../../../backend/distribution/cli/README.md) are separate. A proposal or message to the operator does not publish an alert.

## Docs
[Retired routes](../../../../../project-docs/decisions/0017-retired-routes-and-tours.md) and [authorization](../../../../../CLAUDE.md).

## How to check it
From the frontend directory run `npx vitest run src/features/breaking` ([tests](__tests__/)).
Include `src/app` in the test run when changing redirects.
