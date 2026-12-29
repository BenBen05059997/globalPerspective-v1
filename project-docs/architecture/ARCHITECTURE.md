# How Global Perspectives follows a story

The system keeps what was reported separate from what the analysis concluded.
A reader should be able to trace a change back to its sources even after the interpretation changes.
Use the [code index](../START_HERE.md) for entry points and live checks.

## One record, two clocks

- Capture raw inputs before model calls. The [daily writer](../../backend/record/newsStoryRecord/src/) appends facts without calling a model. Other jobs contribute through inboxes or write separate notes.
- The [weekly review](ARCHITECTURE_WEEKLY_REVIEW.md) cites facts. Later readings supersede earlier ones so a reader can reconstruct what was known at the time.
- The [record](ARCHITECTURE_TIMELINE.md) drives rebuildable views. Keep provisional steps distinct from settled history. Check changes with the [rebuild test](../../backend/record/newsStoryRecord/scripts/rebuild-test.js).
- Each S3 prefix has one writer. Update [ownership](DATA_STRATEGY.md) before adding one. Keep DynamoDB user, operational and forecast commitment state separate from legacy world rows. Check the [migration audit](STEP5_AUDIT.md) before removing a fallback.

## What a page can claim

- Use `threadId` across runs and ISO3 for countries. Resolve [country aliases](../../backend/shared/src/iso3Names.json) and use [canonical links](../../global-perspectives-starter/frontend/src/shared/lib/links.js) and their [backend mirror](../../backend/shared/src/links.js).
- An [entry ID](../../backend/shared/src/record.js) can follow a single source URL. Keep the actual source list and observation time when citing a step. The [world model](WORLD_MODEL.md) defines the entities.
- Label judgments. On the [board](ARCHITECTURE_BOARD.md), a connection alone cannot establish causation. In the [forecast loop](ARCHITECTURE_FORECAST_LOOP.md), separate sampled questions from watch items and check coverage before recording a negative verdict.
- Use neutral tiers for risk and distinct hues for crisis types. See [tier design](../decisions/0013-ds1-design-system-tier-never-a-colour.md), [crisis colors](../decisions/0022-crisis-hues-option-a.md) and the [severity codebook](../../quality/SEVERITY_CODEBOOK.md).

## Code boundaries

- React/Vite imports flow `app → features → shared`. Use `@/` in `src/` except where Node tools require relative imports. Use feature indexes for cross-feature imports and avoid cycles.
- Lambdas share code through committed `src/_shared` symlinks. Packaging resolves the links. Keep one source in [shared](../../backend/shared/src/). Use [usage logs](COSTS.md) for model costs.
- Public views exclude member data and source excerpts. The [front Worker](../../cloudflare/front-worker/README.md) allow-lists paths into private S3 and refuses keys containing `.member.`. Serve S3 data to browsers only through the Worker.
- Reading works signed out. Firebase identifies users for personal data. The [read API](../../backend/read-api/newsSensitiveData/src/) enforces tier limits and defaults to free. Preserve read-only [existing shares](../../backend/read-api/newsSharedAnalysis/) after Studio retirement.

## Monitoring

[Operations](ARCHITECTURE_OPS.md) shows pipeline failures in `/ops` [by design](../decisions/0067-no-pipeline-alarms-ops-shows-failures.md).
Check [monitoring jobs](../../backend/monitoring/README.md) and live rules for alert delivery. The DeepSeek balance guard cannot monitor Anthropic spending.
Keep disabled user-facing sends off until the operator approves them.

## Hosting and the Cloudflare cutover

The front Worker `globalperspective-rss` handles data, feeds and crawler pages. The [site Worker](../../global-perspectives-starter/frontend/worker/index.js) `globalperspective-site` serves static assets and the app shell. Missing assets must return 404.

[Packaging](../../scripts/prepare-site-assets.mjs) reads operator-owned `docs/config.js`, `docs/blog/` and `docs/WHITEPAPER.md`. Keep the Pages fallback intact. Never edit generated assets by hand. Local settings use the [config template](../../global-perspectives-starter/frontend/public/config.example.js).

Follow [authorization](../../CLAUDE.md) and the [release guide](../../.claude/skills/deploy-frontend/SKILL.md). Restore the previous site Worker version for a bad release. DNS, bindings and data need separate recovery. [Decision 0019](../decisions/0019-frontend-hosting-two-worker-cloudflare.md) covers reversing the hosting cutover.
Get fresh approval for each upload, front Worker patch, Pages retirement, DNS or custom domain change. Never use bare `wrangler deploy` for the front Worker.
