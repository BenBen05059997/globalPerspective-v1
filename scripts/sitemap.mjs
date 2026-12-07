// The sitemap, generated at packaging time (never hand-kept): the public, fixed-address pages of the app plus the packaged blog pages.
// `sitemapXml` is pure; `readAppRoutes` and the CLI below read the repo, so Cloudflare packaging (prepare-site-assets.mjs) and the
// legacy docs/ release (scripts/deploy-pages-legacy.sh) write the same file from the same function.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_SRC = path.join(SCRIPT_DIR, '../global-perspectives-starter/frontend/src');
export const SITE_ORIGIN = 'https://globalperspective.net';

// Routes a robot should not index: sign-in, account and membership, the board, the operator page, the crash-test route.
const NOT_INDEXED = new Set(['/signin', '/auth/callback', '/account', '/membership', '/board', '/ops', '/__boom']);

/** The <Route path> values of App.jsx as {path, element} (ROUTE.* and OPS_ROUTE resolved from their sources); `*` left out. */
export function parseAppRoutes({ appJsx, linksJs, opsJs }) {
  const ROUTE = Object.fromEntries([...linksJs.matchAll(/^\s+(\w+): '([^']*)',?\s*$/gm)].map((m) => [m[1], m[2]]));
  const OPS_ROUTE = opsJs.match(/OPS_ROUTE = '([^']+)'/)[1];
  return [...appJsx.matchAll(/<Route path=(?:"([^"]*)"|\{(.+?)\})\s+element=\{<(\w+)/g)]
    .map((m) => ({ path: m[1] !== undefined ? m[1] : new Function('ROUTE', 'OPS_ROUTE', `return ${m[2]};`)(ROUTE, OPS_ROUTE), element: m[3] }))
    .filter(({ path: p }) => p !== '*');
}

/** The sitemap XML. routes: parseAppRoutes output; blogFiles: packaged `blog/<slug>/index.html` paths. */
export function sitemapXml({ routes, blogFiles }) {
  const pages = routes
    .filter(({ path: p, element }) => !p.includes(':') && !element.endsWith('Redirect') && !NOT_INDEXED.has(p))
    .map(({ path: p }) => p);
  const blog = blogFiles.map((file) => `/${file.replace(/index\.html$/, '')}`);
  const urls = [...new Set([...pages, ...blog])];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    urls.map((u) => `  <url><loc>${SITE_ORIGIN}${u}</loc></url>\n`).join('')}</urlset>\n`;
}

export async function readAppRoutes() {
  const read = (rel) => readFile(path.join(FRONTEND_SRC, rel), 'utf8');
  return parseAppRoutes({ appJsx: await read('app/App.jsx'), linksJs: await read('shared/lib/links.js'), opsJs: await read('features/ops/index.js') });
}

// node scripts/sitemap.mjs <output file> <blog file>...   (the legacy docs/ release)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [output, ...blogFiles] = process.argv.slice(2);
  await writeFile(output, sitemapXml({ routes: await readAppRoutes(), blogFiles }));
}
