import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const core = require('./classifier-core.js');
const { buildMessages, parseClassification, normalizeClassified, clusterStories, domainOf } = core;

let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log(`  ok ${name}`); };

t('buildMessages numbers the headlines', () => {
  const m = buildMessages([{ title: 'A war begins' }, { title: 'Market falls' }]);
  assert.match(m[1].content, /1\. A war begins/);
  assert.match(m[1].content, /2\. Market falls/);
});

t('parseClassification strips fences + extracts object', () => {
  const r = parseClassification('```json\n{"articles":[{"n":1,"axis":"conflict"}]}\n```');
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].axis, 'conflict');
  assert.deepStrictEqual(parseClassification('garbage'), []);
});

t('normalizeClassified validates axis/latlon/iso3/severity', () => {
  const art = { title: 'Strikes in region', url: 'https://reuters.com/x/y', source: 'reuters.com' };
  const c = normalizeClassified({ iso3: ['irn', 'XX', 'ISR'], latlon: [32, 53], axis: 'conflict', severity: 9, kind: 'event', entities: ['IRGC'] }, art);
  assert.deepStrictEqual(c.iso3, ['IRN', 'ISR']); // XX dropped
  assert.deepStrictEqual(c.latlon, { lat: 32, lon: 53 });
  assert.strictEqual(c.severity, 5); // clamped
  assert.strictEqual(c.domain, 'reuters.com');
  assert.strictEqual(c.axis, 'conflict');
});

t('normalizeClassified rejects bad axis + out-of-range latlon', () => {
  const art = { title: 'x', url: 'https://x.com' };
  const c = normalizeClassified({ axis: 'sports', latlon: [200, 0], severity: 2 }, art);
  assert.strictEqual(c.axis, null);
  assert.strictEqual(c.latlon, null);
});

t('domainOf strips protocol + www', () => {
  assert.strictEqual(domainOf('https://www.bbc.com/news/x'), 'bbc.com');
});

t('spread_new_iso3 needs a country that is new vs the previous run AND tagged by >=2 distinct outlets', () => {
  const mk = (domain, iso3) => ({
    title: `Iran ${domain}`, url: `https://${domain}/x`, domain, iso3, latlon: { lat: 32, lon: 53 }, axis: 'conflict', category: 'war', severity: 3, kind: 'event', entities: ['IRGC'],
  });
  const prev = { 'conflict#IRN#irgc': { outlets: 2, iso3: ['IRN'] } };
  const run = (items) => clusterStories(items, '2026-09-08T00:00:00Z', prev).find((x) => x.storyId === 'conflict#IRN#irgc').spread_new_iso3;
  assert.deepStrictEqual(run([mk('reuters.com', ['IRN', 'ISR']), mk('bbc.com', ['IRN', 'ISR'])]), ['ISR']);
  assert.deepStrictEqual(run([mk('reuters.com', ['IRN', 'ISR']), mk('reuters.com', ['IRN', 'ISR']), mk('bbc.com', ['IRN'])]), [], 'one outlet repeating itself');
  assert.deepStrictEqual(run([mk('reuters.com', ['IRN']), mk('bbc.com', ['IRN'])]), [], 'nothing new');
});

t('a brand-new story has no spread: its countries are where it started (live 2026-12-14: "spreading to IND" on an India-only story)', () => {
  const mk = (domain) => ({ title: `Mine blast ${domain}`, url: `https://${domain}/x`, domain, iso3: ['IND'], latlon: { lat: 23.7, lon: 87 }, axis: 'humanitarian', category: 'disaster', severity: 4, kind: 'event', entities: ['Indian Air Force'] });
  const [s] = clusterStories([mk('scmp.com'), mk('timesofindia.indiatimes.com')], '2026-12-14T04:50:00Z', {});
  assert.deepStrictEqual(s.iso3, ['IND']);
  assert.deepStrictEqual(s.spread_new_iso3, []);
});

t('a story country needs 2 outlets tagging it (all of them below 2 outlets); the story\'s own country always counts', () => {
  // live 2026-12-14: CNA's roundup tagged SGP and SCMP's Xi article tagged USA, so the China earthquake listed CHN, SGP, USA
  const mk = (domain, iso3, ent = 'Xi Jinping') => ({ title: `Quake ${domain}`, url: `https://${domain}/x`, domain, iso3, latlon: { lat: 36, lon: 103 }, axis: 'humanitarian', category: 'disaster', severity: 4, kind: 'event', entities: [ent] });
  const quake = clusterStories([mk('scmp.com', ['CHN', 'USA']), mk('channelnewsasia.com', ['CHN', 'SGP']), mk('lemonde.fr', ['CHN'])], '2026-12-14T04:50:00Z', {})[0];
  assert.deepStrictEqual(quake.iso3, ['CHN']);
  const both = clusterStories([mk('scmp.com', ['CHN', 'USA']), mk('lemonde.fr', ['CHN', 'USA'])], '2026-12-14T04:50:00Z', {})[0];
  assert.deepStrictEqual(both.iso3, ['CHN', 'USA']);
  const sameOutlet = clusterStories([mk('scmp.com', ['CHN', 'USA']), mk('scmp.com', ['CHN', 'USA']), mk('lemonde.fr', ['CHN'])], '2026-12-14T04:50:00Z', {})[0];
  assert.deepStrictEqual(sameOutlet.iso3, ['CHN'], 'one outlet twice is one outlet');
  const single = clusterStories([mk('aljazeera.com', ['IRN', 'USA', 'KWT'], 'IRGC')], '2026-12-14T04:50:00Z', {})[0];
  assert.deepStrictEqual(single.iso3, ['IRN', 'USA', 'KWT'], 'a one-outlet story keeps its tags');
});

t('clusterStories groups by axis+iso3+entity, computes outlets/velocity/spread', () => {
  const mk = (title, domain, iso3, ent, sev = 3) => ({
    title, url: `https://${domain}/x`, domain, iso3, latlon: { lat: 32, lon: 53 }, axis: 'conflict', category: 'war', severity: sev, kind: 'event', entities: [ent],
  });
  const classified = [
    mk('Iran strike A', 'reuters.com', ['IRN'], 'IRGC', 4),
    mk('Iran strike B', 'bbc.com', ['IRN', 'ISR'], 'IRGC', 3),
    mk('Iran strike C', 'apnews.com', ['IRN'], 'IRGC', 2),
    mk('Unrelated market', 'ft.com', ['USA'], 'Fed'),
  ];
  classified[3].axis = 'economic';
  const prev = { 'conflict#IRN#irgc': { outlets: 1, iso3: ['IRN'], first_seen: '2026-09-07T00:00:00Z' } };
  const stories = clusterStories(classified, '2026-09-08T00:00:00Z', prev);
  const s = stories.find((x) => x.storyId === 'conflict#IRN#irgc');
  assert.ok(s, 'iran story exists');
  assert.strictEqual(s.outlets, 3);
  assert.strictEqual(s.max_severity, 4);
  assert.deepStrictEqual(s.spread_new_iso3, []); // ISR is new vs prev [IRN] but only ONE outlet tags it: not evidence of spread
  assert.strictEqual(s.velocity, 3); // 3 outlets / prev 1
  assert.strictEqual(s.first_seen, '2026-09-07T00:00:00Z'); // preserved
  assert.strictEqual(stories.some((x) => x.axis === 'economic'), true);
});

t('clusterStories drops severity<2 and no-location events', () => {
  const stories = clusterStories([
    { title: 'minor', url: 'https://x.com', domain: 'x.com', iso3: ['USA'], latlon: { lat: 1, lon: 1 }, axis: 'political', category: 'policy', severity: 1, kind: 'event', entities: ['a'] },
    { title: 'noloc', url: 'https://y.com', domain: 'y.com', iso3: ['USA'], latlon: null, axis: 'political', category: 'policy', severity: 4, kind: 'event', entities: ['b'] },
  ], '2026-09-08T00:00:00Z');
  assert.strictEqual(stories.length, 0);
});

t('splitByCache: cached url+title reused, new or re-headlined article goes to the model', () => {
  const { splitByCache, nextCache } = core;
  const a = { title: 'War begins', url: 'https://a.com/1' };
  const b = { title: 'Market falls', url: 'https://b.com/2' };
  const ca = normalizeClassified({ iso3: ['UKR'], axis: 'conflict', severity: 4 }, a);
  const cache = nextCache(null, [ca], '2026-10-05T00:00:00Z', 48);
  const r = splitByCache([a, b], cache);
  assert.deepStrictEqual(r.hits, [ca]);
  assert.deepStrictEqual(r.misses, [b]);
  const r2 = splitByCache([{ ...a, title: 'War begins: 3 killed' }], cache);
  assert.strictEqual(r2.misses.length, 1);
  assert.strictEqual(splitByCache([a, b], null).misses.length, 2);
});

t('nextCache keeps first-classified time and prunes entries older than keepHours', () => {
  const { nextCache, cacheKey } = core;
  const a = { title: 'A', url: 'https://a.com/1' }; const b = { title: 'B', url: 'https://b.com/2' };
  const ca = normalizeClassified({ axis: 'conflict' }, a); const cb = normalizeClassified({ axis: 'political' }, b);
  const c1 = nextCache(null, [ca], '2026-10-05T00:00:00Z', 48);
  const c2 = nextCache(c1, [cb], '2026-10-06T00:00:00Z', 48);
  assert.strictEqual(c2.count, 2);
  assert.strictEqual(c2.entries[cacheKey(a)].at, '2026-10-05T00:00:00Z');
  const c3 = nextCache(c2, [], '2026-10-07T01:00:00Z', 48);
  assert.deepStrictEqual(Object.keys(c3.entries), [cacheKey(b)]);
});

t('B1 snippet: kept, truncated to 200, omitted when empty; headlines carry it', () => {
  const long = 'x'.repeat(300);
  const a = normalizeClassified({ axis: 'conflict', iso3: ['UKR'], severity: 4 }, { title: 'T', url: 'https://a.com/1', description: `  ${long}  ` });
  assert.strictEqual(a.snippet.length, 200);
  const b = normalizeClassified({ axis: 'conflict' }, { title: 'T', url: 'https://a.com/2', description: '' });
  assert.strictEqual('snippet' in b, false);
  const c = normalizeClassified({ axis: 'conflict' }, { title: 'T', url: 'https://a.com/3' });
  assert.strictEqual('snippet' in c, false);
  const mk = (u, d) => normalizeClassified({ axis: 'conflict', iso3: ['UKR'], latlon: [50, 30], severity: 4, entities: ['Zelensky'] }, { title: 'T' + u, url: `https://${u}.com/x`, description: d });
  const [s] = clusterStories([mk('a', 'snip a'), mk('b', '')], '2026-10-18T00:00:00Z');
  assert.strictEqual(s.headlines[0].snippet, 'snip a');
  assert.strictEqual('snippet' in s.headlines[1], false);
});

// ---- story pin (storyCentroid) ----
const { storyCentroid } = core;
const boxes = require('./countryBoxes.json');
const inBox = (p, iso) => boxes[iso].b.some(([s, w, n, e]) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e);
const art = (lat, lon, severity = 3) => ({ latlon: { lat, lon }, severity });

t('storyCentroid: Qeshm case drops the Washington article, pin lands in Iran', () => {
  const c = storyCentroid([art(26.95, 56.27), art(35.7, 51.42), art(38.9, -77.04)], ['USA', 'IRN']);
  console.log('    qeshm pin', JSON.stringify(c));
  assert.ok(inBox(c, 'IRN'));
  assert.ok(c.lon > 50 && c.lon < 57);
});
t('storyCentroid: clustered result outside every listed country -> first country centre', () => {
  const c = storyCentroid([art(10, -30), art(11, -31)], ['IRN', 'USA']); // mid-Atlantic
  assert.deepStrictEqual(c, { lat: boxes.IRN.c[0], lon: boxes.IRN.c[1] });
  assert.ok(inBox(c, 'IRN'));
});
t('storyCentroid: single article inside its country stays put', () => {
  assert.deepStrictEqual(storyCentroid([art(35.7, 51.42)], ['IRN']), { lat: 35.7, lon: 51.42 });
});
t('storyCentroid: no positions -> null; no iso3 -> plain cluster mean', () => {
  assert.strictEqual(storyCentroid([{ severity: 3 }], ['IRN']), null);
  assert.deepStrictEqual(storyCentroid([art(10, 20)], []), { lat: 10, lon: 20 });
});
t('storyCentroid: biggest group wins; equal groups go to the higher severity', () => {
  const c = storyCentroid([art(48.85, 2.35, 2), art(51.5, -0.12, 2), art(35.7, 51.42, 4)], ['FRA', 'GBR']);
  assert.ok(c.lon < 5); // two European articles beat one Tehran article
  const tie = storyCentroid([art(48.85, 2.35, 2), art(35.7, 51.42, 4)], ['IRN']);
  assert.ok(inBox(tie, 'IRN') && tie.lon > 50);
});
t('storyCentroid: antimeridian group averages across 180; country boxes never span the world', () => {
  const c = storyCentroid([art(-17, 179.5), art(-17, -179.5)], ['FJI']);
  assert.ok(Math.abs(Math.abs(c.lon) - 180) < 1);
  assert.ok(inBox(c, 'FJI'));
  for (const iso of ['USA', 'RUS', 'FJI']) for (const [, w, , e] of boxes[iso].b) assert.ok(e - w < 160, `${iso} box spans ${e - w} deg lon`);
  assert.ok(inBox({ lat: 21.3, lon: -157.8 }, 'USA')); // Hawaii
  assert.ok(inBox({ lat: 64.8, lon: -147.7 }, 'USA')); // Alaska
  assert.ok(!inBox({ lat: 40, lon: 100 }, 'USA'));
  for (const iso of ['USA', 'IRN']) assert.ok(inBox({ lat: boxes[iso].c[0], lon: boxes[iso].c[1] }, iso));
});

t('slug folds accents and non-decomposing Latin letters instead of dropping them', () => {
  const { slug } = core;
  const cases = {
    'Óscar Puente': 'oscar-puente', 'Oscar Puente': 'oscar-puente', 'São Paulo': 'sao-paulo', 'Zürich': 'zurich',
    'Kraków': 'krakow', 'Łódź': 'lodz', 'Ørsted': 'orsted', 'Straße': 'strasse', 'Ñuñoa': 'nunoa', 'Ça va': 'ca-va',
    'Æther Þór Đorđe': 'aether-thor-dorde', 'Donald Trump': 'donald-trump',
  };
  for (const [input, want] of Object.entries(cases)) assert.strictEqual(slug(input), want, input);
  assert.strictEqual(slug('Óscar Puente'), slug('Oscar Puente'));
  assert.strictEqual(slug('x'.repeat(60)).length, 40); // length cap unchanged
});

t('slug leaves non-Latin scripts as they were (no a-z form, so empty)', () => {
  const { slug } = core;
  for (const name of ['محمد بن سلمان', 'مُحَمَّد', 'Владимир Путин', 'Йосип Броз', '习近平']) assert.strictEqual(slug(name), '', name);
  assert.strictEqual(slug('Путин Putin'), 'putin'); // Latin part survives as before
});

console.log(`\n${pass} tests passed`);
