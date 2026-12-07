// The sitemap, generated at packaging time (never hand-kept): the public, fixed-address pages of the app plus the packaged blog pages.
// `sitemapXml` is pure; `readAppRoutes` and the CLI below read the repo, so Cloudflare packaging (prepare-site-assets.mjs) and the
// legacy docs/ release (scripts/deploy-pages-legacy.sh) write the same file from the same function.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_SRC = path.join(SCRIPT_DIR, '../global-perspectives-starter/frontend/src');
export const SITE_ORIGIN = 'https://globalperspective.net';

// The blog pages packaged from docs/blog (the Cloudflare package and the legacy docs/ release both list these).
export const REQUIRED_BLOG_FILES = [
  'blog/index.html',
  'blog/ai-news-aggregation-guide/index.html',
  'blog/building-animated-loading-screens/index.html',
  'blog/country-risk-analysis-ai/index.html',
  'blog/geopolitical-intelligence-for-ai-agents/index.html',
  'blog/google-news-vs-ai-news/index.html',
  'blog/pair-intelligence/index.html',
  'blog/thread-and-country-intelligence/index.html',
];

// Every fixed-address app route that is not a redirect, classified once: the addresses a robot should index, or null for "not indexed".
// A route in App.jsx that is not in this table makes the generator throw. Routes with parameters and redirect elements are left out by rule.
// /briefings lists its two modes as separate pages: the front Worker pre-renders each with its own canonical (worker.mjs, briefings).
export const ROUTE_INDEXING = {
  '/': ['/'],
  '/today': ['/today'],
  '/privacy': ['/privacy'],
  '/about': ['/about'],
  '/disclosures': ['/disclosures'],
  '/contact': ['/contact'],
  '/track-record': ['/track-record'],
  '/track-record/text': ['/track-record/text'],
  '/briefings': ['/briefings?mode=read', '/briefings?mode=weekly'],
  '/weekly': ['/weekly'],
  '/weekly/countries': ['/weekly/countries'],
  '/whitepaper': ['/whitepaper'],
  '/signin': null,
  '/auth/callback': null,
  '/account': null,
  '/membership': null,
  '/board': null,
  '/ops': null,
  '/__boom': null,
};

const escapeXml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The <Route path> values of App.jsx as {path, element} (ROUTE.* and OPS_ROUTE resolved from their sources); `*` left out. */
export function parseAppRoutes({ appJsx, linksJs, opsJs }) {
  const ROUTE = Object.fromEntries([...linksJs.matchAll(/^\s+(\w+): '([^']*)',?\s*$/gm)].map((m) => [m[1], m[2]]));
  const OPS_ROUTE = opsJs.match(/OPS_ROUTE = '([^']+)'/)[1];
  return [...appJsx.matchAll(/<Route path=(?:"([^"]*)"|\{(.+?)\})\s+element=\{<(\w+)/g)]
    .map((m) => ({ path: m[1] !== undefined ? m[1] : new Function('ROUTE', 'OPS_ROUTE', `return ${m[2]};`)(ROUTE, OPS_ROUTE), element: m[3] }))
    .filter(({ path: p }) => p !== '*');
}

/** The sitemap XML. routes: parseAppRoutes output; blogFiles: packaged `blog/<slug>/index.html` paths. */
export function sitemapXml({ routes, blogFiles = REQUIRED_BLOG_FILES }) {
  const pages = routes
    .filter(({ path: p, element }) => !p.includes(':') && !element.endsWith('Redirect'))
    .flatMap(({ path: p }) => {
      if (!(p in ROUTE_INDEXING)) throw new Error(`sitemap: route ${p} in App.jsx is not classified in ROUTE_INDEXING (scripts/sitemap.mjs)`);
      return ROUTE_INDEXING[p] || [];
    });
  const blog = blogFiles.map((file) => `/${file.replace(/index\.html$/, '')}`);
  const urls = [...new Set([...pages, ...blog])];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    urls.map((u) => `  <url><loc>${escapeXml(`${SITE_ORIGIN}${u}`)}</loc></url>\n`).join('')}</urlset>\n`;
}

export async function readAppRoutes() {
  const read = (rel) => readFile(path.join(FRONTEND_SRC, rel), 'utf8');
  return parseAppRoutes({ appJsx: await read('app/App.jsx'), linksJs: await read('shared/lib/links.js'), opsJs: await read('features/ops/index.js') });
}

// node scripts/sitemap.mjs <output file>   (the legacy docs/ release)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await writeFile(process.argv[2], sitemapXml({ routes: await readAppRoutes() }));
}
