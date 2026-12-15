'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { wordsOf, makeIndex, pick, MAX_AFTER, MAX_BEFORE } = require('../src/pick');

// An article as gather.itemOf makes it. Filler articles give the index a size, so that the question's words are rare in it.
const art = (eventId, at, title, summary = '') => ({ eventId, at, title, summary, date: at.slice(0, 10), kind: 'article' });
const filler = (n, at = '2026-11-03T09:00:00.000Z') => Array.from({ length: n }, (_, i) => art(`f${i}`, at, `Markets close mixed in quiet trading session number${i}`));
const RANGE = { from: '2026-11-01T00:00:00.000Z', to: '2026-11-12T23:59:59.999Z', drawn: '2026-11-02T20:25:49.236Z' };
const Q = 'The U.S. Supreme Court declines to hear the case, effectively allowing California to count the ballots without a ruling on the merits.';
const ids = (list) => list.map((d) => d.eventId);

test('wordsOf: lower case, accents and possessives removed, plural endings cut, stop words and words under 3 characters dropped, each word once', () => {
  assert.deepEqual(wordsOf('Sánchez’s ballots: the Ballot of Macy\'s in NY, and parties'), ['sanchez', 'ballot', 'macy', 'party']);
  assert.deepEqual(wordsOf('Texas class glass news'), ['texa', 'class', 'glass', 'news']); // a crude cut, the same on both sides of the match; -ss endings and short words stay whole
  assert.deepEqual(wordsOf(null), []);
});

test('an article that shares several of the question\'s rare words is picked; one that shares a single word, or only common words, is not', () => {
  const index = makeIndex([
    ...filler(40),
    art('hit', '2026-11-02T23:18:00.000Z', 'Supreme Court rejects Trump bid to block 20,000 California ballots'),
    art('oneWord', '2026-11-03T08:00:00.000Z', 'California wildfire season ends early'),
    // "court" and "case" are made common, so two shared words alone stay under the share floor
    ...Array.from({ length: 30 }, (_, i) => art(`common${i}`, '2026-11-03T10:00:00.000Z', `Local court hears another case in district ${i}`)),
  ]);
  assert.deepEqual(ids(pick(index, Q, RANGE)), ['hit']);
});

test('only articles written inside the window are candidates', () => {
  const title = 'Supreme Court rejects Trump bid to block 20,000 California ballots';
  const index = makeIndex([...filler(40), art('early', '2026-10-31T23:59:59.000Z', title), art('in', '2026-11-05T00:00:00.000Z', title), art('late', '2026-11-13T00:00:00.000Z', title)]);
  assert.deepEqual(ids(pick(index, Q, RANGE)), ['in']);
});

test('those written at or after the draw come first and are capped apart from those written before it: older articles never push out later ones', () => {
  const title = 'Supreme Court asked to block California ballots';
  const before = Array.from({ length: MAX_BEFORE + 5 }, (_, i) => art(`b${i}`, `2026-11-02T1${i}:00:00.000Z`, title));
  const after = Array.from({ length: MAX_AFTER + 5 }, (_, i) => art(`a${String(i).padStart(2, '0')}`, `2026-11-03T${String(i).padStart(2, '0')}:00:00.000Z`, title));
  const atDraw = art('atDraw', RANGE.drawn, title);
  const out = pick(makeIndex([...filler(60), ...before, ...after, atDraw]), Q, RANGE);
  assert.equal(out.filter((d) => d.at >= RANGE.drawn).length, MAX_AFTER);
  assert.equal(out.filter((d) => d.at < RANGE.drawn).length, MAX_BEFORE);
  assert.ok(out.slice(0, MAX_AFTER).every((d) => d.at >= RANGE.drawn));
  assert.equal(out[0].eventId, 'atDraw'); // the same strength: the oldest first; an article written at the draw time counts as after it
});

test('the stronger match is kept when the cap cuts', () => {
  const weak = Array.from({ length: MAX_AFTER + 3 }, (_, i) => art(`w${String(i).padStart(2, '0')}`, `2026-11-03T${String(i).padStart(2, '0')}:00:00.000Z`, 'Supreme Court declines California ballots case'));
  const strong = art('strong', '2026-11-09T12:00:00.000Z', 'Supreme Court declines to hear California ballots case'); // the latest of all: kept by strength, not by time
  const out = pick(makeIndex([...filler(60), ...weak, strong]), Q, RANGE);
  assert.equal(out[0].eventId, 'strong');
  assert.equal(out.length, MAX_AFTER);
  assert.deepEqual(ids(out.slice(1, 3)), ['w00', 'w01']); // equal strength: the oldest first
});

test('a word that no saved article holds is left out of the total, so it cannot hide an article that matches the rest', () => {
  const index = makeIndex([...filler(40), art('hit', '2026-11-28T15:48:12.000Z', 'Macy’s 100th Thanksgiving Day Parade takes place after historic weather delay')]);
  const range = { from: '2026-11-25T00:00:00.000Z', to: '2026-12-06T23:59:59.999Z', drawn: '2026-11-26T04:26:11.654Z' };
  assert.deepEqual(ids(pick(index, 'Macy\'s holds the rescheduled Thanksgiving Parade zzzunseenword qqqunseenword xxxunseenword', range)), ['hit']);
  assert.deepEqual(pick(makeIndex([]), 'Macy\'s parade', range), []); // an empty record picks nothing
});
