# Public and personal boards

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the board page (/board). Timeline: combines public themes and story views with boards from newsBoard. See [ARCHITECTURE_TIMELINE.md](../../../../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Status
Visitors can explore public boards. Signed-in, non-guest readers can edit personal boards. Private pins and notes stay separate from the public record.

## Routes
`/board` and `/board/:boardId` → [BoardPage](BoardPage.jsx). For signed-out `?theme=` and `?preset=` links, start with [PublicBoards](components/PublicBoards.jsx).

## Frontend
[LinkedBoard](components/LinkedBoard.jsx) renders public connections. [BoardGraph](components/BoardGraph.jsx), [BoardMap](components/BoardMap.jsx) and [StoryTree](components/StoryTree.jsx) render pins and their history. See [folding rules](lib/folding.js).

## Backend
[newsBoard](../../../../../backend/board/newsBoard/README.md) owns board actions. Keep edits compatible with the [board schema](../../../../../backend/board/schema/board.schema.json).

## Data
[boardApi](lib/boardApi.js) calls the service. [useBoard](hooks/useBoard.js) serializes saves and reloads on a stale version. Retiring a pin or cutting a string preserves the reader’s work.

## Pipeline
[Themes](hooks/useThemes.js) and [story views](hooks/useStoryViews.js) supply public evidence. [Link rules](lib/linkedBoard.js) distinguish judged connections from shared names.

## Docs
[Board design](../../../../../project-docs/architecture/ARCHITECTURE_BOARD.md) and [public board rules](../../../../../project-docs/decisions/0066-board-look-judged-links-and-change.md).

## How to check it
From the frontend directory run `npx vitest run src/features/board` ([tests](__tests__/)).
Use `/board?devBoard=1&devRecord=1` in development for in-memory boards. Check keyboard connections and phone sheets. Run `node scripts/check-shared-sync.mjs` from the root for shared rules.
