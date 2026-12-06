'use strict';
// Change-driven thread analysis + DeepSeek request body (Batch 2 / D2) — `cd src && npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/threadPolicy');

const th = (id, entries) => ({ threadId: id, entries: entries.map(([topicId, date]) => ({ topicId, date })) });

test('new thread (no stored analysis) is stale', () => {
  assert.deepEqual(P.isStale(null, th('t', [['a', '2026-10-01'], ['b', '2026-10-02']])), { stale: true, reason: 'new-thread' });
});

test('a topicId the stored analysis has not seen => new-events', () => {
  const r = P.isStale({ entryCount: 2, entryTopicIds: ['a', 'b'] }, th('t', [['a', 'd'], ['b', 'd'], ['c', 'd']]));
  assert.deepEqual([r.stale, r.reason], [true, 'new-events']);
  assert.match(r.detail, /1 new entry/);
});

test('entries only ageing OUT of the window (fewer entries, none new) never trigger a re-analysis', () => {
  const r = P.isStale({ entryCount: 4, entryTopicIds: ['a', 'b', 'c', 'd'] }, th('t', [['c', 'd'], ['d', 'd']]));
  assert.deepEqual([r.stale, r.reason], [false, 'no-new-events']);
});

test('same count but different members (one aged out, one new) IS stale (the old count check missed it)', () => {
  const r = P.isStale({ entryCount: 2, entryTopicIds: ['a', 'b'] }, th('t', [['b', 'd'], ['x', 'd']]));
  assert.equal(r.stale, true);
});

test('legacy item without entryTopicIds: only a higher count is stale (no mass regeneration on deploy)', () => {
  assert.equal(P.isStale({ entryCount: 5 }, th('t', Array.from({ length: 5 }, (_, i) => [`e${i}`, 'd']))).stale, false);
  assert.equal(P.isStale({ entryCount: 5 }, th('t', Array.from({ length: 3 }, (_, i) => [`e${i}`, 'd']))).stale, false);
  assert.equal(P.isStale({ entryCount: 5 }, th('t', Array.from({ length: 6 }, (_, i) => [`e${i}`, 'd']))).stale, true);
});

test('selection: only changed threads, newest first, then larger; cap; the rest are skipped with a reason', () => {
  const threads = [
    th('big-old', Array.from({ length: 9 }, (_, i) => [`o${i}`, '2026-09-01'])),
    th('small-fresh', [['s1', '2026-10-02'], ['s2', '2026-10-03']]),
    th('mid-fresh', [['m1', '2026-10-03'], ['m2', '2026-10-03'], ['m3', '2026-10-03']]),
    th('unchanged', [['u1', '2026-10-03'], ['u2', '2026-10-03']]),
    th('third-new', [['n1', '2026-09-20'], ['n2', '2026-09-21']]),
  ];
  const existing = { 'big-old': { entryTopicIds: Array.from({ length: 9 }, (_, i) => `o${i}`) }, unchanged: { entryTopicIds: ['u1', 'u2'] } };
  const plan = P.selectThreads({ threads, existingByThread: existing, maxThreads: 2 });
  assert.deepEqual(plan.filter((p) => p.run).map((p) => p.threadId), ['mid-fresh', 'small-fresh']);   // newest date, then size
  const by = Object.fromEntries(plan.map((p) => [p.threadId, p]));
  assert.equal(by['third-new'].reason, 'over-cap');
  assert.equal(by['big-old'].reason, 'no-new-events');        // a large old thread no longer holds a slot
  assert.equal(by.unchanged.run, false);
});

test('entryIds is sorted and de-duplicated', () => {
  assert.deepEqual(P.entryIds(th('t', [['b', 'd'], ['a', 'd'], ['b', 'd']])), ['a', 'b']);
});

test('threadIso3: resolved regions, most-mentioned first, regions dropped', () => {
  const entries = [{ regions: ['Russia', 'Europe'] }, { regions: ['Ukraine', 'Russia'] }, { regions: ['USA', 'Ukraine', 'Russia'] }, { regions: ['United States'] }];
  assert.deepEqual(P.threadIso3(entries), ['RUS', 'UKR', 'USA']);
  assert.deepEqual(P.threadIso3([]), []);
});

// ─── Short titles: the answer does not grow with the story ───────────────────────

const days = (n, from = 0) => Array.from({ length: n }, (_, i) => [`e${from + i}`, `2026-11-${String(from + i + 1).padStart(2, '0')}`]);
const titles = (ids) => ids.map((id) => ({ topicId: id, shortTitle: `Title ${id}` }));

test('short titles are asked only for entries the stored analysis has none for', () => {
  const t = th('t', days(5));
  assert.deepEqual(P.entriesToTitle(t, null).map((e) => e.topicId), ['e0', 'e1', 'e2', 'e3', 'e4']);
  assert.deepEqual(P.entriesToTitle(t, { entryShortTitles: titles(['e0', 'e1', 'e2']) }).map((e) => e.topicId), ['e3', 'e4']);
  assert.deepEqual(P.entriesToTitle(t, { entryShortTitles: titles(['e0', 'e1', 'e2', 'e3', 'e4']) }), []);
  // a stored item with an empty or missing title does not count as titled
  assert.deepEqual(P.entriesToTitle(t, { entryShortTitles: [...titles(['e0', 'e1', 'e2', 'e3']), { topicId: 'e4', shortTitle: ' ' }] }).map((e) => e.topicId), ['e4']);
});

test('at most MAX_NEW_TITLES are asked in one run, the newest ones; the answer stays the same size however long the story is', () => {
  for (const n of [30, 44, 120]) {
    const asked = P.entriesToTitle(th('t', days(n)), null);
    assert.equal(asked.length, P.MAX_NEW_TITLES);
    assert.equal(asked[0].topicId, `e${n - P.MAX_NEW_TITLES}`);
    assert.equal(asked.at(-1).topicId, `e${n - 1}`);
  }
});

test('merge: stored titles are kept, new ones added, oldest entry first; entries gone from the window are dropped', () => {
  const t = th('t', days(4, 1)); // e1..e4 (e0 aged out)
  const existing = { entryShortTitles: titles(['e0', 'e1', 'e2']) };
  const asked = P.entriesToTitle(t, existing);
  const merged = P.mergeShortTitles(t, existing, asked, [{ topicId: 'e4', shortTitle: ' New four ' }, { topicId: 'e3', shortTitle: 'New three' }]);
  assert.deepEqual(merged, [
    { topicId: 'e1', shortTitle: 'Title e1' }, { topicId: 'e2', shortTitle: 'Title e2' },
    { topicId: 'e3', shortTitle: 'New three' }, { topicId: 'e4', shortTitle: 'New four' },
  ]);
});

test('merge: from the answer only the asked ids are taken (a stored title is never rewritten, an unknown id never stored)', () => {
  const t = th('t', days(3));
  const existing = { entryShortTitles: titles(['e0', 'e1']) };
  const asked = P.entriesToTitle(t, existing);
  const merged = P.mergeShortTitles(t, existing, asked, [
    { topicId: 'e0', shortTitle: 'Rewritten' }, { topicId: 'nope', shortTitle: 'Invented' }, { topicId: 'e2', shortTitle: '' }, null, 'x',
  ]);
  assert.deepEqual(merged, titles(['e0', 'e1'])); // e2 got no usable title: left out, asked again next run
  assert.deepEqual(P.entriesToTitle(t, { entryShortTitles: merged }).map((e) => e.topicId), ['e2']);
  assert.deepEqual(P.mergeShortTitles(t, null, P.entriesToTitle(t, null), undefined), []);
});

test('a story over the per-run limit is filled in over later runs', () => {
  const t = th('t', days(45));
  const first = P.mergeShortTitles(t, null, P.entriesToTitle(t, null), titles(P.entriesToTitle(t, null).map((e) => e.topicId)));
  assert.equal(first.length, 20);
  const again = P.entriesToTitle(t, { entryShortTitles: first });
  assert.equal(again.length, 20);
  const second = P.mergeShortTitles(t, { entryShortTitles: first }, again, titles(again.map((e) => e.topicId)));
  assert.deepEqual(second.map((x) => x.topicId), days(45).slice(5).map(([id]) => id));
});
