# Application shell

[App.jsx](App.jsx) owns the routes, lazy loading and authentication bridge. Keep the route list aligned with the [front Worker](../../../../cloudflare/front-worker/production/worker.mjs).

- [Layout](layout/Layout.jsx) owns navigation, the footer and [help](layout/HelpPanel.jsx). Preserve the stylesheet import order covered by [layout tests](__tests__/layout.test.jsx).
- [Page views](pageViews.jsx) waits for the route title. Keep its layout effect ahead of page title updates and automatic page views disabled in [index.html](../../index.html).
- [Error handling](errors/ErrorHandling.jsx) reports crashes while navigation stays available. See [boot UI](../shared/ui/boot/) for route loading.

## Routes
| Address | Feature folder | Page or action |
|---|---|---|
| `/` | [map](../features/map/README.md) | `SituationHome`, the map console |
| `/today` | [home](../features/home/README.md) | `Home` (eager import) |
| `/weekly` | [threads](../features/threads/README.md) | `WeeklyPage` (`?section=countries` redirects to `/weekly/countries`) |
| `/weekly/thread/:threadId` | [threads](../features/threads/README.md) | `ThreadPage` |
| `/weekly/countries`, `/weekly/country/:countryName` | [countries](../features/countries/README.md) | `CountryListPage`, `CountryPage` |
| `/briefings` | [briefings](../features/briefings/README.md) | `BriefingsPage` (modes read, weekly, present) |
| `/track-record`, `/track-record/text` | [track-record](../features/track-record/README.md) | `TrackRecordPage`, `TrackRecordText` |
| `/board`, `/board/:boardId` | [board](../features/board/README.md) | `BoardPage` (personal boards for signed-in readers, public boards for visitors) |
| `/ops` | [ops](../features/ops/README.md) | `OpsPage` (operator only; `OPS_ROUTE` from the feature's `index.js`) |
| `/analyze/s/:id` | [analysis-studio](../features/analysis-studio/README.md) | `SharedAnalysisPage` (read-only shared run) |
| `/signin`, `/auth/callback`, `/account`, `/membership` | [account](../features/account/README.md) | `SignIn`, `AuthCallback`, `Account`, `MembershipPage` |
| `/about`, `/contact`, `/disclosures`, `/privacy`, `/whitepaper` | [static](../features/static/README.md) | `AboutContact`, `Contact`, `Disclosures`, `PrivacyTerms`, `WhitepaperPage` |
| `/__boom` | app | deliberate render crash for the smoke test (not linked) |
| `*` | app | `NotFound` (links to the map and Stories) |

## Legacy redirects

[MapRedirect](MapRedirect.jsx) sends `/map` and `/breaking` to `/` with query and hash intact.
[LegacyRedirects](LegacyRedirects.jsx) covers the old daily, weekly brief, Studio, spider and country links, plus [breaking alert IDs](../features/breaking/README.md).
Compare [redirect tests](__tests__/legacyRedirects.test.jsx) with the Worker before changing public addresses.

## Imports and checks

Use a feature’s `index.js` for cross-feature imports. Route pages load separately in [App.jsx](App.jsx).
[CountryPage](../features/countries/CountryPage.jsx) also loads the story map lazily to keep it out of the initial bundle.
See [lint rules](../../eslint.config.js) and [shared code](../shared/README.md).

From the frontend directory run `npx vitest run src/app`. From the root run `node quality/check_feature_cycles.mjs`.
