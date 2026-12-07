import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAppRoutes, readAppRoutes, REQUIRED_BLOG_FILES, ROUTE_INDEXING, sitemapXml, SITE_ORIGIN } from './sitemap.mjs';

const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replaceAll('&amp;', '&').slice(SITE_ORIGIN.length));

test('every sitemap address is a real fixed app route or a packaged blog page; dead and private addresses are absent', async () => {
  const routes = await readAppRoutes();
  const fixed = new Set(routes.filter(({ path }) => !path.includes(':')).map(({ path }) => path));
  const blog = new Set(REQUIRED_BLOG_FILES.map((file) => `/${file.replace(/index\.html$/, '')}`));
  const xml = sitemapXml({ routes });
  const urls = locs(xml);
  for (const url of urls) assert.ok(fixed.has(url.split('?')[0]) || blog.has(url), `${url} is neither a fixed route nor a packaged blog page`);
  for (const url of blog) assert.ok(urls.includes(url), `${url} missing`);
  assert.equal(new Set(urls).size, urls.length, 'no duplicates');
  for (const url of ['/', '/today', '/track-record', '/track-record/text', '/weekly', '/weekly/countries', '/briefings?mode=read', '/briefings?mode=weekly', '/whitepaper']) assert.ok(urls.includes(url), url);
  for (const url of ['/pricing', '/cli', '/map', '/daily', '/analyze', '/weekly-brief', '/breaking', '/signin', '/account', '/membership', '/board', '/ops', '/__boom', '/spider-demo', '/auth/callback']) {
    assert.ok(!urls.includes(url), `${url} must not be listed`);
  }
  assert.ok(!urls.includes('/briefings'), 'the bare /briefings is not listed; its two modes are');
  assert.ok(urls.every((url) => !url.includes(':') && (!url.includes('?') || url.startsWith('/briefings?mode='))), 'no route parameters');
  assert.ok(!/lastmod|changefreq|priority/.test(xml), 'no dates or hints without data behind them');
});

test('every fixed non-redirect route of App.jsx is classified in ROUTE_INDEXING, and the table lists no route App.jsx lacks', async () => {
  const routes = await readAppRoutes();
  const fixed = routes.filter(({ path, element }) => !path.includes(':') && !element.endsWith('Redirect')).map(({ path }) => path);
  assert.ok(fixed.length > 10 && fixed.includes('/ops'), fixed.join(' '));
  for (const path of fixed) assert.ok(path in ROUTE_INDEXING, `${path} is in App.jsx but not classified in scripts/sitemap.mjs`);
  const declared = new Set(routes.map(({ path }) => path));
  for (const path of Object.keys(ROUTE_INDEXING)) assert.ok(declared.has(path), `${path} is classified but not in App.jsx`);
  assert.throws(() => sitemapXml({ routes: [...routes, { path: '/new-private', element: 'NewPage' }] }), /not classified/);
});

test('every address is XML-escaped', () => {
  const xml = sitemapXml({ routes: [], blogFiles: ['blog/a&b<c>/index.html'] });
  assert.ok(xml.includes('<loc>https://globalperspective.net/blog/a&amp;b&lt;c&gt;/</loc>'));
});

test('parseAppRoutes resolves ROUTE.* and OPS_ROUTE and drops the catch-all', () => {
  const routes = parseAppRoutes({
    appJsx: '<Route path="/a" element={<A />} />\n<Route path={ROUTE.board} element={<B />} />\n<Route path={`${ROUTE.board}/:id`} element={<B />} />\n<Route path={OPS_ROUTE} element={<O />} />\n<Route path="*" element={<N />} />',
    linksJs: "  board: '/board',\n",
    opsJs: "export const OPS_ROUTE = '/ops';",
  });
  assert.deepEqual(routes.map(({ path }) => path), ['/a', '/board', '/board/:id', '/ops']);
});
