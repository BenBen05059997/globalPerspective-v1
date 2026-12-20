# newsSelectionShadow

Shadow run of the layered story selector (plan P7). Shortly after each live topic selection it logs what the layered selector would have picked next to what was published; nothing on the site reads the output. Steps: take the last 8 hours of story-scan corpus, merge into stories, tag disaster stories matching active GDACS Red/Orange situations, ask Jev for impact, new-since-last-brief, and done-or-said, then select with the live run's slot count, skipping its own picks from the previous 24h. Rules live in `selection-core.js` (shared with `predictions/jev-backtest/run.mjs`).

## Deployment
- Deployed name `newsSelectionShadow` · runtime `nodejs22.x` · group `pipeline` (scripts/functions.json)
- Trigger: EventBridge rule `TriggerSelectionShadow` `cron(20 4,12,20 * * ? *)` (UTC, ENABLED)
- Deploy: `scripts/lambda.sh newsSelectionShadow diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). Zip does not ship node_modules.

## Reads / writes
- S3 `WORLD_BUCKET` reads: `audit/ingest-capture/latest.json` and dated captures, `corpus/YYYY/MM/DD/HH.jsonl`, `situations/state/gdacs_*`, own `audit/selection-shadow/<date>/` files
- S3 writes: `audit/selection-shadow/<YYYY-MM-DD>/<HHMM>.json` and `audit/selection-shadow/latest.json`
- External APIs: Jev `api.typesafe.ai/v1/systemone` (model `jev-latest`, key `JEV_API_KEY`, 30s timeout)

## Models
- Jev (`jev-latest`) only; cost logged at a hard-coded input price. No LLM env model names.

## Gotchas
- Throws without `JEV_API_KEY`; skips (returns `ok: false`) when no live selection ran in the last 30 min.
- Hard guard: throws when a run would need more than `MAX_JEV_CALLS` (default 300) Jev calls.
- `classifier-core.js` is a symlink to `newsSituationIngest/src/classifier-core.js` (one clustering source); `scripts/lambda.sh` follows the link, so the zip holds the real file.

## Invariants and limits
- `src/` currently lacks `countryBoxes.json` (required by linked `classifier-core.js`; do not redeploy until linked).
- Jev cost logging assumes `$0.042 / 1M` input tokens and free output.
- Candidate merge & scoring thresholds: same-story merge uses same primary country + (shared non-frequent entity `<= 5%` of window event articles, or title Jaccard `>= 0.3`); Jev scores only stories with `>= 2` outlets or `severity === 5`.
- Selection gates & quotas: `P(done) >= 0.6`, `new >= 0.4`, `impact` (+`0.5` policy lift for `policy/economy/markets/diplomacy/election`) `>= 1.5` (`>= 2` for severity 2); 1-outlet rescue needs lifted impact `>= 3.5` (max `2` rescues); GDACS-alerted disaster stories skip done/impact gates and a Red alert gets a reserved slot; quotas cap categories at `ceil(25%)`, primary countries at `2`, shared-country conflict wars at `1`, and reserve `1` slot per `MUST_HAVE` category (`climate, science, society, energy, business`) with lifted impact `>= 2`.

## Tests
- `cd backend/pipeline/newsSelectionShadow/src && node selection-core.test.mjs` (offline).
