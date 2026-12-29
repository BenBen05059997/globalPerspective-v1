# backend

Use [functions.json](../scripts/functions.json) to find the directory and deployment restrictions for each Lambda. Check [live AWS](../project-docs/START_HERE.md) for what runs in `ap-northeast-1`.

## Groups

- [pipeline](pipeline/README.md): fetches and analyses the news, and writes the topics, threads and country records. Its Lambdas also write the daily model notes into the record.
- [situations](situations/README.md): ingests disaster and conflict feeds and tracks ongoing situations for the map.
- [predictions](predictions/README.md): draws the weekly sample and settles the forecasts behind the track record.
- [distribution](distribution/README.md): daily and weekly briefs, subscriber email, breaking alerts, social posts.
- [read-api](read-api/README.md): what the browser calls: the content proxy, saved items, preferences, shares and error reports.
- [membership-studio](membership-studio/README.md): Polar billing, and the retired Analysis Studio Lambda (no page calls it).
- [monitoring](monitoring/README.md): supplies `/ops` health and quality data. See the [alert policy](../project-docs/decisions/0067-no-pipeline-alarms-ops-shows-failures.md) before changing any monitor.
- [record](record/README.md): the world's memory: daily facts, weekly readings, the notes the Lambdas write, and the static views the pages read.
- [board](board/README.md): public presets and personal boards for signed-in readers.
- [shared](shared/README.md): helper modules several Lambdas use. Not a Lambda.

How the groups connect: [ARCHITECTURE.md](../project-docs/architecture/ARCHITECTURE.md) and [ARCHITECTURE_TIMELINE.md](../project-docs/architecture/ARCHITECTURE_TIMELINE.md).

## A Lambda folder

- `backend/<group>/<name>/src/` holds the local source. Start with `index.js` and check for a package manifest before running npm commands.
- Where present, `src/_shared` is a committed symlink to `backend/shared/src`; the deploy script zips it as real files.
- Tests sit in `test/` beside `src/` (a few keep a test script inside `src/`). Each folder has its own `README.md`.
- The folder name and the deployed name can differ (for example `newsInvokeGemini/` is deployed as `newsIngest` and `NewsProjectInvokeAgentLambda/` as `newsAgent`); `scripts/functions.json` maps each deployed name to its folder, runtime, group, features, schedules and whether the zip ships `node_modules`.
- Operator tools that run from a laptop sit in a group's `cli/` folder (`pipeline`, `distribution`, `record`), not in a Lambda.

## Deploying and storage

Deploy rules (`scripts/lambda.sh <name> diff` first; `scripts/lambda.sh` refuses `deployBlocked` entries) are in [CLAUDE.md](../CLAUDE.md). Storage rule (S3 for the world, DynamoDB for the user): [DATA_STRATEGY.md](../project-docs/architecture/DATA_STRATEGY.md).
