# Global Perspectives — agent instructions

Start with the [code index](project-docs/START_HERE.md). Read the relevant source, tests and nearby README.
Check the running service before reporting live behavior. Never infer a provider from a legacy env name.
Before editing or deploying a Lambda, run `scripts/lambda.sh <name> diff`. Resolve deployed-only changes first.
Respect `deployBlocked`, especially the parked credits code in `newsAnalyze`.

## Verify locally

- Docs/backend — `node quality/check_docs.mjs && node quality/check_links.mjs && node scripts/check-shared-sync.mjs`
- Inventory or AWS changes — `node quality/check_aws_inventory.mjs`
- Frontend — `cd global-perspectives-starter/frontend && npm run verify`. Click every touched control in a browser and disclose anything untested.
- Pre-commit and pre-push run selected checks. There is no CI.

Keep the [design](project-docs/architecture/ARCHITECTURE.md) current when a route, feature, Lambda, schedule, store, prefix or data flow changes.
Link new docs from the index. Record lasting decisions in the relevant design or decision record. Use git history for routine changes.

## Working style
- Reversible work: keep going; report what changed and why. Diagnose-first requests: report, then wait.
- A design discussion is not a build go-ahead; don't drop existing features without asking.
- Stop and ask on: a verify failure you can't fix, ambiguity with irreversible outcomes, business
  decisions (pricing, positioning, legal copy), or anything in Authorization below.
- Simplest code, no duplicated logic; delete replaced paths.
- Commits: plain descriptive summaries, explicit paths, one coherent change per commit.

## Authorization
Standing (operator, 2026-07-01): Lambda code and configuration updates for work the operator asked
for — `aws lambda update-function-code/-configuration/-url-config`, `aws events`, `aws scheduler`,
non-destructive `aws dynamodb` reads/writes. Run each as a single bare command. Env changes: fetch →
merge → write the full map; pass secrets via a temp file. Verify after.
`git push` is allowed once checks pass. The remote belongs to BenBen05059997; on a 403 run
`gh auth switch --user BenBen05059997`, push, switch back.

Needs a fresh "yes" in the current message every time:
- Frontend releases: `./deploy.sh --target candidate|production|legacy-pages` (plain `./deploy.sh`
  only builds locally). See `.claude/skills/deploy-frontend/` and `.claude/skills/deploy-frontend/DEPLOYMENT_NOTES.md`.
- secret values, IAM changes, Firebase auth config, `.env*`, `docs/config.js`
- Polar / billing code or config (credits are parked)
- enabling user-facing sends (email crons), destructive data ops (delete tables/items/S3 prefixes)
- new paid APIs or dependencies

## Product rules
- Never invent facts (prices, dates, URLs, handles) — find them in the repo or ask.
- No placeholder or "something went wrong" UI: fail empty/honest and report to the error sink.
- Public data hooks never gate on sign-in; membership limits are server-side.
- Lambda Function-URL CORS: if the function's code emits `Access-Control-Allow-Origin`, its
  Function-URL CORS config must be empty; otherwise it must be populated. Grep before touching either.
