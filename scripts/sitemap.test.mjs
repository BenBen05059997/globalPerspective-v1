import assert from 'node:assert/strict';
import test from 'node:test';
import { REQUIRED_BLOG_FILES } from './prepare-site-assets.mjs';
import { parseAppRoutes, readAppRoutes, sitemapXml, SITE_ORIGIN } from './sitemap.mjs';

const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(SITE_ORIGIN.length));

test('every sitemap address is a real fixed app route or a packaged blog page; dead and private addresses are absent', async () => {
  const routes = await readAppRoutes();
  const fixed = new Set(routes.filter(({ path }) => !path.includes(':')).map(({ path }) => path));
  const blog = new Set(REQUIRED_BLOG_FILES.map((file) => `/${file.replace(/index\.html$/, '')}`));
  const xml = sitemapXml({ routes, blogFiles: REQUIRED_BLOG_FILES });
  const urls = locs(xml);
  for (const url of urls) assert.ok(fixed.has(url) || blog.has(url), `${url} is neither a fixed route nor a packaged blog page`);
  for (const url of blog) assert.ok(urls.includes(url), `${url} missing`);
  assert.equal(new Set(urls).size, urls.length, 'no duplicates');
  for (const url of ['/', '/today', '/track-record', '/track-record/text', '/weekly', '/weekly/countries', '/briefings', '/whitepaper']) assert.ok(urls.includes(url), url);
  for (const url of ['/pricing', '/cli', '/map', '/daily', '/analyze', '/weekly-brief', '/breaking', '/signin', '/account', '/membership', '/board', '/ops', '/__boom', '/spider-demo', '/auth/callback']) {
    assert.ok(!urls.includes(url), `${url} must not be listed`);
  }
  assert.ok(urls.every((url) => !url.includes(':') && !url.includes('?')), 'no parameters, no query strings');
  assert.ok(!/lastmod|changefreq|priority/.test(xml), 'no dates or hints without data behind them');
});

test('parseAppRoutes resolves ROUTE.* and OPS_ROUTE and drops the catch-all', () => {
  const routes = parseAppRoutes({
    appJsx: '<Route path="/a" element={<A />} />\n<Route path={ROUTE.board} element={<B />} />\n<Route path={`${ROUTE.board}/:id`} element={<B />} />\n<Route path={OPS_ROUTE} element={<O />} />\n<Route path="*" element={<N />} />',
    linksJs: "  board: '/board',\n",
    opsJs: "export const OPS_ROUTE = '/ops';",
  });
  assert.deepEqual(routes.map(({ path }) => path), ['/a', '/board', '/board/:id', '/ops']);
});
