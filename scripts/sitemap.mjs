import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_SRC = path.join(SCRIPT_DIR, '../global-perspectives-starter/frontend/src');
export const SITE_ORIGIN = 'https://globalperspective.net';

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

export function parseAppRoutes({ appJsx, linksJs, opsJs }) {
  const ROUTE = Object.fromEntries([...linksJs.matchAll(/^\s+(\w+): '([^']*)',?\s*$/gm)].map((m) => [m[1], m[2]]));
  const OPS_ROUTE = opsJs.match(/OPS_ROUTE = '([^']+)'/)[1];
  return [...appJsx.matchAll(/<Route path=(?:"([^"]*)"|\{(.+?)\})\s+element=\{<(\w+)/g)]
    .map((m) => ({ path: m[1] !== undefined ? m[1] : new Function('ROUTE', 'OPS_ROUTE', `return ${m[2]};`)(ROUTE, OPS_ROUTE), element: m[3] }))
    .filter(({ path: p }) => p !== '*');
}

export function fixedSitemapPaths({ routes, blogFiles = REQUIRED_BLOG_FILES }) {
  const pages = routes
    .filter(({ path: p, element }) => !p.includes(':') && !element.endsWith('Redirect'))
    .flatMap(({ path: p }) => {
      if (!(p in ROUTE_INDEXING)) throw new Error(`sitemap: route ${p} in App.jsx is not classified in ROUTE_INDEXING (scripts/sitemap.mjs)`);
      return ROUTE_INDEXING[p] || [];
    });
  const blog = blogFiles.map((file) => `/${file.replace(/index\.html$/, '')}`);
  return [...new Set([...pages, ...blog])];
}

export function sitemapXml({ routes, blogFiles = REQUIRED_BLOG_FILES }) {
  const urls = fixedSitemapPaths({ routes, blogFiles });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    urls.map((u) => `  <url><loc>${escapeXml(`${SITE_ORIGIN}${u}`)}</loc></url>\n`).join('')}</urlset>\n`;
}

export async function readAppRoutes() {
  const read = (rel) => readFile(path.join(FRONTEND_SRC, rel), 'utf8');
  return parseAppRoutes({ appJsx: await read('app/App.jsx'), linksJs: await read('shared/lib/links.js'), opsJs: await read('features/ops/index.js') });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await writeFile(process.argv[2], sitemapXml({ routes: await readAppRoutes() }));
}
