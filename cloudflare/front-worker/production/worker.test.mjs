import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import baseline from '../baseline/worker2.mjs';
import patched from './worker.mjs';

const env = { S3_ACCESS_KEY_ID: 'AKIATEST', S3_SECRET_ACCESS_KEY: 'secret' };
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

// Stub origin: records every outbound call; behaviour keyed on URL. `api(action, payload)` answers
// the proxy's POST actions (default: no data).
function makeFetch(log, api = () => null, views = null) {
  return async (input, init) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const u = new URL(req.url);
    log.push(`${req.method} ${req.url}`);
    if (u.hostname === 'ba4q3fnwq6.execute-api.ap-northeast-1.amazonaws.com') {
      if (u.searchParams.get('action') === 'rss') return new Response('<rss/>', { status: 200 });
      const body = req.method === 'POST' ? await req.json() : {};
      return new Response(JSON.stringify({ data: api(body.action, body.payload || {}) }), { status: 200 });
    }
    if (views && u.hostname.endsWith('.amazonaws.com') && u.pathname.startsWith('/record/views/')) {
      const v = views[u.pathname.slice('/record/views/'.length)];
      return v === undefined ? new Response('', { status: 403 }) : new Response(JSON.stringify(v), { status: 200 });
    }
    if (u.hostname.endsWith('.amazonaws.com')) {
      return u.pathname.includes('missing') ? new Response('', { status: 403 }) : new Response('{"ok":1}', { status: 200, headers: { etag: '"e1"' } });
    }
    if (u.pathname === '/index.html') return new Response('<title>SHELL</title>', { status: 200 });
    if (u.pathname === '/blog' ) return new Response('', { status: 301, headers: { location: '/blog/' } });
    if (u.pathname === '/blog/') return new Response('<title>Blog — Global Perspectives</title>', { status: 200, headers: { 'X-Origin': 'pages' } });
    if (u.pathname === '/blog/pair-intelligence/') return new Response('<title>Article</title>', { status: 200 });
    if (u.pathname === '/blog/feed.xml') return new Response('<feed/>', { status: 200 });
    if (u.pathname === '/app.js') return new Response('js', { status: 200 });
    if (u.pathname === '/config.js' || u.pathname === '/assets/index-z7F9oR-P.js') return new Response('js', { status: 200, headers: { 'cache-control': 'max-age=14400' } });
    return new Response('origin 404', { status: 404 });
  };
}

async function run(worker, url, { method = 'GET', ua, api, views } = {}) {
  const log = [];
  const orig = globalThis.fetch;
  globalThis.fetch = makeFetch(log, api, views);
  try {
    const headers = ua ? { 'User-Agent': ua } : {};
    const res = await worker.fetch(new Request(url, { method, headers, redirect: 'manual' }), env, {});
    const body = await res.text();
    // no answer in this file may print an object as text (the bot country page did, once per key development)
    assert.ok(!body.includes('[object Object]'), `${url} prints [object Object]`);
    return { status: res.status, body, headers: Object.fromEntries([...res.headers].filter(([k]) => k !== 'date')), log };
  } finally { globalThis.fetch = orig; }
}

const H = 'https://globalperspective.net';

test('/blog/ passes through to origin unchanged', async () => {
  const r = await run(patched, `${H}/blog/`);
  assert.equal(r.status, 200);
  assert.match(r.body, /Blog — Global Perspectives/);
  assert.equal(r.headers['x-origin'], 'pages');
  assert.deepEqual(r.log, [`GET ${H}/blog/`]);
});

test('/blog (no slash) passes the origin redirect through', async () => {
  const r = await run(patched, `${H}/blog`);
  assert.equal(r.status, 301);
  assert.equal(r.headers.location, '/blog/');
  assert.deepEqual(r.log, [`GET ${H}/blog`]);
});

test('/blog/<article>/ passes through', async () => {
  const r = await run(patched, `${H}/blog/pair-intelligence/`);
  assert.equal(r.status, 200);
  assert.equal(r.body, '<title>Article</title>');
  assert.deepEqual(r.log, [`GET ${H}/blog/pair-intelligence/`]);
});

test('missing /blog/nope/ returns the origin 404, not the shell', async () => {
  const r = await run(patched, `${H}/blog/nope/`);
  assert.equal(r.status, 404);
  assert.equal(r.body, 'origin 404');
  assert.ok(!r.log.some((l) => l.includes('/index.html')));
});

test('HEAD /blog/ and Googlebot /blog/ pass through (no pre-render, no shell)', async () => {
  for (const opts of [{ method: 'HEAD' }, { ua: GOOGLEBOT }]) {
    const r = await run(patched, `${H}/blog/`, opts);
    assert.equal(r.status, 200);
    assert.ok(!r.log.some((l) => l.includes('/index.html') || l.includes('execute-api')));
  }
});

test('lookalikes (/blogger, /blog-x) get the shell, not the blog', async () => {
  for (const p of ['/blogger', '/blog-x/y']) {
    const r = await run(patched, `${H}${p}`);
    assert.equal(r.body, '<title>SHELL</title>');
    assert.equal(r.headers['x-rendered-by'], 'cf-worker-spa-fallback');
  }
});

test('shell fallback for /, /weekly, /weekly/thread/x is unchanged', async () => {
  for (const p of ['/', '/weekly', '/weekly/thread/x']) {
    const r = await run(patched, `${H}${p}`);
    assert.equal(r.status, 200);
    assert.equal(r.body, '<title>SHELL</title>');
    assert.equal(r.headers['x-rendered-by'], 'cf-worker-spa-fallback');
  }
});

// A path that is no client route, redirect, file or blog page gets the shell with a real 404; client routes keep 200.
const FRONTEND = new URL('../../../global-perspectives-starter/frontend/src/', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, FRONTEND), 'utf8');

// the route patterns App.jsx declares, with the ROUTE.* / OPS_ROUTE constants it uses resolved from their sources
function appJsxRoutes() {
  const ROUTE = Object.fromEntries([...read('shared/lib/links.js').matchAll(/^\s+(\w+): '([^']*)',?\s*$/gm)].map((m) => [m[1], m[2]]));
  const OPS_ROUTE = read('features/ops/index.js').match(/OPS_ROUTE = '([^']+)'/)[1];
  const exprs = [...read('app/App.jsx').matchAll(/<Route path=(?:"([^"]*)"|\{(.+?)\})\s+element=/g)];
  return exprs.map((m) => (m[1] !== undefined ? m[1] : new Function('ROUTE', 'OPS_ROUTE', `return ${m[2]};`)(ROUTE, OPS_ROUTE))).filter((p) => p !== '*');
}

test('the Worker answers 200 for exactly the routes App.jsx declares (a drifted list fails here)', async () => {
  const declared = appJsxRoutes();
  assert.ok(declared.length > 25 && declared.includes('/today') && declared.includes('/board/:boardId') && declared.includes('/ops'), declared.join(' '));
  const listed = [...readFileSync(new URL('./worker.mjs', import.meta.url), 'utf8').match(/const APP_ROUTES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...listed].sort(), [...declared].sort(), 'APP_ROUTES in worker.mjs must list exactly the <Route path> values of App.jsx (except "*")');
  for (const pattern of declared) {
    const path = pattern.replace(/:\w+/g, 'x1');
    const r = await run(patched, `${H}${path}`);
    // a redirect (retired address) or the shell: never the 404
    assert.notEqual(r.status, 404, `${pattern} (${path}) must not be a 404`);
  }
  // and the other way: near-misses of the declared routes are 404
  for (const p of ['/nonexistent-xyz', '/a/b/c', '/weekly/thread', '/weekly/thread/x/y', '/today/extra', '/weekly/country', '/analyze/s', '/board/a/b', '/_boom', '/Today']) {
    assert.equal((await run(patched, `${H}${p}`)).status, 404, p);
  }
});

test('unknown paths get the shell with status 404; client routes (static, dynamic, trailing slash) keep 200', async () => {
  for (const p of ['/nonexistent-xyz', '/nonexistent-xyz/', '/weekly/thread']) {
    const r = await run(patched, `${H}${p}`);
    assert.equal(r.status, 404, p);
    assert.equal(r.body, '<title>SHELL</title>');
    assert.equal(r.headers['x-rendered-by'], 'cf-worker-spa-fallback');
    assert.equal(r.headers['content-type'], 'text/html; charset=utf-8');
  }
  for (const p of ['/', '/today', '/today/', '/weekly/thread/thread-abc', '/weekly/country/United%20States', '/analyze/s/abc', '/breaking/ev-1', '/breaking', '/track-record/text', '/briefings', '/__boom']) {
    const r = await run(patched, `${H}${p}`);
    assert.equal(r.status, 200, p);
    assert.equal(r.body, '<title>SHELL</title>');
  }
  // HEAD agrees; a bot still gets the pre-render on the routes it is rendered for
  assert.equal((await run(patched, `${H}/nonexistent-xyz`, { method: 'HEAD' })).status, 404);
  assert.equal((await run(patched, `${H}/nonexistent-xyz`, { ua: GOOGLEBOT })).status, 404);
  const bot = await run(patched, `${H}/today/`, { ua: GOOGLEBOT, api: (a) => (a === 'topics' ? { topics: [{ title: 'T1' }] } : null) });
  assert.equal(bot.status, 200);
  assert.equal(bot.headers['x-rendered-by'], 'cf-worker-bot');
});

test('files, redirects and blog pages are not turned into shell 404s', async () => {
  const file = await run(patched, `${H}/app.js`);
  assert.equal(file.status, 200);
  assert.equal(file.body, 'js');
  assert.equal((await run(patched, `${H}/nope.png`)).body, 'origin 404'); // a missing file is the origin's own 404
  assert.equal((await run(patched, `${H}/daily`)).status, 301);
  assert.equal((await run(patched, `${H}/blog/`)).status, 200);
});

// Baseline vs patched must be identical for everything outside /blog, the retired-route 301s, the root
// page directory and the /briefings + /today pre-renders (each tested below).
const SAME = [
  ['GET', '/'], ['GET', '/weekly'], ['GET', '/weekly/thread/x'], ['GET', '/weekly/countries'], ['GET', '/analyze/s/abc'],
  ['GET', '/rss'], ['GET', '/rss/'], ['GET', '/app.js'], ['GET', '/nope.png'],
  ['GET', '/data/world/latest.json'], ['GET', '/data/world/missing.json'], ['GET', '/data/evil/x.json'], ['GET', '/data/world/a.member.json'],
  ['POST', '/weekly'], ['POST', '/daily'],
  ['GET', '/weekly/thread/x', GOOGLEBOT], ['GET', '/briefings', GOOGLEBOT], ['GET', '/analyze/s/abc', GOOGLEBOT],
];
test(`baseline vs patched identical for ${SAME.length} non-blog requests`, async () => {
  for (const [method, path, ua] of SAME) {
    const a = await run(baseline, `${H}${path}`, { method, ua });
    const b = await run(patched, `${H}${path}`, { method, ua });
    // the patched pre-render first looks for a record view (a manifest read, 0054); the origin and API calls and the page must be the baseline's
    b.log = b.log.filter((l) => !l.includes('.amazonaws.com/record/views/'));
    // the one deliberate difference: public /data bundles carry a browser max-age (see the /data test below)
    if (b.headers['cache-control']?.startsWith('public, max-age=60, ')) b.headers['cache-control'] = b.headers['cache-control'].replace('max-age=60, ', '');
    assert.deepEqual(b, a, `${method} ${path} ${ua ? '(bot)' : ''}`);
  }
});

// HEAD is GET without the body: same status and headers for every kind of path the Worker handles.
test('HEAD answers exactly as GET does, minus the body', async () => {
  const paths = ['/', '/today', '/weekly/thread/x', '/blog/', '/blog', '/app.js', '/nope.png', '/rss', '/daily', '/data/world/latest.json', '/data/world/missing.json', '/data/evil/x.json'];
  for (const ua of [undefined, GOOGLEBOT]) {
    for (const path of paths) {
      const get = await run(patched, `${H}${path}`, { ua });
      const head = await run(patched, `${H}${path}`, { method: 'HEAD', ua });
      assert.equal(head.status, get.status, `HEAD ${path}`);
      assert.deepEqual(head.headers, get.headers, `HEAD ${path}`);
      assert.equal(head.body, '', `HEAD ${path} has no body`);
    }
  }
  assert.equal((await run(patched, `${H}/today`, { method: 'HEAD' })).status, 200);
});

// Only content-hashed /assets/* files get the long immutable cache; everything else keeps the origin's headers.
test('hashed /assets/* files are cached for a year, immutable; nothing else changes', async () => {
  const IMMUTABLE = 'public, max-age=31536000, immutable';
  for (const method of ['GET', 'HEAD']) {
    const hashed = await run(patched, `${H}/assets/index-z7F9oR-P.js`, { method });
    assert.equal(hashed.status, 200);
    assert.equal(hashed.headers['cache-control'], IMMUTABLE);
  }
  assert.equal((await run(patched, `${H}/assets/index-z7F9oR-P.js`)).body, 'js');
  assert.equal((await run(patched, `${H}/config.js`)).headers['cache-control'], 'max-age=14400');
  assert.equal((await run(patched, `${H}/assets/unhashed.js`)).headers['cache-control'], undefined);
  // a missing hashed file is the origin's 404, never cached as immutable
  const missing = await run(patched, `${H}/assets/Gone-AAAAAAAA.js`);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers['cache-control'], undefined);
});

// Record views (0037) are public through /data/*; facts, runs, readings and shadow views are not.
test('/data/record/views/* is served with the shared cache rule; other record prefixes are 404 without an S3 call', async () => {
  for (const key of ['index/active.json', 'stories/story-a.json', 'links/story-a.json', 'counts/2026-10-21.json', 'manifest.json']) {
    const r = await run(patched, `${H}/data/record/views/${key}`);
    assert.equal(r.status, 200, key);
    // max-age is what keeps the browser from serving a stale copy and revalidating at once (two requests per read)
    assert.equal(r.headers['cache-control'], 'public, max-age=60, s-maxage=300, stale-while-revalidate=600', key);
    assert.equal(r.headers.etag, '"e1"', key);
    assert.equal(r.log.filter((l) => l.includes('amazonaws.com')).length, 1, key);
  }
  const absent = await run(patched, `${H}/data/record/views/stories/missing.json`);
  assert.equal(absent.status, 404);
  assert.equal(JSON.parse(absent.body).error, 'not generated yet');
  for (const key of ['record/facts/2026-10-21.jsonl', 'record/facts/x.json', 'record/runs/x.json', 'record/readings/x.json', 'record/shadow/views/index/active.json', 'record/index.json', 'record/views/x.txt']) {
    const r = await run(patched, `${H}/data/${key}`);
    assert.equal(r.status, 404, key);
    assert.deepEqual(r.log, [], key);
  }
});

test('baseline really did shadow /blog/ (regression proof)', async () => {
  const a = await run(baseline, `${H}/blog/`);
  assert.equal(a.body, '<title>SHELL</title>');
});

// ── Retired addresses: real 301s, query strings kept ────────────────────────────────────────────
const REDIRECTS = [
  ['/daily', '/briefings?mode=read'],
  ['/daily/', '/briefings?mode=read'],
  ['/daily/2026-09-12', '/briefings?mode=read&date=2026-09-12'],
  ['/daily/yesterday', '/briefings?mode=read'],
  ['/daily?utm_source=x', '/briefings?mode=read&utm_source=x'],
  ['/weekly-brief', '/briefings?mode=weekly'],
  ['/weekly-brief?utm_source=email', '/briefings?mode=weekly&utm_source=email'],
  ['/spider-demo', '/weekly?view=web'],
  ['/map', '/'],
  ['/map?story=thread-a&layer=b', '/?story=thread-a&layer=b'],
  ['/weekly?section=countries', '/weekly/countries'],
  ['/weekly?section=countries&q=x', '/weekly/countries?q=x'],
  ['/analyze', '/weekly/countries'],
  ['/analyze/', '/weekly/countries'],
  ['/analyze?stories=thread-us-supreme-court-c1602d', '/weekly/thread/thread-us-supreme-court-c1602d'],
  ['/analyze?stories=thread-a,thread-b&utm_source=x', '/weekly/thread/thread-a?utm_source=x'],
  ['/analyze?stories=t1', '/weekly/countries'],
  ['/analyze?stories=', '/weekly/countries'],
];
test(`retired addresses answer 301 with the query kept (${REDIRECTS.length} cases, human and bot)`, async () => {
  for (const [from, to] of REDIRECTS) {
    for (const ua of [undefined, GOOGLEBOT]) {
      const r = await run(patched, `${H}${from}`, { ua });
      assert.equal(r.status, 301, from);
      assert.equal(r.headers.location, `${H}${to}`, from);
      assert.deepEqual(r.log, [], `${from} makes no outbound call`);
    }
  }
  const head = await run(patched, `${H}/daily`, { method: 'HEAD' });
  assert.equal(head.status, 301);
});

test('/analyze/s/:id shared runs are not redirected and never bot-rendered', async () => {
  for (const ua of [undefined, GOOGLEBOT]) {
    const r = await run(patched, `${H}/analyze/s/abc`, { ua });
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-rendered-by'], 'cf-worker-spa-fallback');
  }
});

test('/weekly without section=countries is not redirected', async () => {
  const r = await run(patched, `${H}/weekly?view=web`);
  assert.equal(r.status, 200);
  assert.equal(r.headers['x-rendered-by'], 'cf-worker-spa-fallback');
});

// ── Bot pre-render: /briefings modes and /today ─────────────────────────────────────────────────
const daily = (dateKey) => ({
  dateKey, displayDate: dateKey, headline: `Headline ${dateKey}`, summary: '**Bold** summary.',
  stats: { totalArticles: 10, countriesCovered: 3, sourceOutlets: 4 },
  topStories: [{ title: 'Story A', threadId: 'thread-a', regions: ['France'], prediction: 'p' }, { title: 'Story B', threadId: null }],
  risingThread: { title: 'Rising', threadId: 'thread-r', oneLiner: 'grows' },
  countryToWatch: { countryName: 'Sudan', headline: 'h' },
});
const weeklyBrief = (weekOf) => ({ weekOf, signals: [{ lede: 'Signal', fact: 'F', region: 'Sudan', threadId: 'thread-s' }], watch: [{ event: 'Vote' }] });
const canonical = (body) => body.match(/<link rel="canonical" href="([^"]+)">/)[1];

test('bot /briefings (read, latest): canonical names the served date', async () => {
  const api = (action) => (action === 'latest_daily_brief' ? daily('2026-09-12') : null);
  const r = await run(patched, `${H}/briefings`, { ua: GOOGLEBOT, api });
  assert.equal(r.headers['x-rendered-by'], 'cf-worker-bot');
  assert.equal(canonical(r.body), `${H}/briefings?mode=read&amp;date=2026-09-12`);
  assert.match(r.body, /href="https:\/\/globalperspective.net\/weekly\/thread\/thread-a">Story A</);
  assert.match(r.body, /<strong>Story B<\/strong>/);
  assert.match(r.body, /href="https:\/\/globalperspective.net\/weekly\/thread\/thread-r">Rising</);
});

test('bot /briefings?mode=read&date= with no edition that day: the nearest earlier one, canonical served', async () => {
  const api = (action, payload) => (action === 'daily_brief' && payload.dateKey === '2026-09-10' ? daily('2026-09-10') : null);
  const r = await run(patched, `${H}/briefings?mode=read&date=2026-09-12`, { ua: GOOGLEBOT, api });
  assert.equal(canonical(r.body), `${H}/briefings?mode=read&amp;date=2026-09-10`);
});

test('bot /briefings?mode=present names the read page as canonical; deck=weekly the weekly one', async () => {
  const api = (action) => (action === 'latest_daily_brief' ? daily('2026-09-12') : action === 'weekly_brief' ? weeklyBrief('2026-10-11') : null);
  const a = await run(patched, `${H}/briefings?mode=present`, { ua: GOOGLEBOT, api });
  assert.equal(canonical(a.body), `${H}/briefings?mode=read&amp;date=2026-09-12`);
  const b = await run(patched, `${H}/briefings?mode=present&deck=weekly`, { ua: GOOGLEBOT, api });
  assert.equal(canonical(b.body), `${H}/briefings?mode=weekly&amp;week=2026-10-11`);
});

test('bot /briefings?mode=weekly&week= asks for that week; canonical names the week served', async () => {
  const asked = [];
  const api = (action, payload) => { if (action === 'weekly_brief') { asked.push(payload.week); return weeklyBrief('2026-10-04'); } return null; };
  const r = await run(patched, `${H}/briefings?mode=weekly&week=2026-10-04`, { ua: GOOGLEBOT, api });
  assert.deepEqual(asked, ['2026-10-04']);
  assert.equal(canonical(r.body), `${H}/briefings?mode=weekly&amp;week=2026-10-04`);
  assert.match(r.body, /Weekly Signals Brief — week of 2026-10-04/);
});

test("bot /today renders today's topics; no topics falls through to the shell", async () => {
  const api = (action) => (action === 'topics' ? { generatedDate: 'October 19, 2026', topics: [{ title: 'Topic one', regions: ['France'], threadId: 'thread-t' }, { title: 'Topic two' }] } : null);
  const r = await run(patched, `${H}/today`, { ua: GOOGLEBOT, api });
  assert.equal(r.headers['x-rendered-by'], 'cf-worker-bot');
  assert.equal(canonical(r.body), `${H}/today`);
  assert.match(r.body, /Today&#39;s Topics — October 19, 2026/);
  assert.match(r.body, /href="https:\/\/globalperspective.net\/weekly\/thread\/thread-t">Topic one</);
  const empty = await run(patched, `${H}/today`, { ua: GOOGLEBOT });
  assert.equal(empty.headers['x-rendered-by'], 'cf-worker-spa-fallback');
});

test('bot root page directory links the briefings modes, not the retired addresses', async () => {
  const r = await run(patched, `${H}/`, { ua: GOOGLEBOT });
  assert.match(r.body, /href="https:\/\/globalperspective.net\/briefings\?mode=read"/);
  assert.match(r.body, /href="https:\/\/globalperspective.net\/briefings\?mode=weekly"/);
  assert.match(r.body, /href="https:\/\/globalperspective.net\/today"/);
  assert.doesNotMatch(r.body, /\/daily"|\/weekly-brief"|\/analyze"/);
});

// ── Bot pre-render from the record's views (0054): the view answers, the action is the fallback ───────────────────
const fresh = () => ({ 'manifest.json': { builtAt: new Date(Date.now() - 3600000).toISOString() } });
const stale = () => ({ 'manifest.json': { builtAt: new Date(Date.now() - 30 * 3600000).toISOString() } });
const apiCalls = (r) => r.log.filter((l) => l.includes('execute-api'));
const topic = (n) => ({ topicId: `Topic ${n}-${n}`, title: `View topic ${n}`, regions: ['France'], threadId: `thread-v${n}` });
const todayView = () => ({ schemaVersion: 1, updatedAt: 'u', latest: { topicIds: ['Topic 2-2', 'Topic 1-1'], generatedDate: 'October 31, 2026', updatedAt: '2026-10-31T11:00:00Z' }, entries: [topic(1), topic(2), topic(3)] });

test('bot /today from index/today.json: the latest run in its order, no API call', async () => {
  const r = await run(patched, `${H}/today`, { ua: GOOGLEBOT, views: { ...fresh(), 'index/today.json': todayView() } });
  assert.equal(r.headers['x-rendered-by'], 'cf-worker-bot');
  assert.match(r.body, /Today&#39;s Topics — October 31, 2026/);
  assert.ok(r.body.indexOf('View topic 2') < r.body.indexOf('View topic 1'));
  assert.ok(!r.body.includes('View topic 3'));
  assert.match(r.body, /href="https:\/\/globalperspective.net\/weekly\/thread\/thread-v2">View topic 2</);
  assert.deepEqual(apiCalls(r), []);
});

test('bot /today falls back to the topics action when the view is stale, missing, or has no complete latest run', async () => {
  const api = (action) => (action === 'topics' ? { generatedDate: 'Action day', topics: [{ title: 'Action topic' }] } : null);
  const cases = [{ ...stale(), 'index/today.json': todayView() }, fresh(), { ...fresh(), 'index/today.json': { ...todayView(), latest: null } },
    { ...fresh(), 'index/today.json': { ...todayView(), latest: { ...todayView().latest, topicIds: ['Topic 1-1', 'gone'] } } }];
  for (const views of cases) {
    const r = await run(patched, `${H}/today`, { ua: GOOGLEBOT, api, views });
    assert.match(r.body, /Action topic/);
    assert.equal(apiCalls(r).length, 1);
  }
});

test('bot /briefings (latest daily) from index/briefs.json and the day view; a date reads that day view; no API call', async () => {
  const views = { ...fresh(), 'index/briefs.json': { daily: [{ dateKey: '2026-10-30' }, { dateKey: '2026-10-29' }], weekly: [] },
    'briefs/daily/2026-10-30.json': { brief: daily('2026-10-30') }, 'briefs/daily/2026-10-29.json': { brief: daily('2026-10-29') } };
  const a = await run(patched, `${H}/briefings`, { ua: GOOGLEBOT, views });
  assert.equal(canonical(a.body), `${H}/briefings?mode=read&amp;date=2026-10-30`);
  assert.deepEqual(apiCalls(a), []);
  const b = await run(patched, `${H}/briefings?mode=read&date=2026-10-31`, { ua: GOOGLEBOT, views });
  assert.equal(canonical(b.body), `${H}/briefings?mode=read&amp;date=2026-10-30`, 'the nearest earlier edition, from the views');
  assert.equal(apiCalls(b).length, 1, 'only the day with no view (2026-10-31, before its brief exists) asks the action');
});

test('bot /briefings latest daily: a stale manifest asks the action for the newest; a dated view needs no fresh manifest', async () => {
  const api = (action) => (action === 'latest_daily_brief' ? daily('2026-09-12') : null);
  const views = { ...stale(), 'index/briefs.json': { daily: [{ dateKey: '2026-10-30' }] }, 'briefs/daily/2026-10-30.json': { brief: daily('2026-10-30') } };
  const r = await run(patched, `${H}/briefings`, { ua: GOOGLEBOT, api, views });
  assert.equal(canonical(r.body), `${H}/briefings?mode=read&amp;date=2026-09-12`);
  const dated = await run(patched, `${H}/briefings?mode=read&date=2026-10-30`, { ua: GOOGLEBOT, views });
  assert.equal(canonical(dated.body), `${H}/briefings?mode=read&amp;date=2026-10-30`);
  assert.deepEqual(apiCalls(dated), []);
});

test('bot /briefings?mode=weekly from the weekly views: newest published, a given week, a draft falls to the action', async () => {
  const pub = (weekOf) => ({ brief: { ...weeklyBrief(weekOf), status: 'published' } });
  const views = { ...fresh(), 'index/briefs.json': { daily: [], weekly: [{ weekOf: '2026-10-25' }] }, 'briefs/weekly/2026-10-25.json': pub('2026-10-25'), 'briefs/weekly/2026-10-18.json': pub('2026-10-18') };
  const latest = await run(patched, `${H}/briefings?mode=weekly`, { ua: GOOGLEBOT, views });
  assert.equal(canonical(latest.body), `${H}/briefings?mode=weekly&amp;week=2026-10-25`);
  const week = await run(patched, `${H}/briefings?mode=weekly&week=2026-10-18`, { ua: GOOGLEBOT, views });
  assert.equal(canonical(week.body), `${H}/briefings?mode=weekly&amp;week=2026-10-18`);
  assert.deepEqual([...apiCalls(latest), ...apiCalls(week)], []);
  const asked = [];
  const draft = { ...views, 'briefs/weekly/2026-10-25.json': { brief: { ...weeklyBrief('2026-10-25'), status: 'draft' } } };
  const r = await run(patched, `${H}/briefings?mode=weekly`, { ua: GOOGLEBOT, views: draft, api: (a) => { asked.push(a); return null; } });
  assert.deepEqual(asked, ['weekly_brief']);
  assert.equal(r.headers['x-rendered-by'], 'cf-worker-spa-fallback');
});

test('bot thread page from the story view analysis; an alias, a stale manifest or no analysis asks thread_preview', async () => {
  const story = { threadId: 'thread-a', analysis: { threadTitle: 'View title', entryShortTitles: [{ shortTitle: 'First' }, { shortTitle: 'Second' }] } };
  const a = await run(patched, `${H}/weekly/thread/thread-a`, { ua: GOOGLEBOT, views: { ...fresh(), 'stories/thread-a.json': story } });
  assert.match(a.body, /<h1>View title<\/h1>/);
  assert.match(a.body, /<li>First<\/li><li>Second<\/li>/);
  assert.deepEqual(apiCalls(a), []);
  const api = (action) => (action === 'thread_preview' ? { threadTitle: 'Action title', entryShortTitles: [] } : null);
  for (const views of [{ ...fresh(), 'stories/thread-a.json': { aliasOf: 'thread-b' } }, { ...stale(), 'stories/thread-a.json': story }, { ...fresh(), 'stories/thread-a.json': { analysis: null } }, fresh()]) {
    const r = await run(patched, `${H}/weekly/thread/thread-a`, { ua: GOOGLEBOT, api, views });
    assert.match(r.body, /<h1>Action title<\/h1>/);
  }
  const unsafe = await run(patched, `${H}/weekly/thread/${encodeURIComponent('a/../b')}`, { ua: GOOGLEBOT, api, views: fresh() });
  assert.ok(!unsafe.log.some((l) => l.includes('/record/views/stories/')));
});

test('bot country page: the countries index finds the ISO3, the country view holds the briefing; an unknown name asks country_preview', async () => {
  const intelligence = { headline: 'View headline', bluf: 'View bluf', keyDevelopments: [{ date: '2026-11-25', text: 'One' }], riskLevel: 'high', trajectory: 'escalating' };
  const views = { ...fresh(), 'index/countries.json': { countries: { FRA: { countryName: 'France' } } }, 'countries/FRA.json': { intelligence } };
  const a = await run(patched, `${H}/weekly/country/france`, { ua: GOOGLEBOT, views });
  assert.match(a.body, /<h1>View headline<\/h1>/);
  assert.match(a.body, /View bluf/);
  assert.match(a.body, /<li>2026-11-25 — One<\/li>/);
  assert.deepEqual(apiCalls(a), []);
  const api = (action) => (action === 'country_preview' ? { headline: 'Action headline', riskLevel: 'low' } : null);
  const b = await run(patched, `${H}/weekly/country/Atlantis`, { ua: GOOGLEBOT, api, views });
  assert.match(b.body, /<h1>Action headline<\/h1>/);
});

// The shape the country view serves (two entries of record/views/countries/ISR.json as read on 2026-12-07): a key development is
// { date, text }, never a string. The same array comes back from the country_preview action (it passes the stored field on).
const KEY_DEVELOPMENTS = [
  { date: '2026-11-25', text: 'Jerusalem District Court judges recommended that prosecutors drop several charges against Prime Minister Netanyahu, saying conviction was unlikely in at least one of the three cases.' },
  { date: '2026-11-19', text: "Israeli tanks crossed the Yellow Line in Gaza as the Board of Peace warned the 2025 ceasefire was nearing collapse, and Gaza's health ministry said at least 300 children died awaiting Israeli medical evacuation permission." },
];

test('bot country page prints each key development as its date and text, from the view and from the action; an entry without text is left out', async () => {
  const intelligence = { headline: 'H', bluf: 'B', riskLevel: 'high', trajectory: 'escalating', keyDevelopments: [...KEY_DEVELOPMENTS, { date: '2026-11-18' }, { text: 'No date given' }, null] };
  const views = { ...fresh(), 'index/countries.json': { countries: { ISR: { countryName: 'Israel' } } }, 'countries/ISR.json': { intelligence } };
  const api = (action) => (action === 'country_preview' ? intelligence : null);
  for (const opts of [{ views }, { api }]) {
    const r = await run(patched, `${H}/weekly/country/Israel`, { ua: GOOGLEBOT, ...opts });
    assert.equal(r.headers['x-rendered-by'], 'cf-worker-bot');
    assert.match(r.body, /<li>2026-11-25 — Jerusalem District Court judges recommended .* three cases\.<\/li>/);
    assert.match(r.body, /<li>2026-11-19 — Israeli tanks crossed .* Gaza&#39;s health ministry .* permission\.<\/li>/);
    assert.match(r.body, /<li>No date given<\/li>/);
    assert.equal(r.body.match(/<li>/g).length, 3);
  }
});

// ── Bot pre-render: /track-record from views/track-record.json (the page's only source, decision 0044) ──────────────
// The view as served on 2026-12-07, without `weeks`, `sampled` and the pilot's `recent` rows (the robot page reads none of them).
const trackRecordView = (questions = {}) => ({
  schemaVersion: 1, asOf: '2026-12-07', builtFrom: { factsThrough: '2026-12-06' },
  questions: {
    method: { K: 22, leadDays: [7, 90], rule: 'v1', graceDays: 3 }, firstCommit: { weekId: '2026-W41', committedAt: '2026-09-30T10:30:22.201Z' },
    issued: 7066, sampledTotal: 176, warmUp: 1406,
    counts: { locked: 176, yes: 7, no: 1, void: 38, voidRecordGap: 34, awaiting: 128, pastDeadlineUnchecked: 2, resolved: 8 },
    scoring: null, ...questions,
  },
  legacy: { source: 's', asOf: '2026-10-31', eraCutFrom: '2026-07-04', totalDatedTriggers: 20963, resolvedTriggers: 122, legacyPredictionsExcluded: 2418, recent: [] },
});
// the block backend/shared/src/questionScoring.js computeScoring writes once 150 questions are resolved (numbers made up for the test)
const SCORING = { n: 150, brier: 0.21, baseRate: 0.4, brierRef: 0.24, skill: 0.125, ci: { lo: 0.02, hi: 0.21, method: 'cluster bootstrap by story' }, voidRate: 0.202, reliability: [] };
const scoredCounts = { locked: 400, yes: 60, no: 90, void: 38, awaiting: 210, pastDeadlineUnchecked: 2, resolved: 150 };
const trackRecord = (view, opts = {}) => run(patched, `${H}/track-record`, { ua: GOOGLEBOT, views: { ...fresh(), 'track-record.json': view }, ...opts });
const pageText = (body) => body.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

test('bot /track-record: own title, description, canonical and Open Graph, the view\'s counts, and "not ready yet" while the score is locked; no API call', async () => {
  const r = await trackRecord(trackRecordView());
  assert.equal(r.status, 200);
  assert.equal(r.headers['x-rendered-by'], 'cf-worker-bot');
  assert.match(r.body, /<title>Track Record \| Global Perspectives<\/title>/);
  assert.match(r.body, /<meta name="description" content="We keep score on ourselves\. [^"]+ moved it\.">/);
  assert.equal(canonical(r.body), `${H}/track-record`);
  assert.match(r.body, /<meta property="og:url" content="https:\/\/globalperspective\.net\/track-record">/);
  assert.match(r.body, /<meta property="og:title" content="Track Record \| Global Perspectives">/);
  assert.match(r.body, /<meta property="og:description" content="We keep score on ourselves\./);
  assert.match(r.body, /<meta property="og:type" content="website">/);
  assert.match(r.body, /<h1>Accountability<\/h1>/);
  assert.match(r.body, /<h2>Accuracy<\/h2><p>8 resolved of 150 needed\.<\/p><p>Accuracy score: not ready yet\. It appears after 150 questions are resolved \(now 8, void 38, open 128, awaiting check 2\)\.<\/p>/);
  assert.match(r.body, /<h2>Forecast record<\/h2><ul><li>Questions locked in samples: 176<\/li><li>Resolved \(7 happened, 1 not reported\): 8<\/li><li>Could not be checked \(void\): 38<\/li><li>Void — gap in our record: 34<\/li><li>Open, deadline still ahead: 128<\/li><li>Awaiting check, deadline passed: 2<\/li><\/ul>/);
  assert.doesNotMatch(r.body, /Brier|Skill|interval/);
  assert.deepEqual(apiCalls(r), []);
  // a trailing slash and HEAD answer the same; the text twin and an ordinary browser get the app
  assert.equal((await run(patched, `${H}/track-record/`, { ua: GOOGLEBOT, views: { ...fresh(), 'track-record.json': trackRecordView() } })).body, r.body);
  const head = await trackRecord(trackRecordView(), { method: 'HEAD' });
  assert.deepEqual([head.status, head.headers, head.body], [200, r.headers, '']);
  assert.equal((await run(patched, `${H}/track-record/text`, { ua: GOOGLEBOT, views: { ...fresh(), 'track-record.json': trackRecordView() } })).headers['x-rendered-by'], 'cf-worker-spa-fallback');
  const human = await trackRecord(trackRecordView(), { ua: BROWSERS[0] });
  assert.equal(human.headers['x-rendered-by'], 'cf-worker-spa-fallback');
  assert.deepEqual(human.log, [`GET ${H}/index.html`]);
});

test('bot /track-record falls back to the app shell when the view is missing, stale or of another shape (no action is asked)', async () => {
  const counts = trackRecordView().questions.counts;
  const cases = {
    missing: fresh(),
    stale: { ...stale(), 'track-record.json': trackRecordView() },
    'no manifest': { 'track-record.json': trackRecordView() },
    'another schema': { ...fresh(), 'track-record.json': { ...trackRecordView(), schemaVersion: 2 } },
    'no legacy block': { ...fresh(), 'track-record.json': { ...trackRecordView(), legacy: undefined } },
    'no questions': { ...fresh(), 'track-record.json': { ...trackRecordView(), questions: null } },
    'no counts': { ...fresh(), 'track-record.json': trackRecordView({ counts: undefined }) },
    'a count that is not a number': { ...fresh(), 'track-record.json': trackRecordView({ counts: { ...counts, void: '38' } }) },
    'a count left out': { ...fresh(), 'track-record.json': trackRecordView({ counts: { ...counts, resolved: undefined } }) },
    'a score block with a missing number': { ...fresh(), 'track-record.json': trackRecordView({ counts: scoredCounts, scoring: { ...SCORING, brier: null } }) },
  };
  for (const [name, views] of Object.entries(cases)) {
    const r = await run(patched, `${H}/track-record`, { ua: GOOGLEBOT, views });
    assert.equal(r.status, 200, name);
    assert.equal(r.headers['x-rendered-by'], 'cf-worker-spa-fallback', name);
    assert.equal(r.body, '<title>SHELL</title>', name);
    assert.deepEqual(apiCalls(r), [], name);
  }
});

test('bot /track-record prints a score only where the page does: 150 resolved and the view\'s scoring block', async () => {
  const scored = await trackRecord(trackRecordView({ counts: scoredCounts, scoring: SCORING }));
  assert.match(pageText(scored.body), /<h2>Accuracy<\/h2><p>Brier score 0\.21 across 150 resolved questions; guessing the base rate \(40% yes\) every time scores 0\.24\. Skill 0\.125 \(95% interval 0\.02 to 0\.21, resampled by story\)\. Voided: 20\.2%\.<\/p><h2>/);
  assert.doesNotMatch(scored.body, /not ready yet|needed|Void — gap/);
  const noInterval = await trackRecord(trackRecordView({ counts: scoredCounts, scoring: { ...SCORING, ci: null } }));
  assert.match(noInterval.body, /every time scores 0\.24\. Skill 0\.125\. Voided: 20\.2%\./);
  // one short of the threshold: no score, whatever the view carries
  const early = await trackRecord(trackRecordView({ counts: { ...scoredCounts, resolved: 149 }, scoring: SCORING }));
  assert.match(early.body, /149 resolved of 150 needed\./);
  assert.doesNotMatch(early.body, /Brier|Skill|interval/);
  // the threshold reached but no score block in the view: the counts only, as on the page
  const bare = await trackRecord(trackRecordView({ counts: scoredCounts, scoring: null }));
  assert.doesNotMatch(bare.body, /Accuracy<|Brier|not ready yet/);
  assert.match(bare.body, /<li>Resolved \(60 happened, 90 not reported\): 150<\/li>/);
});

// The robot page may only repeat the track record page. Each phrase below is printed by the Worker and stands in the named frontend file.
test("bot /track-record uses the page's own words and its 150 threshold (a change in the frontend sources fails here)", async () => {
  const locked = pageText((await trackRecord(trackRecordView())).body);
  const scored = pageText((await trackRecord(trackRecordView({ counts: scoredCounts, scoring: SCORING }))).body);
  const source = (rel) => read(`features/track-record/${rel}`).replace(/&apos;/g, "'").replace(/\s+/g, ' ');
  const PHRASES = [
    ['TrackRecordPage.jsx', locked, ['Track Record | Global Perspectives', '<h1>Accountability</h1>', 'label="Accuracy"', 'label="Forecast record"',
      "We keep score on ourselves. Every forecast is logged the moment it's made with dated, falsifiable triggers; every read that changes is corrected in the open with the event that moved it.",
      'Only the questions drawn into a weekly sample count toward the score; the others are published but not scored.']],
    ['TrackRecordText.jsx', locked, [' resolved of ', ' needed. ', '{label}: {num}']],
    ['lib/notReadyCopy.js', locked, ['Accuracy score: not ready yet. It appears after ', ' questions are resolved (now ', ', void ', ', open ', ', awaiting check ']],
    ['lib/trackRecordView.js', locked, ['Questions locked in samples', 'Resolved (', ' happened, ', ' not reported)', 'Could not be checked (void)', 'Void — gap in our record', 'Open, deadline still ahead', 'Awaiting check, deadline passed']],
    ['TrackRecordText.jsx', scored, ['Brier score ', ' resolved questions; guessing the base rate', '% yes) every time scores ', '. Skill ', ' (95% interval ', ', resampled by story)', 'Voided: ']],
  ];
  // how a phrase of the source shows in the robot page: a section label as its heading, the count row as "label: number"
  const printed = (phrase) => phrase.replace(/^label="(.*)"$/, '<h2>$1</h2>').replace('{label}: {num}', 'Questions locked in samples: 176').replace(' needed. ', ' needed.');
  for (const [file, body, phrases] of PHRASES) {
    for (const phrase of phrases) {
      assert.ok(source(file).includes(phrase), `${file} no longer says: ${phrase}`);
      assert.ok(body.includes(printed(phrase)), `the robot page no longer prints: ${phrase}`);
    }
  }
  const unlockAt = (src) => Number(src.match(/const ACCURACY_UNLOCK_AT = (\d+);/)[1]);
  assert.equal(unlockAt(readFileSync(new URL('./worker.mjs', import.meta.url), 'utf8')), unlockAt(read('features/track-record/lib/accuracyLock.js')));
});

// ── The robot list (BOT_PATTERNS) ───────────────────────────────────────────────────────────────────────────────────
// The robots added on 2026-12-07, each as its vendor's documentation page gives it (the pages are listed in ../README.md).
// Anthropic's page gives names only; the Amazon strings carry Chrome/W.X.Y.Z as printed there.
const LISTED_ROBOTS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot',
  'Claude-User',
  'Claude-SearchBot',
  'Mozilla/5.0 (compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-Index/1.0; +https://docs.mistral.ai/robots)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-Training/1.0; +https://docs.mistral.ai/robots)',
  'meta-externalagent/1.1 (+/documentation/sharing/webmasters/web-crawlers)',
  'meta-externalfetcher/1.1',
  'meta-webindexer/1.1 (+/documentation/sharing/webmasters/web-crawlers)',
  'DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amazonbot/0.1) Chrome/W.X.Y.Z Safari/537.36',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amzn-SearchBot/0.1) Chrome/W.X.Y.Z Safari/537.36',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amzn-User/0.1) Chrome/W.X.Y.Z Safari/537.36',
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36 (compatible; Google-GeminiNotebook; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-gemininotebook)',
  'Mozilla/5.0 (compatible; Google-InspectionTool/1.0)',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Mobile/15E148 Safari/604.1 (Applebot/0.1; +http://www.apple.com/go/applebot)',
  'GoogleMessages',
  'Snap URL Preview Service; bot; snapchat; https://developers.snap.com/robots',
];
// Ordinary browsers. The first four are the browser strings some robots above wrap their name in (OpenAI, Apple, Google), with the
// robot's own part taken off; then Firefox and Edge; the rest are typical in-app and vendor browsers (Facebook, Instagram, Snapchat,
// the Slack desktop app, DuckDuckGo, Amazon Silk, the Google app) whose makers also run a listed robot.
const BROWSERS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0.0.38.108;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.4;FBLC/en_US]',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 320.0.2.29.98 (iPhone15,2; iOS 17_4; en_US; en; scale=3.00; 1179x2556)',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Snapchat/12.80.0.34 (like Safari/8617.2.4.10.7, panda)',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Slack/4.41.105 Chrome/130.0.6723.152 Electron/33.2.1 Safari/537.36',
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile DuckDuckGo/5 Safari/537.36',
  'Mozilla/5.0 (Linux; Android 11; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/131.3.1 like Chrome/131.0.6778.135 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/345.0.698833211 Mobile/15E148 Safari/604.1',
];
const countryViews = () => ({ ...fresh(), 'index/countries.json': { countries: { ISR: { countryName: 'Israel' } } },
  'countries/ISR.json': { intelligence: { headline: 'View headline', bluf: 'View bluf', riskLevel: 'high', keyDevelopments: KEY_DEVELOPMENTS } } });

test(`each robot added to the list gets the readable page (${LISTED_ROBOTS.length} documented user agents)`, async () => {
  const gptbot = await run(patched, `${H}/weekly/country/Israel`, { ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +https://openai.com/gptbot', views: countryViews() });
  assert.match(gptbot.body, /<h1>View headline<\/h1>/);
  for (const ua of LISTED_ROBOTS) {
    const r = await run(patched, `${H}/weekly/country/Israel`, { ua, views: countryViews() });
    assert.equal(r.headers['x-rendered-by'], 'cf-worker-bot', ua);
    assert.equal(r.body, gptbot.body, ua);
  }
});

test(`ordinary browsers still get the app shell, with no view or API read (${BROWSERS.length} user agents)`, async () => {
  for (const ua of BROWSERS) {
    for (const path of ['/', '/weekly/country/Israel', '/today', '/briefings']) {
      const r = await run(patched, `${H}${path}`, { ua, views: countryViews() });
      assert.equal(r.headers['x-rendered-by'], 'cf-worker-spa-fallback', `${path} ${ua}`);
      assert.equal(r.body, '<title>SHELL</title>');
      assert.deepEqual(r.log, [`GET ${H}/index.html`], `${path} ${ua}`);
    }
  }
});

test('the robot list is lower-case (the User-Agent is lower-cased before the match), with no token repeated or contained in another', () => {
  const src = readFileSync(new URL('./worker.mjs', import.meta.url), 'utf8');
  const tokens = [...src.match(/const BOT_PATTERNS = \[([\s\S]*?)\];/)[1].replace(/\/\/.*$/gm, '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(tokens.length > 40, String(tokens.length));
  for (const t of tokens) {
    assert.equal(t, t.toLowerCase(), t);
    assert.deepEqual(tokens.filter((o) => o.includes(t)), [t], `${t} is repeated or contained in another token`);
  }
});

// --- POST /api/errors: client-error reports go through the Worker; data-centre networks are dropped ---------------
const LAMBDA_URL = 'https://ooi55v2xlsgwyphl4bpyc7gwpu0lhhcq.lambda-url.ap-northeast-1.on.aws/';
const REPORT = JSON.stringify({ kind: 'fetch', message: 'Request timed out after 15000ms', url: `${H}/`, userAgent: 'UA-in-body' });

// `cf` is set by Cloudflare on the incoming request; a plain Request has none, so it is attached here.
async function postError({ asn, method = 'POST', body = REPORT, upstream = () => new Response('{"ok":true}', { status: 202, headers: { 'content-type': 'application/json' } }) } = {}) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    calls.push({ url: req.url, method: req.method, contentType: req.headers.get('content-type'), userAgent: req.headers.get('user-agent'), body: await req.text() });
    return upstream();
  };
  try {
    const req = new Request(`${H}/api/errors`, { method, headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 reader', Origin: H }, body: method === 'POST' ? body : undefined });
    if (asn !== undefined) Object.defineProperty(req, 'cf', { value: { asn } });
    const res = await patched.fetch(req, env, {});
    return { res, text: await res.text(), calls };
  } finally { globalThis.fetch = orig; }
}

test('/api/errors from Microsoft (asn 8075) answers 204 and sends nothing upstream', async () => {
  const r = await postError({ asn: 8075 });
  assert.equal(r.res.status, 204);
  assert.equal(r.text, '');
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(r.calls, []);
});

test('/api/errors from an ISP network forwards the body and headers to the Function URL and passes its answer back', async () => {
  const r = await postError({ asn: 9824 });
  assert.equal(r.res.status, 202);
  assert.equal(r.text, '{"ok":true}');
  assert.equal(r.res.headers.get('content-type'), 'application/json');
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(r.calls, [{ url: LAMBDA_URL, method: 'POST', contentType: 'application/json', userAgent: 'Mozilla/5.0 reader', body: REPORT }]);
});

test('/api/errors with no cf data (local, tests) is forwarded', async () => {
  const r = await postError();
  assert.equal(r.res.status, 202);
  assert.equal(r.calls.length, 1);
});

test('/api/errors passes an upstream error status back (400, 413, 500) and answers 502 when the Function URL is unreachable', async () => {
  for (const status of [400, 413, 500]) {
    const r = await postError({ asn: 9824, upstream: () => new Response(JSON.stringify({ ok: false }), { status, headers: { 'content-type': 'application/json' } }) });
    assert.equal(r.res.status, status);
    assert.equal(r.text, '{"ok":false}');
  }
  const down = await postError({ asn: 9824, upstream: () => { throw new TypeError('fetch failed'); } });
  assert.equal(down.res.status, 502);
  assert.equal(down.res.headers.get('cache-control'), 'no-store');
});

test('/api/errors accepts only POST: other methods get 405 without an upstream call, including from a data-centre network', async () => {
  for (const method of ['GET', 'OPTIONS', 'PUT']) {
    for (const asn of [9824, 8075]) {
      const r = await postError({ method, asn });
      assert.equal(r.res.status, 405, method);
      assert.equal(r.res.headers.get('allow'), 'POST');
      assert.deepEqual(r.calls, []);
    }
  }
});

test('/api/errors is not an app route (never answered with the SPA shell)', () => {
  const src = readFileSync(new URL('./worker.mjs', import.meta.url), 'utf8');
  const routes = [...src.match(/const APP_ROUTES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(!routes.some((r) => r === '/api/errors' || r === '/api'));
});
