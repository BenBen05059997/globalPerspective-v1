# Global Perspectives CLI (`gp`)

Terminal client for [globalperspective.net](https://globalperspective.net) (npm package `global-perspectives`, zero runtime dependencies, Node 18+).

## Commands

| Command | Output | Source |
|---|---|---|
| `gp today` | Interactive terminal UI (TTY) or flat grouped list of today's topics (piped) | Read API `today` action |
| `gp today --json` | Raw JSON payload for today's topics | Read API `today` action |
| `gp countries` | Top 15 countries mentioned in today's news | Read API `today` action |
| `gp countries --json` | All briefed countries (`{ builtFrom, count, countries }`), sorted by `riskScore` desc | Public view `index/countries.json` |
| `gp country "<name>"` | Country intelligence briefing (risk level, trajectory, bottom line, key developments) | Read API `country_preview` action |
| `gp country "<name>" --json` | Raw JSON country briefing (quote multi-word names and pass `--json` after the name) | Read API `country_preview` action |
| `gp thread <id>` | Story timeline (`stepCount`, `dropRedatedRepeats`-filtered steps, `writtenLate` markers, `primary`-first sources without excerpts) plus `ANALYSIS (our model's judgment)` or `No analysis yet for this story.` Follows `aliasOf` once | Public view `stories/<id>.json` |
| `gp thread <id> --json` | Structured JSON story payload (`--json` accepted before or after `<id>`) | Public view `stories/<id>.json` |
| `gp help` | Usage and command summary | Local |

## Packaging and tests

- Offline tests: `cd cli && npm test` (`node --test`, uses `test/fixtures/sample-views.json`, no network).
- Published tarball (`package.json` `"files": ["index.js"]`): ships `index.js`, `package.json`, and `README.md` only (excludes tests and fixtures). Publishing to npm requires explicit operator approval.

## Known limits

- `gp country <name> --json` currently takes only `args[1]`, so unquoted multi-word names (e.g. `gp country United States --json`), leading `--json` (`gp country --json Iran`), or missing names return `null` with exit 0.
- `gp countries` (non-JSON) counts mentions in today's news, which can list countries without a briefing.
- Non-TTY `gp today` does not print `threadId`s.
