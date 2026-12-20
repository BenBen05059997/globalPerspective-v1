# newsPostLinkedIn

The social poster. Posts new topics from the latest topic pool to LinkedIn and Bluesky, each with a 1200 x 630 picture: the story card of the topic's story, or the old world map when there is no card. A platform is active only when its credentials are set. Per platform: dedup by title fingerprint, per-run and rolling-24h caps, highest significance first.

## What a post holds
- Picture: for a topic with a `threadId`, `storyCardPost.js` GETs the story's public record views from the site (`<SITE_URL>/data/record/views/stories`, `forecasts`, `links`, plus `world/latest.json` only to order countries; a merged story follows `aliasOf`, and the links views of merged stories are read too). `storyCardData.js` turns them into one plain object (the one medium/strong link line, the one forecast) and `storyCardImage.js` draws it as SVG; sharp rasterises it. The picture's headline is the topic title being posted. Fonts are bundled (`fonts/`: Fraunces SemiBold for the headline, Inter, set up by `fontSetup.js`; Fraunces carries its OFL licence).
- Map fallback: no `threadId`, no story view, or the card fails -> `mapImageGenerator.js` (world-map SVG template, Inter). If that fails too the post goes text-only. A picture failure never blocks a post.
- Forecast: `forecastSentence` makes one line from the story's forecast, "Our forecast: 55% by Jan 15 that ...". LinkedIn gets it after the summary; Bluesky gets it in the 300-character post as room allows (the forecast words are cut first, then the forecast is dropped, then the title is cut). In the picture the link block leads when the story has a medium or strong link to a story in other places (the forecast is then one short line above the footer); without such a link the forecast leads.
- LinkedIn text: `[Category] title`, the topic SUMMARY (from `SUMMARIZE_PREDICT_TABLE`, markdown stripped, cut at a sentence), the forecast line, "Read full analysis: <story page>" and up to four hashtags; at most 3000 characters.
- Bluesky text: `[Category] title`, forecast, the site's bare host as the link text, hashtags. The host is made a link to the story page by a link facet (UTF-8 byte range). The picture embed carries `aspectRatio` 1200 x 630 so the app shows it at its own size.
- The story page link comes from `src/_shared/links.js` (`storyHref`, `absoluteUrl`) when the topic has a `threadId`, else the site root.

## Deployment
- Deployed name `newsPostLinkedin` (lower-case "in"; folder `newsPostLinkedIn`), handler `index.handler`, `nodejs24.x`, 512 MB, 90 s, group `distribution` (scripts/functions.json). Last deployed 2026-11-24 (read 2026-12-06).
- Trigger: Scheduler `InvokeLinkedIn` `cron(20 */3 * * ? *)` Asia/Tokyo, ENABLED (read 2026-12-06).
- Deploy: `scripts/lambda.sh newsPostLinkedIn diff|package|deploy` (deploy needs operator authorization per CLAUDE.md). The zip ships node_modules (sharp linux-x64 binaries).

## Reads / writes
- Topic pool: DynamoDB `TOPICS_DDB_TABLE` item `id = latest`; with `RECORD_READS=record` (live value, read 2026-12-06; `ddb` default | `record` | `compare`, decision 0054) it comes from the record view `index/today.json` instead, falling back to DynamoDB when the view is missing or older than 9 h. `compare` logs `[record-reads]` and posts from DynamoDB. Needs `s3:GetObject` on `record/views/*`.
- DynamoDB `SUMMARIZE_PREDICT_TABLE`: `<SUMMARY_PREDICT_PK_PREFIX><topicId>` (default `TOPIC#`), SK `SUMMARY` (LinkedIn only).
- DynamoDB `SOCIAL_POSTS_TABLE`, else `LINKEDIN_POSTS_TABLE` (live: only `LINKEDIN_POSTS_TABLE` is set): writes `POSTED#<PLATFORM>#<fingerprint>` (30-day `ttl`); the legacy `POSTED#<fingerprint>` is also checked for LinkedIn; the daily count is a Scan.
- Site: GETs `<SITE_URL>/data/...` for the story card (8 s timeout). `SITE_URL` is unset live, so it defaults to `https://globalperspective.net/`.
- External: LinkedIn `api.linkedin.com/rest/images` and `/rest/posts` (version `202601`); Bluesky `bsky.social/xrpc` (createSession, uploadBlob, createRecord). Each of these calls has a 20 s limit. A platform that lets one call (picture upload or post) run past it gets no further call in that run: the topic is not posted and not recorded as posted, the platform's remaining topics wait for the next run, and the other platform still runs. This bounds the wait for a platform that has stopped answering (one limit per platform and run). It does not bound slow answers: a topic takes up to three calls on a platform, each with its own limit, so a platform that answers every call just inside 20 s can use about 60 s on one topic, and such a run can still end at the function's 90 s. A picture upload that is refused (any answer other than a timeout) still falls back to a text-only post.
- Env the code reads: `TOPICS_DDB_TABLE`, `SUMMARIZE_PREDICT_TABLE`, `SOCIAL_POSTS_TABLE`/`LINKEDIN_POSTS_TABLE`, `SITE_URL`, `SUMMARY_PREDICT_PK_PREFIX`, `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_PERSON_ID`, `BLUESKY_IDENTIFIER`, `BLUESKY_APP_PASSWORD`, `MAX_POSTS_PER_RUN` (5), `MAX_POSTS_PER_DAY` (100), `RECORD_READS`.

## Gotchas
- Throws when a table env name is missing; with no platform credentials it returns `skipped`.
- A platform that attempted posts and posted none makes the run throw after all platforms ran (`Every attempted post failed on <PLATFORM>`), so the Lambda Errors metric counts it; partial success returns normally. A 401/403/429 stops that platform's run.
- The live env also carries Mastodon, Telegram, Farcaster and Nostr settings, and `nostr-tools` and `ws` are dependencies, but the code posts only to LinkedIn and Bluesky.

## Invariants and limits
- `fontSetup.js` must copy bundled TTFs to `/tmp/fonts` and configure fontconfig before `sharp` renders (Lambda has no `/usr/share/fonts` and `librsvg` ignores `@font-face`/woff2); `"Fraunces 72pt"` must stay quoted in SVG/CSS or `librsvg` rejects `72pt` and falls back to Times.
- `pickLinkLine`, `pickForecast`, and `CATEGORY_MAP` are manual mirrors of frontend `shared/lib/linkLine.js`, `features/threads/lib/forecastOutcome.js`, and `shared/lib/crisisHue.js` (not guarded by `scripts/check-shared-sync.mjs`).
- Story-card map invariants: frame width capped at 1/3 of world (`MAX_W`), islands >`100` map units (~30 deg) from main landmass omitted, date-line rings split at >`500`-unit jumps, and link arrows require >=24 px separation, stop 8 px short of borders, and zoom up to 90% fill (`MIN_ZOOM_W=10`) to reach >=70 px visible length.

## Tests
- `cd backend/distribution/newsPostLinkedIn/src && npm test` (`node --test ../test/*.test.js`, offline: DynamoDB, site fetch, picture drawing and platform fetch stubbed). `test/renderStoryCards.js` is a helper that renders sample cards to look at.
