'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const gather = require('../src/gather');
const { fakeFacts, entryFact } = require('./helpers');

const TODAY = '2026-11-10';
const Q = { qid: 'q', threadId: 'tA', issuedAt: '2026-10-20T05:00:00.000Z', deadline: '2026-11-02' }; // window 10-21 .. 11-05
const e = (thread, date, title = `T ${date}`) => entryFact(thread, date, { payload: { title, summary: `S ${date}` } });
const bundle = async (files, q = Q, today = TODAY) => {
  const loaded = await gather.loadEntries(fakeFacts(files), [q], today);
  return gather.buildBundle(q, loaded, today);
};

test('bundle: own-thread entries written at or after the draw time and up to due + 3, oldest first', async () => {
  const b = await bundle({
    '2026-10-19': [e('tA', '2026-10-19')], // before the draw day: excluded
    '2026-10-20': [{ ...e('tA', '2026-10-20', 'BEFORE THE DRAW TIME'), at: '2026-10-20T04:59:59.000Z' }, { ...e('tA', '2026-10-20', 'ON THE DRAW DAY, LATER'), at: '2026-10-20T05:00:00.000Z' }],
    '2026-10-25': [e('tA', '2026-10-25'), e('tB', '2026-10-25', 'OTHER THREAD')],
    '2026-10-22': [e('tA', '2026-10-22')],
    '2026-11-05': [e('tA', '2026-11-05')], '2026-11-06': [e('tA', '2026-11-06')], // due + 3 is the last day; 11-06 is past it
  });
  assert.deepEqual(b.entries.map((x) => x.date), ['2026-10-20', '2026-10-22', '2026-10-25', '2026-11-05']);
  assert.equal(b.entries[0].title, 'ON THE DRAW DAY, LATER'); // the draw day counts from the draw time on (0069)
  assert.ok(b.entries.every((x) => x.title !== 'OTHER THREAD' && x.title !== 'BEFORE THE DRAW TIME'));
  assert.equal(b.complete, true);
  assert.deepEqual(Object.keys(b.entries[0]).sort(), ['at', 'date', 'eventId', 'summary', 'title', 'url']);
});

test('bundle: an entry without a publish time (precision day) on the draw day is never after the draw; a day-only draw date makes the whole day before it', async () => {
  const undated = { ...e('tA', '2026-10-20', 'NO PUBLISH TIME'), at: '2026-10-20T20:26:38.000Z', precision: 'day' }; // `at` is then the archive time, not a publish time
  assert.deepEqual((await bundle({ '2026-10-20': [undated], '2026-10-21': [{ ...undated, eventId: 'next', date: '2026-10-21', at: '2026-10-21T20:26:38.000Z' }] })).entries.map((x) => x.eventId), ['next']);
  const dayOnly = { ...Q, issuedAt: '2026-10-20' };
  assert.deepEqual((await bundle({ '2026-10-20': [{ ...e('tA', '2026-10-20'), at: '2026-10-20T23:00:00.000Z' }], '2026-10-21': [e('tA', '2026-10-21')] }, dayOnly)).entries.map((x) => x.date), ['2026-10-21']);
});

test('bundle: carries the first source url; a duplicate eventId counts once', async () => {
  const a = entryFact('tA', '2026-10-25', { eventId: 'dup' });
  const b = await bundle({ '2026-10-25': [a, a], '2026-10-26': [{ ...a, date: '2026-10-26' }] });
  assert.equal(b.entries.length, 1);
  assert.equal(b.entries[0].url, 'https://ex.com/tA');
});

test('bundle: an unreadable day inside the window marks it failed and incomplete; a story without a thread is never complete', async () => {
  const facts = { async getLines(key) { if (key.endsWith('2026-10-30.jsonl')) throw new Error('AccessDenied'); return { lines: [] }; } };
  const loaded = await gather.loadEntries(facts, [Q], TODAY);
  const b = gather.buildBundle(Q, loaded, TODAY);
  assert.equal(b.failed, true);
  assert.equal(b.complete, false);
  assert.equal((await bundle({}, { ...Q, threadId: null })).complete, false);
});

test('bundle: facts days are read once for many questions, from the first window day to today (assignments and merges come later)', async () => {
  const keys = [];
  const facts = { async getLines(key) { keys.push(key); return { lines: [] }; } };
  await gather.loadEntries(facts, [Q, { ...Q, qid: 'q2' }], TODAY);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.includes('record/facts/2026-10-19.jsonl') && keys.includes('record/facts/2026-10-20.jsonl') && keys.includes('record/facts/2026-11-05.jsonl')); // the day before the draw and the draw day are read (0069)
  assert.ok(!keys.includes('record/facts/2026-10-18.jsonl') && keys.includes('record/facts/2026-11-06.jsonl') && keys.includes('record/facts/2026-11-10.jsonl'));
});

test('no network module is imported anywhere in src (no search, fetch, http)', () => {
  const dir = path.join(__dirname, '../src');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(!files.includes('search.js'));
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(text, /require\(['"](https?|node:https?|node-fetch|axios|undici)['"]\)|\bfetch\(|BRAVE|brave/i, f);
  }
});

// ---- COVERAGE GUARD: a `no` needs a healthy Run on every day from the draw day to the due day ----
const { okRun } = require('./helpers');
const { draftQuestion } = require('../src/draft');
const CQ = { ...Q, issuedAt: '2026-10-30T05:00:00.000Z', deadline: '2026-11-02', storyTitle: 's', question: 'x' }; // coverage days 10-30 (the draw day), 10-31, 11-01, 11-02
const NOW_NO = '2026-11-10T10:30:00.000Z';
const covBundle = async (runs, q = CQ) => {
  const loaded = await gather.loadEntries(fakeFacts({}, runs), [q], TODAY);
  return gather.buildBundle(q, loaded, TODAY);
};
const noOf = async (runs) => draftQuestion({ ...CQ, bundle: await covBundle(runs) }, { now: () => NOW_NO, llm: async () => { throw new Error('no model'); } });

test('coverage: every day ok or partial with archiveDay present allows the no', async () => {
  const runs = { '2026-10-30': okRun(), '2026-10-31': okRun(), '2026-11-01': okRun({ status: 'partial' }), '2026-11-02': okRun() };
  assert.deepEqual((await covBundle(runs)).coverageGaps, []);
  const d = await noOf(runs);
  assert.deepEqual([d.verdict, d.reason, d.model], ['no', 'not_reported_by_due', 'rule:no_entry_no_article']);
});

test('coverage: one missing day, a thin day, a missing archive, a failed run, an unreadable run, the draw day and a day without saved articles are each a gap', async () => {
  const good = { '2026-10-30': okRun(), '2026-10-31': okRun(), '2026-11-01': okRun(), '2026-11-02': okRun() };
  const raw = (rawDay) => okRun({ inputs: { archiveDay: 'present', ...(rawDay === undefined ? {} : { rawDay }) } });
  const cases = [
    ['draw day', { ...good, '2026-10-30': null }],
    ['articles not saved', { ...good, '2026-11-01': raw('missing') }],
    ['articles thin', { ...good, '2026-11-01': raw({ thin: 8 }) }],
    ['a Run from before the articles were saved', { ...good, '2026-11-01': raw(undefined) }],
    ['no run', { ...good, '2026-11-01': null }],
    ['thin', { ...good, '2026-11-01': okRun({ inputs: { archiveDay: { thin: 13 } } }) }],
    ['archive missing', { ...good, '2026-11-02': okRun({ inputs: { archiveDay: 'missing' } }) }],
    ['failed', { ...good, '2026-10-31': okRun({ status: 'failed' }) }],
    ['started', { ...good, '2026-10-31': okRun({ status: 'started' }) }],
    ['unreadable', { ...good, '2026-11-01': new Error('AccessDenied') }],
  ];
  for (const [name, runs] of cases) {
    const b = await covBundle(runs);
    assert.equal(b.coverageGaps.length, 1, name);
    const d = await noOf(runs);
    assert.deepEqual([d.verdict, d.reason], ['not_yet', 'coverage_gap'], name);
    assert.equal(d.gapDays.length, 1, name);
  }
  const unreadable = await covBundle({ ...good, '2026-11-01': new Error('AccessDenied') });
  assert.match(unreadable.coverageGaps[0].why, /unreadable/);
  assert.equal((await covBundle({ ...good, '2026-11-01': raw('missing') })).coverageGaps[0].why, 'rawDay missing');
  assert.equal((await covBundle({ ...good, '2026-11-01': raw({ thin: 8 }) })).coverageGaps[0].why, 'rawDay thin:8');
  assert.equal((await covBundle({ ...good, '2026-11-01': raw(undefined) })).coverageGaps[0].why, 'rawDay unknown');
});

test('coverage: a model no on entries is blocked by a gap; a yes is unaffected', async () => {
  const entries = [{ eventId: 'e1', title: 'Parliament ratifies the treaty today', summary: 'Lawmakers voted 200-10 on Tuesday.', date: '2026-11-01', url: null }];
  const gap = { ...CQ, bundle: { entries, complete: true, coverageGaps: [{ day: '2026-11-01', why: 'no run' }] } };
  const no = await draftQuestion(gap, { now: () => NOW_NO, llm: async () => ({ verdict: 'no', why: 'w' }) });
  assert.deepEqual([no.verdict, no.reason], ['not_yet', 'coverage_gap']);
  const yes = await draftQuestion(gap, { now: () => NOW_NO, llm: async () => ({ verdict: 'yes', quote: 'Lawmakers voted 200-10 on Tuesday.', event_id: 'e1' }) });
  assert.equal(yes.verdict, 'yes');
});

test('coverage: runs are read once per day for many questions, and never for days after today', async () => {
  const keys = [];
  const facts = { async getLines() { return { lines: [] }; }, async getJson(k) { keys.push(k); return okRun(); } };
  await gather.loadEntries(facts, [CQ, { ...CQ, qid: 'q2' }, { ...CQ, qid: 'late', deadline: '2026-12-31' }], TODAY);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every((k) => k.slice(-15, -5) <= TODAY));
});

test('coverage: the real s3json reader (plain object, null on 404) yields no gap for a healthy day and "no run" for a missing one', async () => {
  const { fakeS3 } = require('./helpers');
  const s3 = fakeS3();
  for (const d of ['2026-10-30', '2026-10-31', '2026-11-02']) s3.objects.set(`record/runs/${d}.json`, JSON.stringify(okRun()));
  const loaded = await gather.loadEntries(s3.s3json, [CQ], TODAY);
  const b = gather.buildBundle(CQ, loaded, TODAY);
  assert.deepEqual(b.coverageGaps, [{ day: '2026-11-01', why: 'no run' }]);
});

// ---- ASSIGNED ARTICLES, REASSIGNED ENTRIES, MERGES (lane AK) ----
const { buildPrompt } = require('../src/draft');
const art = (id, date, extra = {}) => ({ kind: 'article', eventId: id, threadId: null, date, at: `${date}T00:00:00.000Z`, payload: { title: `Headline ${id} announces the ceasefire`, snippet: null, url: `https://ex.com/${id}`, recoveredAt: '2026-10-20T00:00:00Z', recoveredFrom: 'gkg' }, ...extra });
const asg = (entryId, threadId, at, by = 'operator') => ({ kind: 'assignment', eventId: `as-${entryId}-${threadId}-${by}-${at}`, threadId, at, payload: { entryId, threadId, by } });

test('assigned recovered article reaches the bundle as the story\'s own; an unassigned one only through the pick (none here: the question has no words)', async () => {
  const b = await bundle({ '2026-10-25': [art('a1', '2026-10-25'), art('a2', '2026-10-25')], '2026-11-08': [asg('a1', 'tA', '2026-11-08T09:00:00.000Z')] });
  assert.deepEqual(b.entries.map((x) => x.eventId), ['a1']); // the assignment sits on a later day than the article
  assert.deepEqual([b.entries[0].kind, b.entries[0].recovered, b.entries[0].summary, b.entries[0].url], ['article', true, '', 'https://ex.com/a1']);
});

test('assignment to another thread, or an article outside the window, adds nothing', async () => {
  const b = await bundle({ '2026-10-25': [art('a1', '2026-10-25')], '2026-10-19': [art('a3', '2026-10-19')], '2026-11-08': [asg('a1', 'tB', '2026-11-08T09:00:00.000Z'), asg('a3', 'tA', '2026-11-08T09:00:00.000Z')] });
  assert.deepEqual(b.entries, []);
});

test('a reassigned entry moves to its new thread and leaves the old one', async () => {
  const mv = e('tA', '2026-10-25');
  const files = { '2026-10-25': [mv], '2026-11-01': [asg(mv.eventId, 'tB', '2026-11-01T00:00:00.000Z')] };
  assert.equal((await bundle(files)).entries.length, 0);
  assert.equal((await bundle(files, { ...Q, threadId: 'tB' })).entries.length, 1);
});

test('tie rule: latest at wins; at a tie operator beats review beats ingest', async () => {
  const x = art('a1', '2026-10-25');
  const t = '2026-11-01T00:00:00.000Z';
  const has = async (...as) => (await bundle({ '2026-10-25': [x], '2026-11-01': as })).entries.length === 1;
  assert.equal(await has(asg('a1', 'tA', t, 'review'), asg('a1', 'tB', t, 'operator')), false);
  assert.equal(await has(asg('a1', 'tB', t, 'operator'), asg('a1', 'tA', t, 'ingest')), false);
  assert.equal(await has(asg('a1', 'tB', t, 'review'), asg('a1', 'tA', t, 'operator')), true);
  assert.equal(await has(asg('a1', 'tB', '2026-11-01T00:00:00.000Z'), asg('a1', 'tA', '2026-11-02T00:00:00.000Z', 'ingest')), true);
});

test('a story merged away: a question on it gathers the survivor, and the survivor gathers it', async () => {
  const merge = { kind: 'story_merged', eventId: 'm1', at: '2026-11-01T00:00:00.000Z', threadId: 'tS', payload: { from: 'tA', into: 'tS' } };
  const files = { '2026-10-25': [e('tS', '2026-10-25', 'SURVIVOR'), e('tA', '2026-10-26', 'FROM')], '2026-11-01': [merge] };
  assert.deepEqual((await bundle(files)).entries.map((x) => x.title), ['SURVIVOR', 'FROM']);
  assert.equal((await bundle(files, { ...Q, threadId: 'tS' })).entries.length, 2);
  const loaded = await gather.loadEntries(fakeFacts(files), [Q], TODAY);
  assert.ok(gather.movedThreads(loaded, '2026-10-26').has('tA')); // the survivor moved, so the merged-away story counts as moved
  const cancelled = { ...files, '2026-11-02': [{ kind: 'story_split', eventId: 's1', at: '2026-11-02T00:00:00.000Z', payload: { from: 'tA', into: 'tS' } }] };
  assert.deepEqual((await bundle(cancelled)).entries.map((x) => x.title), ['FROM']);
});

test('assignments are read from days after the window, up to today', async () => {
  const keys = [];
  const facts = { async getLines(key) { keys.push(key); return { lines: [] }; } };
  await gather.loadEntries(facts, [Q], TODAY);
  assert.ok(keys.includes('record/facts/2026-11-10.jsonl') && keys.includes('record/facts/2026-11-08.jsonl'));
});

test('prompt labels a recovered item as headline only; a verified quote of the title still counts', async () => {
  const b = await bundle({ '2026-10-25': [art('a1', '2026-10-25')], '2026-11-08': [asg('a1', 'tA', '2026-11-08T09:00:00.000Z')] });
  const p = buildPrompt({ ...Q, question: 'x', storyTitle: 's' }, b.entries, TODAY);
  assert.match(p, /\[a1\] Headline a1 announces the ceasefire \(2026-10-25\) \[recovered headline, no text\]/);
  const lib = require('../src/lib');
  assert.equal(lib.quoteInEntry('announces the ceasefire', b.entries, 'a1'), true);
  assert.equal(lib.quoteInEntry('announces the truce today', b.entries, 'a1'), false);
});

test('coverage guard: a recovered day (no archive) still blocks a no, even with an assigned article in the bundle', async () => {
  const q = { ...CQ, question: 'x' };
  const files = { '2026-11-01': [art('a1', '2026-11-01')], '2026-11-08': [asg('a1', 'tA', '2026-11-08T09:00:00.000Z')] };
  const runs = { '2026-10-30': okRun(), '2026-10-31': okRun(), '2026-11-01': okRun({ inputs: { archiveDay: 'absent' } }), '2026-11-02': okRun() };
  const loaded = await gather.loadEntries(fakeFacts(files, runs), [q], TODAY);
  const bnd = gather.buildBundle(q, loaded, TODAY);
  assert.deepEqual(bnd.coverageGaps.map((g) => g.day), ['2026-11-01']);
  const llm = async () => ({ verdict: 'no', why: 'headline does not report it' });
  const d = await draftQuestion({ ...q, bundle: bnd }, { now: () => NOW_NO, llm });
  assert.deepEqual([d.verdict, d.reason], ['not_yet', 'coverage_gap']);
});

// ---- the articles of ALL feeds (decision 0069): picked by shared words, never assigned to the story ----
// The two cases of the check of 2026-12-15, with the titles and publish times our record holds.
const { articleFact } = require('./helpers');
const noise = (day, n = 40) => Array.from({ length: n }, (_, i) => articleFact(`n${day}${i}`, `${day}T09:${String(i).padStart(2, '0')}:00.000Z`, `Markets close mixed in quiet trading session number${i}`));
const COURT = { qid: 'court', threadId: 'tCourt', issuedAt: '2026-11-02T20:25:49.236Z', deadline: '2026-11-09',
  question: 'The U.S. Supreme Court declines to hear the case, effectively allowing California to count the ballots without a ruling on the merits.',
  storyTitle: 'Trump administration asks Supreme Court to block 20,000 California midterm ballots' };
const COURT_FILES = {
  '2026-11-01': [articleFact('tooEarly', '2026-11-01T23:00:00.000Z', 'Supreme Court asked to block California ballots'), ...noise('2026-11-01')],
  '2026-11-02': [
    articleFact('asks', '2026-11-02T19:13:00.000Z', 'Trump asks Supreme Court to block 20,000 California midterm ballots'),
    articleFact('rejects', '2026-11-02T23:18:00.000Z', 'Supreme Court rejects Trump bid to block 20,000 California ballots', 'The Trump administration had appealed to the Supreme Court over claims that a list of more than 20,000 ballots in California include non-US citizens.'),
    { ...articleFact('undated', '2026-11-02T21:15:00.000Z', 'Supreme Court and the California ballots: what to know'), precision: 'day' },
  ],
  '2026-11-13': [articleFact('tooLate', '2026-11-13T08:00:00.000Z', 'Supreme Court rejects Trump bid to block California ballots')],
};
const MACYS = { qid: 'macys', threadId: 'tMacys', issuedAt: '2026-11-26T04:26:11.654Z', deadline: '2026-12-03',
  question: 'Macy\'s holds the rescheduled 100th Thanksgiving Day Parade along its Manhattan route with at least some giant character balloons flown by the end of the postponement weekend.',
  storyTitle: 'Macy\'s Postpones 100th Thanksgiving Parade to Saturday Over Storm, a First in Its History' };
const MACYS_FILES = {
  '2026-11-26': [articleFact('pushed', '2026-11-26T00:52:56.000Z', 'Storms push Macy’s Thanksgiving Day Parade in New York City to Saturday'), ...noise('2026-11-26')],
  '2026-11-28': [
    articleFact('takesPlace', '2026-11-28T15:48:12.000Z', 'New York City: Macy’s 100th Thanksgiving Day Parade takes place after historic weather delay'),
    articleFact('returns', '2026-11-28T19:54:16.000Z', 'Macy\'s Thanksgiving Day Parade returns for 100th year after historic postponement', 'After being delayed because of the weather, the parade made its way through New York City with giant balloons, marching bands and celebrity performers.'),
  ],
};
const picks = (b) => b.entries.map((x) => [x.eventId, Boolean(x.picked), Boolean(x.before)]);

test('all feeds: an article no story holds reaches the bundle when it shares words with the question; the draw day is cut by the draw TIME', async () => {
  const b = await bundle(COURT_FILES, COURT, '2026-12-04');
  // the story has no entry of its own since the draw: the old rule wrote `no` here without a look
  assert.deepEqual(picks(b), [['tooEarly', true, true], ['undated', true, true], ['asks', true, true], ['rejects', true, false]]);
  assert.equal(b.complete, true);
  const rejects = b.entries.find((x) => x.eventId === 'rejects');
  assert.deepEqual([rejects.kind, rejects.date, rejects.at, rejects.url], ['article', '2026-11-02', '2026-11-02T23:18:00.000Z', 'https://feed.example/rejects']);
  assert.match(rejects.summary, /had appealed to the Supreme Court/); // the feed snippet is the text the judge quotes from
});

test('all feeds: the window runs from the day before the draw to due + 3; an article without a publish time on the draw day counts as before it', async () => {
  const b = await bundle(COURT_FILES, COURT, '2026-12-04');
  assert.ok(!b.entries.some((x) => x.eventId === 'tooLate')); // 11-13 is past due + 3 (11-12)
  assert.ok(b.entries.some((x) => x.eventId === 'tooEarly' && x.before)); // 11-01 is the day before the draw: read, marked before
  assert.ok(!(await bundle({ ...COURT_FILES, '2026-10-31': [articleFact('older', '2026-10-31T12:00:00.000Z', 'Supreme Court asked to block California ballots')] }, COURT, '2026-12-04')).entries.some((x) => x.eventId === 'older'));
  assert.equal(b.entries.find((x) => x.eventId === 'undated').before, true);
});

test('all feeds: the reports of the rescheduled parade are found two days after the draw, with the earlier postponement marked before issue', async () => {
  const b = await bundle(MACYS_FILES, MACYS, '2026-12-06');
  assert.deepEqual(picks(b), [['pushed', true, true], ['takesPlace', true, false], ['returns', true, false]]);
});

test('all feeds: an article that is also the story\'s own (assigned) appears once, as the story\'s; the story\'s entries and the picks are one list, oldest first', async () => {
  const own = entryFact('tMacys', '2026-11-27', { eventId: 'ownEntry', at: '2026-11-27T10:00:00.000Z', payload: { title: 'Storm passes, parade crews return', summary: '' } });
  const files = { ...MACYS_FILES, '2026-11-27': [own], '2026-11-29': [asg('returns', 'tMacys', '2026-11-29T09:00:00.000Z')] };
  const b = await bundle(files, MACYS, '2026-12-06');
  assert.deepEqual(picks(b), [['pushed', true, true], ['ownEntry', false, false], ['takesPlace', true, false], ['returns', false, false]]);
});

test('all feeds: ownEntries (what WATCH reads) never holds a picked article; a question without a story gets the picks but never a complete bundle', async () => {
  const loaded = await gather.loadEntries(fakeFacts(MACYS_FILES), [MACYS], '2026-12-06');
  assert.deepEqual(gather.ownEntries(MACYS, loaded, '2026-12-06'), { entries: [], failed: false });
  const orphan = { ...MACYS, threadId: null };
  const b = gather.buildBundle(orphan, loaded, '2026-12-06');
  assert.equal(b.entries.length, 3);
  assert.equal(b.complete, false);
});

test('all feeds: a hand-made record without articles (scripts/claude-compare.js) still builds a bundle', () => {
  const loaded = { byThread: new Map(), aliases: new Map(), failed: new Map(), gaps: new Map(), available: true };
  assert.deepEqual(gather.buildBundle(MACYS, loaded, '2026-12-06').entries, []);
});

// ---- one report, one item; nothing is cut (review of 2026-12-15) ----
const RETURNS_URL = 'https://feed.example/returns';
const ownReturns = (extra = {}) => entryFact('tMacys', '2026-11-28', { eventId: 'ownEntry', at: '2026-11-28T19:54:16.000Z', payload: { title: 'Macy\'s Parade Returns After Historic Postponement', summary: null },
  sources: [{ outlet: 'Feed', url: RETURNS_URL, title: 'Macy\'s Thanksgiving Day Parade returns for 100th year after historic postponement' }], ...extra });

const RETURNS_TITLE = 'Macy\'s Thanksgiving Day Parade returns for 100th year after historic postponement';
const RETURNS_TEXT = 'After being delayed because of the weather, the parade made its way through New York City with giant balloons, marching bands and celebrity performers.';

test('twin: the article behind one of the story\'s own entries (the same address, another eventId) is not shown a second time; its title and text are shown under the entry', async () => {
  const files = { ...MACYS_FILES, '2026-11-28': [...MACYS_FILES['2026-11-28'], ownReturns()] };
  const b = await bundle(files, MACYS, '2026-12-06');
  // without the rule the report was two items: the entry (a title, no text) and the picked article `returns`
  assert.deepEqual(picks(b), [['pushed', true, true], ['takesPlace', true, false], ['ownEntry', false, false]]);
  const entry = b.entries.find((x) => x.eventId === 'ownEntry');
  assert.equal(entry.summary, `${RETURNS_TITLE}: ${RETURNS_TEXT}`);
  assert.equal(entry.url, RETURNS_URL);
  assert.deepEqual(b.more, []);
});

test('twin: a phrase that stands only in the folded article\'s title can be read and quoted by the judge; a title the entry already shows is not repeated', async () => {
  const { validateDraft } = require('../src/lib');
  const files = { ...MACYS_FILES, '2026-11-28': [...MACYS_FILES['2026-11-28'], ownReturns()] };
  const b = await bundle(files, MACYS, '2026-12-06');
  const entry = b.entries.find((x) => x.eventId === 'ownEntry');
  const phrase = 'returns for 100th year'; // in the article's title only: not in the entry's own title, not in the article's text
  assert.ok(!entry.title.includes(phrase) && !RETURNS_TEXT.includes(phrase));
  assert.ok(buildPrompt(MACYS, b.entries, '2026-12-06').includes(`[ownEntry] Macy's Parade Returns After Historic Postponement (2026-11-28)\n${RETURNS_TITLE}: ${RETURNS_TEXT}`));
  const yes = validateDraft({ verdict: 'yes', quote: 'Parade returns for 100th year after historic postponement', event_id: 'ownEntry' }, b.entries, '2026-12-06', MACYS.deadline, b);
  assert.deepEqual([yes.verdict, yes.eventId], ['yes', 'ownEntry']);
  // the entry carries the article's own title (case and punctuation aside): only the text is added
  const same = ownReturns({ payload: { title: RETURNS_TITLE.toUpperCase(), summary: null } });
  const b2 = await bundle({ ...MACYS_FILES, '2026-11-28': [...MACYS_FILES['2026-11-28'], same] }, MACYS, '2026-12-06');
  assert.equal(b2.entries.find((x) => x.eventId === 'ownEntry').summary, RETURNS_TEXT);
});

test('twin: the address of any source of the entry counts, not only the first; an entry with a text of its own keeps it and gains the article\'s', async () => {
  const own = ownReturns({ payload: { title: 'Macy\'s Parade Returns After Historic Postponement', summary: 'Our own line.' },
    sources: [{ outlet: 'Other', url: 'https://other.example/x', title: 'Parade day in New York' }, { outlet: 'Feed', url: RETURNS_URL, title: 'x' }, { outlet: 'Feed', url: 'https://feed.example/takesPlace', title: 'y' }] });
  const b = await bundle({ ...MACYS_FILES, '2026-11-28': [...MACYS_FILES['2026-11-28'], own] }, MACYS, '2026-12-06');
  assert.deepEqual(picks(b), [['pushed', true, true], ['ownEntry', false, false]]);
  // `takesPlace` has a title and no text, `returns` has both: each is a line under the entry's own text, nothing the judge could read is lost
  const lines = b.entries[1].summary.split('\n');
  assert.equal(lines[0], 'Our own line.');
  assert.deepEqual(lines.slice(1).sort(), [`${RETURNS_TITLE}: ${RETURNS_TEXT}`, 'New York City: Macy’s 100th Thanksgiving Day Parade takes place after historic weather delay'].sort());
});

test('twin: a source article published BEFORE the draw stays an item of its own, marked before issue; its text never goes under an entry that counts as written since the draw', async () => {
  // the entry is stored at 19:54 on the 28th, but one of its sources was published before the draw of the 26th at 04:26
  const own = ownReturns({ sources: [{ outlet: 'Feed', url: 'https://feed.example/pushed', title: 'x' }] });
  const pushed = articleFact('pushed', '2026-11-26T00:52:56.000Z', 'Storms push Macy’s Thanksgiving Day Parade in New York City to Saturday', 'The parade got a last-minute rain check.');
  const b = await bundle({ '2026-11-26': [pushed, ...noise('2026-11-26')], '2026-11-28': [own] }, MACYS, '2026-12-06');
  assert.deepEqual(picks(b), [['pushed', true, true], ['ownEntry', false, false]]);
  assert.equal(b.entries[1].summary, '');
});

// 3 entries of the story, 30 matching articles since the draw, 9 from before it
const busy = () => {
  const title = (i) => `Supreme Court weighs California ballots, hearing ${i}`;
  const after = Array.from({ length: 29 }, (_, i) => articleFact(`a${String(i).padStart(2, '0')}`, `2026-11-0${3 + (i % 5)}T${String(i % 24).padStart(2, '0')}:00:00.000Z`, title(i)));
  const strong = articleFact('strong', '2026-11-09T12:00:00.000Z', 'Supreme Court asked again to block California ballots count'); // the latest of all, the strongest match
  const before = Array.from({ length: 9 }, (_, i) => articleFact(`b${i}`, `2026-11-02T1${i}:00:00.000Z`, `Supreme Court asked to block California ballots, filing ${i}`));
  const own = [4, 5, 6].map((d) => entryFact('tCourt', `2026-11-0${d}`, { eventId: `own${d}`, payload: { title: `Court update ${d}`, summary: '' } }));
  return { '2026-11-01': noise('2026-11-01', 60), '2026-11-02': before, '2026-11-05': [...after, strong, ...own] };
};

test('pages: nothing is cut. The first page holds the story\'s entries (never counted) and the strongest 12 articles since the draw and 4 from before it; every other candidate follows on pages of 16', async () => {
  const b = await bundle(busy(), COURT, '2026-12-04');
  const own = b.entries.filter((x) => !x.picked);
  assert.deepEqual(own.map((x) => x.eventId), ['own4', 'own5', 'own6']);
  assert.deepEqual([b.entries.filter((x) => x.picked && !x.before).length, b.entries.filter((x) => x.before).length], [12, 4]);
  assert.ok(b.entries.some((x) => x.eventId === 'strong')); // the strongest match is on the first page, although it is the latest
  assert.deepEqual(b.more.map((p) => p.length), [16, 7]); // 18 more since the draw and 5 more from before it
  const all = [...b.entries, ...b.more.flat()];
  assert.equal(new Set(all.map((x) => x.eventId)).size, 3 + 30 + 9); // every candidate is on exactly one page
  for (const page of [b.entries, ...b.more]) assert.deepEqual(page.map((x) => x.at), page.map((x) => x.at).sort()); // each page oldest first
  assert.ok(b.more.flat().every((x) => x.picked && Boolean(x.before) === (x.at < COURT.issuedAt)));
});

test('pages: a copy of a report the story already holds, from another feed, takes no first-page place from another report and is still shown', async () => {
  const files = busy();
  const wire = 'Supreme Court asked to block California ballots count, justices split';
  files['2026-11-05'].push(
    entryFact('tCourt', '2026-11-07', { eventId: 'ownWire', at: '2026-11-07T10:00:00.000Z', payload: { title: 'Court Lets California Count', summary: '' }, sources: [{ outlet: 'Wire A', url: 'https://a.example/w', title: wire }] }),
    { ...articleFact('copy', '2026-11-07T11:00:00.000Z', wire, 'The second feed\'s own text.'), payload: { title: wire, snippet: 'The second feed\'s own text.', url: 'https://b.example/w', outlet: 'Wire B', recoveredAt: null, recoveredFrom: null } },
  );
  const b = await bundle(files, COURT, '2026-12-04');
  assert.ok(!b.entries.some((x) => x.eventId === 'copy')); // by strength alone it would be on the first page
  const last = b.more[b.more.length - 1];
  assert.ok(last.some((x) => x.eventId === 'copy' && x.summary === 'The second feed\'s own text.'));
});
