# read-api

This group answers the browser. It serves topics, analysis, briefs and forecasts to every visitor, and
account features (saved items, notification settings, country follows, share links) to signed-in members. It also
takes browser error reports.

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the read proxy and the per-user endpoints that serve every page. Timeline: writes no facts or readings; serves raw tables and S3 JSON; most pages now read the record views first and ask these actions only for what a view lacks, so the actions shrink as step 5 retires the world tables. See [ARCHITECTURE_TIMELINE.md](../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Architecture

| Lambda | What it does | README |
|---|---|---|
| newsReadApi (repo dir `newsSensitiveData`; replaces `newsSensitiveData-dev`, kept `deployBlocked` for rollback) | The site's public read proxy; one handler, many `action` values. | [README](newsSensitiveData/README.md) |
| newsRecommend | Recommendations, notification preferences, country follows, breaking-alert feed, email unsubscribe. | [README](newsRecommend/README.md) |
| newsSavedItems | Saves, unsaves and lists a member's bookmarks. | [README](newsSavedItems/README.md) |
| newsSharedAnalysis | Creates, serves and deletes unlisted shared-run links (the site only reads and deletes since the Studio retired 2026-10-20). | [README](newsSharedAnalysis/README.md) |
| newsClientErrors | Public sink that counts uncaught browser errors. | [README](newsClientErrors/README.md) |

## Pipeline

1. A page hook in the browser calls `restProxy.js` with an `action` and payload. The address comes from `docs/config.js`: `SENSITIVE_PROXY_ENDPOINT` for the proxy, and one Function URL each for saved items, preferences, share links and error reports.
2. The proxy URL is the API Gateway `/proxy` resource, which invokes newsReadApi. Public reads default to the free tier for missing or invalid tokens. The operator-only `ops` action returns 403 without authorized access.
3. The handler fetches from DynamoDB (or the record's notes and views in S3, per the read flags) and returns JSON. Account calls go to their own Lambda, which checks the Firebase token first.
4. The map feature reads the S3 world store through the Cloudflare Worker `/data/*` route instead; that path does not touch this group.

Proxy actions and the feature that calls each (found by grep in `frontend/src`). Where the record holds a view of the same thing, the page reads the view first and calls the action only as its fallback: the track record (0044), the list pages (analyses, web, countries, weekly archive index; 0046) and the briefs (0048). The actions stay served until the world tables retire (step 5). Forecasts and the track-record scores have no action: `prediction_snapshot` and `prediction_track_record` were removed on 2026-11-01 (400 "Unsupported action"); pages read the record's `forecasts/<threadId>.json` and `track-record.json` views (decisions 0044, 0052).
- Home and Today (`/today`): `topics`, `today`, `corrections_feed`.
- Thread pages (`/weekly/thread/:id`): `narrative_thread`, `thread_analysis`, `systems_analysis`, `web_index`, `summary`, `prediction`, `trace_cause`, `archive_range`.
- Country pages (`/weekly/country/:name`): `country_intelligence`, `country_facts`, `country_history`.
- Briefings (`/briefings`): `daily_brief`, `latest_daily_brief`, `weekly_brief`; the next question comes from the record's forecasts view.
- Track record (`/track-record`): `corrections_feed` (the corrections ledger); the scores come from the record view `track-record.json` only (decisions 0044, 0052).
- Map reuses `topics`, `archive_range`, `narrative_thread`, `summary`.
- Operations (`/ops`) calls [ops](newsSensitiveData/src/ops.js) for the private file. The public health view is separate.
- The [front Worker](../../cloudflare/front-worker/README.md) can fall back to `country_preview` and `thread_preview` and proxies RSS. The [CLI](../../cli/README.md) uses `country_preview` for a country and public views for story detail. Check [action dispatch](newsSensitiveData/src/index.js) for supported operations.

Other Lambdas' actions: newsRecommend `get_prefs`, `set_prefs`, `follow_country`, `unfollow_country`, `list_alerts`, `get_alert` (both serve only operator-confirmed breaking alerts), `unsubscribe`; newsSavedItems `save_item`, `unsave_item`, `get_saved_items`.

## Shared code

- newsReadApi: `briefs`, `categoryLabels`, `dayZero`, `firebaseAuth`, `links`, `noteReads`, `recordReads`, `resolveIso3`.
- newsRecommend: `firebaseAuth`, `httpReply`, `links`, `recordReads`.
- newsSavedItems: `firebaseAuth`, `httpReply`. newsClientErrors: `httpReply`.
- newsSharedAnalysis uses none from `backend/shared/src` (ships synced copies of frontend analysis-studio modules). See the [shared README](../shared/README.md).

## Known limits

- newsReadApi has no write path; the tier only caps depth, never gates access.
- CORS differs by Lambda. newsSharedAnalysis sends its own headers and its live Function-URL CORS is empty. newsClientErrors, newsRecommend and newsSavedItems rely on Function-URL CORS, which is populated live. newsReadApi has no Function URL and sends its own headers.
- `archive_range` returns light entries because of the 6 MB payload limit.

## How to check it

```
aws lambda get-function-url-config --function-name newsRecommend --region ap-northeast-1 --query 'Cors.AllowOrigins'
aws apigateway get-resources --rest-api-id ba4q3fnwq6 --region ap-northeast-1 --query 'items[].path' --output text
```
