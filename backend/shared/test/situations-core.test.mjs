// Unit tests for situations-core (no AWS). Run: node --test (from backend/shared)
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const core = require('../src/situations-core.js');
const { buildObservation, buildSituation, coolSituation, nextCheckAt, LEVEL_TIER, parseGeometry, affectedIso3 } = core;

let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log(`  ok ${name}`); };

const feat = (over = {}) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [116.0, 28.0] },
  properties: {
    eventid: '1104081', eventtype: 'FL', alertlevel: 'Orange', alertscore: 2,
    country: 'China', iso3: 'CHN',
    affectedcountries: [{ iso2: 'CN', iso3: 'CHN', countryname: 'China' }],
    name: 'Flood in China', severitydata: { severitytext: 'Magnitude 3', severity: 3 },
    url: { report: 'https://gdacs.org/r' }, datemodified: '2026-09-06T06:23:52',
    ...over,
  },
});
const NOW = '2026-09-08T00:00:00.000Z';
const TTL = 9999999999;
const obs = (over) => buildObservation(feat(over), NOW);

t('parseGeometry reads [lon,lat] as {lat,lon}', () => {
  assert.deepStrictEqual(parseGeometry(feat()), { lat: 28.0, lon: 116.0 });
  assert.strictEqual(parseGeometry({ geometry: null }), null);
});

t('affectedIso3 dedupes + uppercases', () => {
  assert.deepStrictEqual(affectedIso3(feat({ affectedcountries: [{ iso3: 'chn' }, { iso3: 'MMR' }] }).properties), ['CHN', 'MMR']);
});

t('tier mapping Red→high Orange→elevated Green→low', () => {
  assert.strictEqual(LEVEL_TIER.Red, 'high');
  assert.strictEqual(LEVEL_TIER.Orange, 'elevated');
  assert.strictEqual(LEVEL_TIER.Green, 'low');
});

t('buildObservation: compact fact, clean severity, coordinates', () => {
  const o = obs();
  assert.strictEqual(o.source, 'gdacs');
  assert.strictEqual(o.eventKey, 'FL#1104081');
  assert.strictEqual(o.level, 'Orange');
  assert.strictEqual(o.verb_label, 'China — flood (Magnitude 3)');
  assert.deepStrictEqual(o.centroid, { lat: 28, lon: 116 });
  assert.deepStrictEqual(o.iso3_affected, ['CHN']);
  assert.strictEqual(o.axis, 'humanitarian');
});

t('buildObservation: "Magnitude 0" severity suppressed', () => {
  const o = buildObservation(feat({ severitydata: { severitytext: 'Magnitude 0 ' } }), NOW);
  assert.strictEqual(o.verb_label, 'China — flood');
  assert.strictEqual(o.severityText, '');
});

t('fold open: no prev → emerging, coordinates + history', () => {
  const { change, item } = buildSituation(null, obs(), NOW, TTL);
  assert.strictEqual(change, 'opened');
  assert.strictEqual(item.state, 'emerging');
  assert.strictEqual(item.tier, 'elevated');
  assert.strictEqual(item.situationId, 'gdacs#FL#1104081');
  assert.deepStrictEqual(item.centroid, { lat: 28, lon: 116 });
  assert.strictEqual(item.next_check_at, nextCheckAt(NOW, 'elevated'));
  assert.strictEqual(item.history.length, 1);
  assert.strictEqual(item.check_count, 0);
});

t('fold raise: Orange→Red → escalating, tier high, cadence 30m, opened_at preserved', () => {
  const prev = buildSituation(null, obs(), NOW, TTL).item;
  const later = '2026-09-08T01:00:00.000Z';
  const { change, item } = buildSituation(prev, obs({ alertlevel: 'Red' }), later, TTL);
  assert.strictEqual(change, 'raised');
  assert.strictEqual(item.state, 'escalating');
  assert.strictEqual(item.tier, 'high');
  assert.strictEqual(item.cadence_min, 30);
  assert.match(item.what_changed, /Orange→Red/);
  assert.strictEqual(item.opened_at, NOW);
  assert.strictEqual(item.check_count, 1);
  assert.strictEqual(item.history.length, 2);
});

t('fold spread: new country → escalating + spread_arc', () => {
  const prev = buildSituation(null, obs(), NOW, TTL).item;
  const later = '2026-09-08T02:00:00.000Z';
  const { change, item } = buildSituation(prev, obs({ affectedcountries: [{ iso3: 'CHN' }, { iso3: 'MMR' }] }), later, TTL);
  assert.strictEqual(change, 'spread');
  assert.deepStrictEqual(item.iso3_affected, ['CHN', 'MMR']);
  assert.deepStrictEqual(item.spread_arcs, [{ from: 'CHN', to: 'MMR', since: later }]);
});

t('fold unchanged: same level+countries → stamps refresh, no history growth', () => {
  const prev = buildSituation(null, obs(), NOW, TTL).item;
  const later = '2026-09-08T02:00:00.000Z';
  const { change, item } = buildSituation(prev, obs(), later, TTL);
  assert.strictEqual(change, 'unchanged');
  assert.strictEqual(item.history.length, 1);
  assert.strictEqual(item.updated_at, later);
  assert.strictEqual(item.what_changed, prev.what_changed);
});

t('cool: green observation → cooling once at the pre-cool tier (audit F3), then unchanged', () => {
  const prev = buildSituation(null, obs({ alertlevel: 'Red' }), NOW, TTL).item;
  const green = obs({ alertlevel: 'Green' });
  const first = coolSituation(prev, green, '2026-09-08T03:00:00.000Z', TTL);
  assert.strictEqual(first.change, 'cooled');
  assert.strictEqual(first.item.tier, prev.tier); // tier held; state 'cooling' conveys ended-ness
  assert.strictEqual(first.item.state, 'cooling');
  const second = coolSituation(first.item, green, '2026-09-08T04:00:00.000Z', TTL);
  assert.strictEqual(second.change, 'unchanged');
  assert.strictEqual(second.item.tier, prev.tier);
});

t('cool: gone from feed (obs null) → "no longer current"', () => {
  const prev = buildSituation(null, obs(), NOW, TTL).item;
  const { change, item } = coolSituation(prev, null, '2026-09-08T05:00:00.000Z', TTL);
  assert.strictEqual(change, 'cooled');
  assert.match(item.what_changed, /no longer current/);
});

t('blink-out: gone from the feed keeps the last real level; a return is "reopened", never a Gone→X raise', () => {
  const red = buildSituation(null, obs({ alertlevel: 'Red' }), NOW, TTL).item;
  const gone = coolSituation(red, null, '2026-09-08T01:00:00.000Z', TTL).item;
  assert.strictEqual(gone.evidence.gdacs_level, 'Red');
  assert.strictEqual(gone.evidence.gdacs_listed, false);
  const back = buildSituation(gone, obs({ alertlevel: 'Red' }), '2026-09-08T01:30:00.000Z', TTL);
  assert.strictEqual(back.change, 'reopened');
  assert.strictEqual(back.item.state, 'peak');
  assert.doesNotMatch(back.item.what_changed, /Gone|raised/);
  assert.strictEqual(back.item.evidence.gdacs_listed, true);
  assert.strictEqual(back.item.opened_at, NOW);
  const again = buildSituation(back.item, obs({ alertlevel: 'Red' }), '2026-09-08T02:00:00.000Z', TTL);
  assert.strictEqual(again.change, 'unchanged');
  assert.strictEqual(again.item.state, 'peak');
});

t('blink-out: an event that closed and returns re-opens (cooling_checks/closed_at cleared); a real raise still raises', () => {
  const orange = buildSituation(null, obs(), NOW, TTL).item;
  const closed = { ...coolSituation(orange, null, '2026-09-08T01:00:00.000Z', TTL).item, state: 'closed', closed_at: '2026-09-08T02:00:00.000Z', cooling_checks: 3 };
  const back = buildSituation(closed, obs(), '2026-09-08T03:00:00.000Z', TTL);
  assert.strictEqual(back.change, 'reopened');
  assert.strictEqual(back.item.state, 'peak');
  assert.strictEqual(back.item.closed_at, undefined);
  assert.strictEqual(back.item.cooling_checks, undefined);
  const raised = buildSituation(closed, obs({ alertlevel: 'Red' }), '2026-09-08T03:00:00.000Z', TTL);
  assert.strictEqual(raised.change, 'raised');
  assert.match(raised.item.what_changed, /Orange→Red/);
});

t('legacy Gone level and the false "Alert raised Gone→Red" state repair to a plain peak', () => {
  const red = buildSituation(null, obs({ alertlevel: 'Red' }), NOW, TTL).item;
  const legacyGone = { ...red, state: 'cooling', evidence: { ...red.evidence, gdacs_level: 'Gone' } };
  assert.strictEqual(buildSituation(legacyGone, obs({ alertlevel: 'Red' }), NOW, TTL).change, 'unchanged');
  const stuck = { ...red, state: 'escalating', what_changed: 'Alert raised Gone→Red' };
  const { change, item } = buildSituation(stuck, obs({ alertlevel: 'Red' }), NOW, TTL);
  assert.strictEqual(change, 'unchanged');
  assert.strictEqual(item.state, 'peak');
  assert.doesNotMatch(item.what_changed, /Gone/);
});

console.log(`\n${pass} tests passed`);

// buildStorySituation (news, S3·T3)
t('buildStorySituation: severity→tier, escalating on velocity/spread', () => {
  const { buildStorySituation } = core;
  const story = { storyId: 'conflict#IRN#irgc', title: 'Strikes hit Iran energy sites', axis: 'conflict', max_severity: 5, outlets: 6, velocity: 2.1, spread_new_iso3: ['ISR'], centroid: { lat: 32, lon: 53 }, iso3: ['IRN', 'ISR'], category: 'war', headlines: [] };
  const { change, item } = buildStorySituation(null, story, NOW, TTL);
  assert.strictEqual(change, 'opened');
  assert.strictEqual(item.tier, 'high');
  assert.strictEqual(item.state, 'emerging');
  assert.strictEqual(item.axis, 'conflict');
  assert.strictEqual(item.situationId, 'news#conflict#IRN#irgc');
  assert.deepStrictEqual(item.centroid, { lat: 32, lon: 53 });
  assert.match(item.what_changed, /6 outlets/);
  const prev = { ...item, state: 'peak' };
  const next = buildStorySituation(prev, story, '2026-09-08T01:00:00.000Z', TTL);
  assert.strictEqual(next.change, 'raised'); // velocity 2.1 → escalating
  assert.strictEqual(next.item.state, 'escalating');
});

// Situation keyed by country + thread (L2 linking, 2026-10-19)
const afg1 = { storyId: 'conflict#AFG#afghan-taliban', title: 'Taliban strike border post', axis: 'conflict', max_severity: 4, outlets: 5, velocity: 1, spread_new_iso3: [], centroid: { lat: 34, lon: 69 }, iso3: ['AFG', 'PAK'], category: 'war', headlines: [{ title: 'a', url: 'u1', domain: 'x.com' }] };
const afg2 = { storyId: 'political#AFG#afghanistan', title: 'Kabul talks stall', axis: 'political', max_severity: 3, outlets: 3, velocity: 1.6, spread_new_iso3: ['IRN'], centroid: { lat: 35, lon: 70 }, iso3: ['AFG', 'IRN'], category: 'diplomacy', headlines: [{ title: 'a', url: 'u1', domain: 'x.com' }, { title: 'b', url: 'u2', domain: 'y.com' }] };

t('newsSituationId: country + thread when threaded, storyId otherwise', () => {
  assert.strictEqual(core.newsSituationId(afg1, 'thread-afghan-border-abc123'), 'news#AFG#thread-afghan-border-abc123');
  assert.strictEqual(core.newsSituationId(afg2, 'thread-afghan-border-abc123'), 'news#AFG#thread-afghan-border-abc123');
  assert.strictEqual(core.newsSituationId(afg1, null), 'news#conflict#AFG#afghan-taliban');
  assert.strictEqual(core.storyCountry({ storyId: 'odd', iso3: ['UKR'] }), 'UKR');
});

t('mergeStories: lead by outlets x severity, max counts, union countries + deduped headlines', () => {
  const m = core.mergeStories([afg2, afg1]);
  assert.strictEqual(m.storyId, afg1.storyId);
  assert.strictEqual(m.title, afg1.title);
  assert.deepStrictEqual(m.storyIds, [afg2.storyId, afg1.storyId]);
  assert.strictEqual(m.outlets, 5);
  assert.strictEqual(m.max_severity, 4);
  assert.strictEqual(m.velocity, 1.6);
  assert.deepStrictEqual(m.iso3, ['AFG', 'PAK', 'IRN']);
  assert.deepStrictEqual(m.spread_new_iso3, ['IRN']);
  assert.deepStrictEqual(m.headlines.map((h) => h.url), ['u1', 'u2']);
  assert.deepStrictEqual(core.mergeStories([afg1]).storyIds, [afg1.storyId]);
});

t('buildStorySituation: situationId, storyIds and aliases (never its own id, kept from prev)', () => {
  const id = 'news#AFG#thread-afghan-border-abc123';
  const merged = core.mergeStories([afg1, afg2]);
  const prevOld = core.buildStorySituation(null, afg1, NOW, TTL).item; // pre-change key news#conflict#AFG#afghan-taliban
  const { change, item } = core.buildStorySituation(prevOld, merged, '2026-09-08T01:00:00.000Z', TTL, { situationId: id, aliases: ['news#conflict#AFG#afghan-taliban', 'news#political#AFG#afghanistan', id] });
  assert.notStrictEqual(change, 'opened'); // continues the old situation's life
  assert.strictEqual(item.situationId, id);
  assert.strictEqual(item.opened_at, prevOld.opened_at);
  assert.deepStrictEqual(item.storyIds, [afg1.storyId, afg2.storyId]);
  assert.deepStrictEqual(item.aliases, ['news#conflict#AFG#afghan-taliban', 'news#political#AFG#afghanistan']);
  const later = core.buildStorySituation(item, merged, '2026-09-08T02:00:00.000Z', TTL, { situationId: id, aliases: [] });
  assert.deepStrictEqual(later.item.aliases, item.aliases);
});

t('buildStorySituation: unchanged sweep drops a stale "spreading to" and stops escalating, keeps a backed one', () => {
  const story = { storyId: 'conflict#UKR#war', title: 'War', axis: 'conflict', iso3: ['UKR'], outlets: 1, max_severity: 3, velocity: 1, spread_new_iso3: [] };
  const prev = { ...core.buildStorySituation(null, story, NOW, TTL).item, state: 'escalating', last_raised_at: NOW, what_changed: '1 outlet · spreading to UKR, RUS', evidence: { outlets: 1 } };
  const stale = core.buildStorySituation(prev, story, '2026-09-08T01:00:00.000Z', TTL).item;
  assert.strictEqual(stale.what_changed, '1 outlet');
  assert.strictEqual(stale.state, 'peak');
  const backed = { ...story, outlets: 3, spread_new_iso3: ['POL'] };
  const real = core.buildStorySituation({ ...prev, state: 'escalating' }, backed, '2026-09-08T01:00:00.000Z', TTL).item;
  assert.strictEqual(real.what_changed, '1 outlet · spreading to POL');
  assert.strictEqual(real.state, 'escalating');
});

t('buildStorySituation: never "spreading to" a country the alert already lists (live 2026-12-14: an India-only alert said "spreading to IND")', () => {
  const story = { storyId: 'humanitarian#IND#indian-air-force', title: 'Bengal mine blast traps 50+ workers', axis: 'humanitarian', iso3: ['IND'], outlets: 2, max_severity: 4, velocity: 1, spread_new_iso3: ['IND'] };
  const opened = core.buildStorySituation(null, story, NOW, TTL).item;
  const next = core.buildStorySituation(opened, story, '2026-09-08T00:30:00.000Z', TTL);
  assert.strictEqual(next.change, 'unchanged');
  assert.strictEqual(next.item.what_changed, '2 outlets');
  assert.strictEqual(next.item.state, 'peak');
  const wider = core.buildStorySituation(opened, { ...story, iso3: ['IND', 'BGD'], spread_new_iso3: ['IND', 'BGD'] }, '2026-09-08T00:30:00.000Z', TTL).item;
  assert.strictEqual(wider.what_changed, '2 outlets · spreading to BGD');
});

t('buildStorySituation: a cooling alert whose story is back in coverage loses "No longer in active coverage"', () => {
  const story = { storyId: 'humanitarian#IND#disaster', title: 'Forty coal miners feared trapped', axis: 'humanitarian', iso3: ['IND'], outlets: 3, max_severity: 3, velocity: 1, spread_new_iso3: [] };
  const cooled = core.coolSituation(core.buildStorySituation(null, story, NOW, TTL).item, null, '2026-09-08T01:00:00.000Z', TTL).item;
  assert.strictEqual(cooled.what_changed, 'No longer in active coverage');
  const back = core.buildStorySituation(cooled, story, '2026-09-08T02:00:00.000Z', TTL).item;
  assert.strictEqual(back.state, 'peak');
  assert.strictEqual(back.what_changed, '3 outlets');
});

console.log(`${pass} tests passed (incl. situation keying)`);
