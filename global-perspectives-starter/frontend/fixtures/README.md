# Frontend fixtures

## `world.json`

The live map bundle (`world/latest.json`, the object the map/home fetches; field meaning: `project-docs/architecture/DATA_STRATEGY.md`
§5) as read on 2026-12-06, unchanged: 44 situations, 27 open, no GDACS alert. **Local dev only:** `npm run dev:fixture` serves it at
`/data/world/latest.json` (the same dev-server plugin as `record-views/`, `vite.config.js`); its dates move with the record-views
fixture and its `generated_at`, `next_expected_at` and source times are now. The build never loads it. Production reads the tracker's
real bundle through the Worker's `/data/*` route. It pairs with `record-views/index/today.json`: 10 open pins belong to a story of
that edition (one, in Yemen, only through a thread merged into the Houthi–Saudi story), 17 do not.

## `record-views/`

A hand-made set of record views (`/data/record/views/*`, the files `newsStoryRecord` writes) for checking the story page
and the Stories list with no network. **Local dev only:** `npm run dev:fixture` (`vite --mode fixture`) adds a dev-server
plugin (`vite.config.js`, `apply: 'serve'`) that answers `/data/record/views/*` from this folder; a file not here is a
404. Every date in a file is moved by the days from `manifest.json` `factsThrough` to today, and the manifest's
`builtAt` is now, so the stories stay fresh (`factsThrough` is 2026-12-06, the day of the real edition below). The build never loads
the plugin or these files.

Open `/weekly/thread/thread-fixture-harbour-plan`: an entry of each `role` (start, move, measure), a written-late
entry (0061), a placed article row, an entry merged in from `thread-fixture-harbour-union` (alias view), and judged
links in both directions (`thread-fixture-port-strike` feeds in, `thread-fixture-freight-rates` is fed into; that one
has no analysis, so Read in full shows its plain timeline list). `index/today.json` is real builder output (`newsStoryRecord`, the 6 Dec 2026 12:35 UTC refresh state, with the first-screen stamps
`read`, `move`, `stepDates`, `watchDated` and `firstScreen`; `move.note.otherWay` added later as the fixed builder stamps it, from the stored drift notes: false on all three notes): 21 stories, lead "Tanker fires in the Strait of Hormuz". Its headlines
are real news of that day; its story ids have no story file here, so "Full story" opens a story page that says it is not found.
The story files here (`thread-fixture-*`) are hand-made: every headline starts with "Fixture" and is test text, not news. `src/features/threads/__tests__/recordViewsFixture.test.js` checks every file against the schemas in
`backend/record/newsStoryRecord/schema/views/`.
