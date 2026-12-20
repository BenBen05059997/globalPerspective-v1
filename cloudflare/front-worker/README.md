# Front Worker sources (`globalperspective-rss`)

The sources of the Cloudflare Worker in front of globalperspective.net. No script in this repo uploads any of them: an
upload is a production change and needs the operator's explicit yes. Which version is live is a Cloudflare fact (dashboard
or `wrangler versions list`); it is not recorded here.

| Path | What it is |
|---|---|
| `baseline/worker2.mjs` (+ sanitized `capture.json`) | Captured source of the production Worker before 2026-10-20. The rollback target; the candidate wraps it. |
| `production/worker.mjs` | The Worker to deploy: baseline plus the changes below. |
| `candidate.mjs` | Wrapper around the baseline for `next.globalperspective.net` only: GET/HEAD `/blog` and `/blog/*` go straight to the origin, and every response gets `X-Robots-Tag: noindex`. Other hosts get baseline behaviour. A two-module upload (it imports `baseline/worker2.mjs`). |

## What `production/worker.mjs` does

- `/data/<key>` reads the private world bucket with SigV4. Only keys matching `DATA_ALLOWED` are served: `world/*.json`,
  `situations/state/*.json` and `record/views/*.json`. `stories/state/*.json`, facts, runs, inboxes and readings are not
  in the allowlist.
- `POST /api/errors` is the client-error sink's same-origin endpoint: a request whose `request.cf.asn` is in `DATA_CENTRE_ASNS` (8075, Microsoft) gets 204 and
  nothing is sent on; any other is forwarded (body, content-type, user-agent) to the newsClientErrors Function URL (`CLIENT_ERRORS_URL`) and its
  status and body come back. Other methods get 405. Never cached.
- `/rss` proxies the RSS action of the read API (which builds the feed from the record's today view when its `RECORD_READS` says so, decision 0054).
- Real 301s (query string kept) for retired addresses: `/daily`, `/daily/:date`, `/weekly-brief` (to `/briefings?mode=read|weekly`),
  `/spider-demo` (to `/weekly?view=web`), `/map` (to `/`),
  `/weekly?section=countries` (to `/weekly/countries`) and `/analyze` (to the first `?stories=` thread's story page, else
  `/weekly/countries`). The client redirects in `src/app/LegacyRedirects.jsx` and `MapRedirect.jsx` are the fallback.
- `/sitemap.xml` (for all clients, GET/HEAD) serves the fixed public addresses (kept in step with `scripts/sitemap.mjs`), every country in `index/countries.json` (`/weekly/country/<name>`), and every non-alias story in `index/active.json` with `stepDays >= 2` (`/weekly/thread/<id>`, omitting 1-day stories), while `manifest.builtAt` is under 9 hours old; otherwise it falls through to the packaged static `/sitemap.xml` on the site Worker.
- Bot pre-render: story pages (`/weekly/thread/:threadId`, Option 5A: timeline steps, outlets with clean links and stored `publishedAt` dates only, `writtenLate` notes, and separated `Model judgment` with the 150-question forecast unlock note — whether `analysis` is present or `null`), `/weekly` (from `index/weekly.json` + `index/countries.json` without `index/analyses.json`), `/weekly/countries` (from `index/countries.json` + `index/weekly.json` with the 30-day briefing age cutoff), country pages (`/weekly/country/:countryName`), every `/briefings` mode (canonical = the edition served), `/today` (grouped latest edition, `Also in this edition`, separated `Model judgment`, 150-question track-record strip, and 24h earlier items), and `/track-record`. Every pre-rendered HTML `<head>` emits `<link rel="alternate" type="application/rss+xml" href="https://globalperspective.net/rss">`, and country links are emitted only for countries present in `index/countries.json`. Shared runs (`/analyze/s/*`) and the text twin `/track-record/text` are never pre-rendered. The root page lists the briefings modes.
- Where the pre-render reads (decision 0054): the record's public view files first, through the Worker's own SigV4 path (the objects `/data/record/views/*`
  serves), and the read API action only when no view answers. `/today` reads `index/today.json`, `index/countries.json` and `track-record.json`; a daily brief
  `briefs/daily/<date>.json` (the newest through `index/briefs.json`); a weekly brief `briefs/weekly/<weekOf>.json` (published weeks only); a story
  `stories/<id>.json` (its timeline entries, outlets, optional `analysis` and `forks`, plus `index/countries.json` and `track-record.json`); `/weekly` `index/weekly.json` and `index/countries.json`; `/weekly/countries` `index/countries.json` and `index/weekly.json`; a country `index/countries.json` (name to ISO3) and `countries/<ISO3>.json`. "The newest", the today view, the story
  and the country read only while `manifest.builtAt` is under 9 hours old. A missing, unreadable or stale view is not an error: the action (`topics`,
  `daily_brief`, `latest_daily_brief`, `weekly_brief`, `thread_preview`, `country_preview`) answers as before. The Worker reads no DynamoDB.
- `/track-record` for bots reads `track-record.json` (already public under `/data/record/views/`), the page's only source (decision 0044), under the same
  9-hour rule. No action stands behind it: a missing, stale or unexpected view gives the app shell. The page carries the view's counts (locked, resolved,
  void, open, awaiting check) and, below 150 resolved questions, the page's own "Accuracy score: not ready yet" sentence; from 150 on, and only when the
  view has a `scoring` block, the Brier sentence with the view's numbers (no skill verdict). Its sentences repeat `features/track-record` in the frontend
  and `worker.test.mjs` fails when they differ. Not on it: the July pilot, the dates the page estimates in the browser, and the ledger of changed reads,
  which is in no view (it is the gated `corrections_feed` action).
- GET/HEAD `/blog` and `/blog/*` skip the SPA-shell fallback and go to the origin, the site Worker (static pages packaged from `docs/blog/`).
- `HEAD` answers exactly as `GET` does (status and headers), without the body, for every path.
- Content-hashed build files (`/assets/<name>-<hash>.<ext>`) are served `Cache-Control: public, max-age=31536000, immutable`; every other
  response keeps the origin's headers (HTML, `config.js`, `/data` are unchanged).
- Everything else falls back to the SPA shell: status 200 for a client route, status 404 for any other path (no route, redirect, file or blog page).
  The route list is `APP_ROUTES` in `worker.mjs`; `worker.test.mjs` fails when it differs from the `<Route path>` values in `src/app/App.jsx`,
  so adding or removing a route there means editing that list in the same commit.

## The robot list (`BOT_PATTERNS`)

A request whose User-Agent contains one of the lower-case tokens in `BOT_PATTERNS` gets the pre-rendered page; every other request gets the app.
A token goes in only when its vendor's own documentation page names it and no ordinary browser's User-Agent can contain it; `worker.test.mjs`
holds the documented strings and the browser near misses. Added 2026-12-07, each read that day on the page beside it:

| Tokens | Read on |
|---|---|
| `oai-searchbot` | https://developers.openai.com/api/docs/bots |
| `claude-user`, `claude-searchbot` | https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler |
| `perplexity-user` | https://docs.perplexity.ai/docs/resources/perplexity-crawlers |
| `mistralai-user`, `mistralai-index`, `mistralai-training` | https://docs.mistral.ai/robots |
| `meta-externalagent`, `meta-externalfetcher`, `meta-webindexer` | https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers |
| `duckassistbot` | https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot |
| `amazonbot`, `amzn-searchbot`, `amzn-user` | https://developer.amazon.com/docs/amazonbot/amazonbot |
| `applebot` (in place of `applebot-extended`: a robots.txt name that, the page says, never crawls) | https://support.apple.com/en-us/119829 |
| `google-inspectiontool` (Search Console's URL inspection and the Rich Results Test) | https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers |
| `google-gemininotebook`, `googlemessages` | https://developers.google.com/crawling/docs/crawlers-fetchers/google-user-triggered-fetchers |
| `snap url preview service` | https://developers.snap.com/robots |
| `exasearchbot` (also matches `ExaSearchBot-Images`) | https://crawler.exa.ai/ |
| `exauser` (also matches `ExaUser-Images`) | https://exauser.crawler.exa.ai/ |

Read on those pages and on Bing's (https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0) and left out: the ads checkers
(`OAI-AdsBot`, `meta-externalads`, `adidxbot`), the browsers that act for a user and need the app (`Claude-Agent`, `Google-Agent`) and the
makers of page snapshots (`MicrosoftPreview`, `BingVideoPreview`, Google Web Preview). The tokens listed before 2026-12-07 were not re-read.

## Invariants and limits

- `/data/*`: `gp-worker-s3-reader` lacks `ListBucket`, so S3 answers missing keys with `403` — the Worker maps both `403` and `404` to `404`; public bundles send `public, max-age=60, s-maxage=300, stale-while-revalidate=600` (browser `max-age` prevents browsers from treating `s-maxage`-only copies as stale and double-fetching) and `Access-Control-Allow-Origin: *` on errors too.
- `/briefings` bot pre-render walks back up to `7 days` from `?date=` to find the nearest earlier daily edition, and malformed `/daily/:date` redirects fall back to the latest edition.
- Story record-view lookup follows `aliasOf` up to 5 hops (setting canonical to the target story) and falls back to `thread_preview` only when the target view is missing, stale, or holds neither entries nor `analysis`.
- `POST /api/errors` relies on `newsClientErrors` checking only method + JSON body (no Origin or source IP check).

## Tests

Offline; each compares against the baseline.

```sh
node --test cloudflare/front-worker/production/worker.test.mjs
node --test cloudflare/front-worker/candidate.test.mjs
```

## Uploading

Any upload must be code-only and keep the existing Worker name, routes, bindings, secrets, compatibility settings and other
live settings; never a bare `wrangler deploy`. Before upload, record the current deployed version and settings. Recovery is
a version rollback to the recorded version, or a controlled upload of the captured baseline source if it is unavailable.

How the upload of 2026-12-14 was done (Wrangler 4.147, each step with the operator's yes for the upload):
1. `wrangler deployments list --name globalperspective-rss`: note the live version id (the rollback target).
2. Copy the committed `production/worker.mjs` into an empty folder outside the repo, so that no `wrangler.jsonc` is picked up (the one in the frontend belongs to the site Worker).
3. From that folder: `wrangler versions upload worker.mjs --name globalperspective-rss --compatibility-date 2026-04-01 --message "<what, commit>"` (first with `--dry-run`). This creates a version and sends it no traffic; secrets are kept, routes are not touched.
4. `wrangler versions view <id> --name globalperspective-rss`: the two secrets and the compatibility date must be there. Fetch `/`, `/track-record` (with a robot User-Agent), `/rss` and `/data/world/latest.json` on the version's preview address.
5. `wrangler versions deploy <id>@100% --name globalperspective-rss --message "..." --yes`, then the curl checks in DEPLOYMENT_NOTES.
6. Back: `wrangler versions deploy <old id>@100% --name globalperspective-rss --yes`.
Process: `.claude/skills/deploy-frontend/DEPLOYMENT_NOTES.md`.
