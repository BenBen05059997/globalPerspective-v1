# Shared frontend code

Use this folder for behavior shared by multiple features and for the app shell’s common dependencies.
Keep imports one-way from `app` through `features` to `shared`. See the [route index](../app/README.md#routes) to find a page.

## Find the owner

| Task | Start here |
| --- | --- |
| Load public data | [Record views](api/recordViews.js), [freshness](api/viewsFresh.js) and [action proxy](api/restProxy.js). Each reader defines its own fallback. |
| Trace an edition | [Topics](data/useGeminiTopics.js), [Today](api/todayView.js), [archive](api/archiveRange.js), [briefs](api/briefViews.js) and [forecasts](api/forecastViews.js). |
| Check access or caching | [Auth](contexts/AuthContext.jsx), [shared hooks](hooks/) and [cached queries](api/useCachedQuery.js). Public reads work signed out. Enforce tier limits on the server. |
| Handle failures | [Error reporting](api/errorSink.js) and [chunk recovery](api/preloadReload.js). Distinguish missing records from failed reads. |
| Link an entity | [Addresses](lib/links.js), [country identity](lib/countries.js) and [EntityLink](ui/EntityLink.jsx). Reuse the canonical country table. |
| Explain a connection | [Link selection](lib/linkLine.js), [alias lookups](hooks/useStoryLinkLine.js) and [StoryLinkLine](ui/StoryLinkLine.jsx). Reserve confirmation wording for reviewed links. |
| Display a claim or forecast | [ClaimTag](ui/ClaimTag.jsx), [branch wording](lib/branchWording.js), [deadlines](lib/deadlines.js) and [risk tiers](lib/riskTiers.js). |
| Explain timing | [Date helpers](lib/dateUtils.js) and [freshness rules](lib/freshness.js). Today and Yesterday use Tokyo dates. Archive keys use UTC. |
| Change visuals | [Components](ui/), [CSS tokens](styles/tokens.css), [canvas tokens](styles/tokens.js) and [map kit](map/). Generate [country geometry](map/countryGeo.js) with [the generator](../../../../scripts/gen-country-geo.mjs). |

## Checks

From the frontend directory run `npx vitest run src/shared`. From the repository root run
`node quality/check_feature_cycles.mjs` and `node scripts/check-shared-sync.mjs` for mirrored rules and fixtures.
See the [code index](../../../../project-docs/START_HERE.md) for style checks and [working rules](../../../../CLAUDE.md) for verification.
