'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { wordsOf, titleKey, makeIndex, pick, COPY_HOURS } = require('../src/pick');

// An article as gather.itemOf makes it. Filler articles give the index a size, so that the question's words are rare in it.
const art = (eventId, at, title, summary = '', outlet = 'Feed') => ({ eventId, at, title, summary, outlet, date: at.slice(0, 10), kind: 'article' });
const filler = (n, at = '2026-11-03T09:00:00.000Z') => Array.from({ length: n }, (_, i) => art(`f${i}`, at, `Markets close mixed in quiet trading session number${i}`));
const RANGE = { from: '2026-11-01T00:00:00.000Z', to: '2026-11-12T23:59:59.999Z', drawn: '2026-11-02T20:25:49.236Z' };
const Q = 'The U.S. Supreme Court declines to hear the case, effectively allowing California to count the ballots without a ruling on the merits.';
const ids = (list) => list.map((d) => d.eventId);
const all = (found) => [...ids(found.after), ...ids(found.before)];

test('wordsOf: lower case, accents and possessives removed, plural endings cut, stop words and words under 3 characters dropped, each word once', () => {
  assert.deepEqual(wordsOf('Sánchez’s ballots: the Ballot of Macy\'s in NY, and parties'), ['sanchez', 'ballot', 'macy', 'party']);
  assert.deepEqual(wordsOf('Texas class glass news'), ['texa', 'class', 'glass', 'news']); // a crude cut, the same on both sides of the match; -ss endings and short words stay whole
  assert.deepEqual(wordsOf(null), []);
});

test('an article that shares several of the question\'s rare words is a candidate; one that shares a single word, or only common words, is not', () => {
  const index = makeIndex([
    ...filler(40),
    art('hit', '2026-11-02T23:18:00.000Z', 'Supreme Court rejects Trump bid to block 20,000 California ballots'),
    art('oneWord', '2026-11-03T08:00:00.000Z', 'California wildfire season ends early'),
    // "court" and "case" are made common, so two shared words alone stay under the share floor
    ...Array.from({ length: 30 }, (_, i) => art(`common${i}`, '2026-11-03T10:00:00.000Z', `Local court hears another case in district ${i}`)),
  ]);
  assert.deepEqual(pick(index, Q, RANGE), { after: [index.docs.find((d) => d.eventId === 'hit')], before: [] });
});

test('only articles written inside the window are candidates', () => {
  const title = 'Supreme Court rejects Trump bid to block 20,000 California ballots';
  const index = makeIndex([...filler(40), art('early', '2026-10-31T23:59:59.000Z', title), art('in', '2026-11-05T00:00:00.000Z', title), art('late', '2026-11-13T00:00:00.000Z', title)]);
  assert.deepEqual(all(pick(index, Q, RANGE)), ['in']);
});

test('nothing is cut: every candidate is returned, those written at or after the draw apart from those written before it, each strongest first', () => {
  const title = 'Supreme Court asked to block California ballots';
  const before = Array.from({ length: 9 }, (_, i) => art(`b${i}`, `2026-11-02T1${i}:00:00.000Z`, title));
  const after = Array.from({ length: 30 }, (_, i) => art(`a${String(i).padStart(2, '0')}`, `2026-11-03T${String(i % 24).padStart(2, '0')}:${String(i).padStart(2, '0')}:00.000Z`, title));
  const atDraw = art('atDraw', RANGE.drawn, title);
  const strong = art('strong', '2026-11-09T12:00:00.000Z', 'Supreme Court declines to hear California ballots case'); // the latest of all, the strongest match
  const found = pick(makeIndex([...filler(60), ...before, ...after, atDraw, strong]), Q, RANGE);
  assert.equal(found.after.length, 32);
  assert.equal(found.before.length, 9);
  assert.deepEqual(ids(found.after.slice(0, 3)), ['strong', 'atDraw', 'a00']); // by strength; equal strength: the oldest first; written at the draw time counts as after
  assert.ok(found.before.every((d) => d.at < RANGE.drawn) && found.after.every((d) => d.at >= RANGE.drawn));
});

test('a word that no saved article holds is left out of the total, so it cannot hide an article that matches the rest', () => {
  const index = makeIndex([...filler(40), art('hit', '2026-11-28T15:48:12.000Z', 'Macy’s 100th Thanksgiving Day Parade takes place after historic weather delay')]);
  const range = { from: '2026-11-25T00:00:00.000Z', to: '2026-12-06T23:59:59.999Z', drawn: '2026-11-26T04:26:11.654Z' };
  assert.deepEqual(all(pick(index, 'Macy\'s holds the rescheduled Thanksgiving Parade zzzunseenword qqqunseenword xxxunseenword', range)), ['hit']);
  assert.deepEqual(pick(makeIndex([]), 'Macy\'s parade', range), { after: [], before: [] }); // an empty record has no candidate
});

// ---- one wire story carried by several feeds ----
test('titleKey: case, accents and punctuation do not tell two titles apart', () => {
  assert.equal(titleKey('Israel’s Eisenkot announces new government, set to unseat Netanyahu'), titleKey('ISRAEL\'S EISENKOT ANNOUNCES NEW GOVERNMENT - SET TO UNSEAT NETANYAHU'));
  assert.equal(titleKey('Sánchez calls election'), 'sanchez calls election');
  assert.equal(titleKey(null), '');
});

test('the copies of one wire story in other feeds come last, none is dropped; the title days later is no copy', () => {
  const wire = 'Supreme Court rejects Trump bid to block California ballots';
  const index = makeIndex([
    ...filler(60),
    art('wire1', '2026-11-02T23:18:00.000Z', wire, 'First feed\'s own text.', 'Outlet A'),
    art('wire2', '2026-11-03T02:00:00.000Z', wire, 'Second feed\'s own text.', 'Outlet B'),
    art('wire3', '2026-11-03T15:00:00.000Z', wire.toUpperCase(), '', 'Outlet C'),
    art('later', '2026-11-06T09:00:00.000Z', wire, '', 'Outlet D'),       // past 48 hours from every copy: its own report
    art('other', '2026-11-04T09:00:00.000Z', 'Court weighs California ballots', '', 'Outlet E'), // another report, a weaker match than the wire story
  ]);
  assert.equal(COPY_HOURS, 48);
  // the first copy and the other reports by strength, then the copies: one wire story cannot take the first places from another report
  assert.deepEqual(ids(pick(index, Q, RANGE).after), ['wire1', 'later', 'other', 'wire2', 'wire3']);
});

test('one feed repeating a title (a daily update) is not a copy', () => {
  const daily = 'Supreme Court California ballots: daily update';
  const index = makeIndex([
    ...filler(60),
    art('day1', '2026-11-03T06:00:00.000Z', daily, 'Monday.', 'Outlet A'),
    art('day2', '2026-11-04T06:00:00.000Z', daily, 'Tuesday.', 'Outlet A'),
    art('other', '2026-11-04T09:00:00.000Z', 'Court weighs California ballots', '', 'Outlet E'),
  ]);
  assert.deepEqual(ids(pick(index, Q, RANGE).after), ['day1', 'day2', 'other']);
});

test('a copy of a report that is shown anyway (a source of one of the story\'s own entries) comes last as well', () => {
  const wire = 'Supreme Court rejects Trump bid to block California ballots';
  const index = makeIndex([
    ...filler(60),
    art('copy', '2026-11-03T02:00:00.000Z', wire, '', 'Outlet B'),
    art('other', '2026-11-04T09:00:00.000Z', 'Court weighs California ballots', '', 'Outlet E'),
  ]);
  const shown = [{ title: wire, outlet: 'Outlet A', at: '2026-11-02T23:18:00.000Z' }];
  assert.deepEqual(ids(pick(index, Q, RANGE).after), ['copy', 'other']); // by strength alone
  assert.deepEqual(ids(pick(index, Q, { ...RANGE, shown }).after), ['other', 'copy']);
});

test('each copy keeps its own time: one published before the draw is "before", one after it is "after"', () => {
  const wire = 'Supreme Court rejects Trump bid to block California ballots';
  const index = makeIndex([...filler(60), art('copyAfter', '2026-11-02T22:00:00.000Z', wire, '', 'Outlet B'), art('firstBefore', '2026-11-02T19:00:00.000Z', wire, '', 'Outlet A')]);
  const found = pick(index, Q, RANGE);
  assert.deepEqual([ids(found.after), ids(found.before)], [['copyAfter'], ['firstBefore']]);
});
