# Account and membership

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the account desk. Timeline: reads personal data through authenticated endpoints and uses the brief views for edition information. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Sign-in, the personal desk and membership. Pricing, billing and user-facing sends require operator approval. Analysis credits remain parked.

## Routes
`/signin` → [SignIn](SignIn.jsx) and `/auth/callback` → [AuthCallback](AuthCallback.jsx). Both use `/weekly` as the default return path.
`/account` → [Account](Account.jsx) and `/membership` → [MembershipPage](MembershipPage.jsx).

## Frontend
Start with [DeskPanel](components/DeskPanel.jsx) for saved items and follows. [DeskSinceLastVisit](components/DeskSinceLastVisit.jsx) owns the visit baseline. Check [account claims](lib/accountClaims.js) before changing benefit copy.

## Backend
[User endpoints](../../../../../backend/read-api/README.md) handle saved items and preferences. [Membership](../../../../../backend/membership-studio/README.md) handles checkout and webhooks. [Distribution](../../../../../backend/distribution/README.md) owns email delivery.

## Data
See [membership](../../shared/hooks/useMembership.js), [preferences](../../shared/hooks/usePreferences.js) and [saved items](../../shared/hooks/useSavedItems.js). The server enforces access. Keep guest and signed-out states distinct from loading.

## Pipeline
[Desk changes](hooks/useDeskChanges.js) reads country history for followed countries. [Desk rules](lib/desk.js) compare it with the previous visit.

## Docs
[Parked credits](../../../../../project-docs/decisions/0002-analysis-credits-parked.md) and [membership decision](../../../../../project-docs/decisions/0068-charging-support-link-open-record-founding-offer.md).

## How to check it
From the frontend directory run `npx vitest run src/features/account` ([tests](__tests__/)).
Check signed-out, guest and member states without triggering checkout or sending email.
