# board

A reader’s saved boards are private. Visitors can browse public presets through `list_presets`. See the [request handler](newsBoard/src/index.js) for the access boundary.

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the board's Lambda (boards, follows, presets, connect). Timeline: writes no facts or readings; reads the record views (story, links and counts; the settled past from readings, the unsettled present from daily counts), with world/ for what the views do not hold yet. See [ARCHITECTURE_TIMELINE.md](../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Two names, never mixed

| Name | What it is | Where it lives |
|---|---|---|
| record | the world's memory: one dated, append-only account per story | `backend/record/`, S3 `record/` |
| board | the personal layer owned by one member | `backend/board/`, DynamoDB board items + prefs fields, `features/board/` |

An agent working on the board does not write `record/`. See `project-docs/architecture/ARCHITECTURE_TIMELINE.md` §6.

## What the group owns

- `newsBoard` ([README](newsBoard/README.md)): verifies Firebase tokens for personal actions and serves public presets without sign-in.
- `GlobalPerspectiveSavedItems` items `kind:'board'` (shape: `schema/board.schema.json`).
- `GlobalPerspectiveUserPrefs` fields `followedThreads[]`, `followedActors[]` (`followedCountries` stays with `newsRecommend`).

## What it never writes

`record/`, `followedCountries`, any pipeline table, any other member's items. There is no `newsConnect` Lambda: `connect` is a `newsBoard` action and writes nothing.

## Pin identifiers

Thread pin `refId` = `threadId`; country = ISO3 (`backend/shared/src/resolveIso3.js`); actor = the name as written in `WEB#INDEX` (trimmed, whitespace collapsed, compared case-insensitively).

## Schema

`schema/board.schema.json` (draft-07), examples in `schema/examples/`, check with `node --test backend/board/schema/validate.test.mjs` (uses the frontend's ajv).

## Design and status

See [board design](../../project-docs/architecture/ARCHITECTURE_BOARD.md). A story may lack a reading until weekly review. Check deployment metadata with `aws lambda get-function-configuration --function-name newsBoard --region ap-northeast-1 --query LastModified`.
