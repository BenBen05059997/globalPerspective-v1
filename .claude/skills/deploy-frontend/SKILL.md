---
name: deploy-frontend
description: Verify/build/package frontend changes locally or release them to the explicit Cloudflare or legacy GitHub Pages target. Use when the user asks to build, deploy, publish, update the live site, or release frontend changes.
allowed-tools: Bash, Read, Grep, Glob
---

# Build and release the frontend

Run [`./deploy.sh`](../../../deploy.sh) at the repo root for local verification, build and packaging. Stop on failure. Packages and manifests live in `.site-releases/` under their artifact hash.

Each upload or Pages release needs [explicit approval for that target in the current message](../../../CLAUDE.md). An unlinked route is still public. A `workers.dev` URL can use real backend integrations.

## Release targets

- `./deploy.sh --target candidate` uploads to `globalperspective-site-candidate`.
- `./deploy.sh --target production` uploads to `globalperspective-site`. Commit packaged changes first. HEAD must be contained in `origin/main`. Check the live version in Cloudflare.
- The [front Worker](../../../cloudflare/front-worker/README.md) needs separate approval. Preserve routes, bindings, secrets and compatibility settings. Lambdas deploy separately through `scripts/lambda.sh`.

Keep operator-owned `docs/config.js` intact. Packaging validates the production config separately. The ignored `frontend/public/config.js` is incomplete. For a base path change check `resolveBasename()` in [App.jsx](../../../global-perspectives-starter/frontend/src/app/App.jsx) and rebuild.

## Smoke checks

Open the target in a private window. Production is https://globalperspective.net.
Use GET to inspect a response body. The [front Worker](../../../cloudflare/front-worker/production/worker.mjs) handles HEAD with the same status and headers as GET and omits the body.
Check the [offline tests](../../../cloudflare/front-worker/production/worker.test.mjs) for expected headers and rendered copy. The candidate should send `X-Robots-Tag: noindex`. The public site should allow indexing on public pages.

1. Check `/` and `/briefings` with and without `-A "Googlebot/2.1"`. Look for `cf-worker-bot` on rendered pages. An available daily brief has a dated title and lists top stories when present.
2. Follow a real story link from the brief. Verify the title when preview data is available. Without preview data the Worker returns the app shell.
3. Confirm `/map` redirects to `/` and `/analyze` redirects. A shared `/analyze/s/abc` link should get the app shell even for a crawler.
4. Confirm `/sitemap.xml` returns XML. The Worker builds it from current indexes with the packaged sitemap as fallback. Check `/rss` for RSS XML and `/data/world/latest.json` for `cf-worker-data`.

After production passes, use the matching upload record to run `./deploy.sh --target mark-verified --artifact HASH --version-id UUID`. Check `.site-releases/last-verified.json`.

## Recovery

Restore the previous Worker version to roll back production. Use Pages only for a Cloudflare hosting failure. See [decision 0019](../../../project-docs/decisions/0019-frontend-hosting-two-worker-cloudflare.md) for cutover rollback and retirement approval. Keep `docs/` available for packaging the config, blog and white paper.

- To recover an archived build, run `./deploy.sh --target stage-pages --artifact HASH`. This preserves `config.js`, `CNAME` and `.nojekyll`. Review the staged `docs/` and commit and push only with Pages authorization. Running `legacy-pages` afterward would overwrite the archive.
- To build a fresh fallback, use `./deploy.sh --target legacy-pages --commit "Descriptive message" --push`. Omit `--push` for local review. `--skip-build` reuses `dist/`. The [legacy script](../../../scripts/deploy-pages-legacy.sh) strips private source maps, matches `404.html` to `index.html` and checks `config.js`. Verify on `benben05059997.github.io`.
