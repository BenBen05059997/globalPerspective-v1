'use strict';
// The first screen's stamps in index/today.json (firstScreen.js): read, move, stepDates, watchDated per card, and firstScreen {leadId, order}.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {readFileSync} = require('node:fs');
const {createRequire} = require('node:module');
const requireFrontend = createRequire(resolve(process.env.FRONTEND_NODE_MODULES || 'global-perspectives-starter/frontend/node_modules', 'ajv/package.json'));
const Ajv = requireFrontend('ajv');
const F = require('../src/firstScreen');
const {buildViews, writeGroups} = require('../src/views');
const inbox = require('../../../shared/src/entriesInbox');
const N = require('../../../shared/src/notes');
const X = require('./views-fixture');

const validate = new Ajv({allErrors: true, strict: false}).compile(JSON.parse(readFileSync(resolve(__dirname, '../schema/views/today-index.schema.json'), 'utf8')));
const producer = {lambda: 'test', runId: 't'};
const analysisNote = (id, at, riskScore, extra = {}) => N.buildNote({subtype: 'story_analysis', subjectId: id, threadId: id, at, payload: {threadTitle: 'T', riskScore, watchQuestions: [], ...extra}, model: 'm', producer});
const historyNote = (id, at, riskScore) => N.buildNote({subtype: 'story_history', subjectId: id, threadId: id, at, payload: {dateKey: at.slice(0, 10), riskScore, from: 'history'}, model: null, producer});
const driftNote = (id, at, asOf, from, to, extra = {}) => N.buildNote({subtype: 'drift', kind: 'story', subjectId: id, threadId: id, at,
  payload: {threadId: id, asOf, since: '2026-12-01', changeScore: {from, to, delta: to - from}, whyChanged: `why ${from} to ${to}`, noSingleDriver: false, ...extra}, model: 'm', producer});
const step = (eventId, date, at, topicId = `${eventId}-1`) => ({eventId, date, at, topicId, title: eventId});

// The watch questions of the 6 Dec 2026 live analyses (index/today.json, story cards), with the day each was read.
const REAL = [
  ['2026-12-04', 'Will the NSA or CISA publish a specific list of vulnerable encryption standards before the end of December 2026?', '2026-12-31'],
  ['2026-12-04', 'Will Brian Greene or other Columbia University mathematicians confirm or dispute the Riemann Hypothesis proof in the coming weeks?', null],
  ['2026-12-05', "Will the ICC Trial Chamber rule on the defence's fitness-for-trial challenge before the next evidentiary hearing?", null],
  ['2026-12-05', "Will the Philippine Senate reach a verdict in Sara Duterte's impeachment trial before the end of the year?", '2026-12-31'],
  ['2026-12-06', "Will Estonia's government publish specific conditions under which the land border with Russia would reopen before the six-month term ends?", null],
  ['2026-12-06', 'Will the Kremlin follow through on its promised political and diplomatic countermeasures against Estonia in the coming weeks?', null],
  ['2026-12-06', 'Will Finland or other EU states announce matching border restrictions with Russia following the Estonian closure in December 2026?', '2026-12-31'],
  ['2026-12-06', 'Will Hasan\'s lawyers file any further habeas or clemency petition in the U.S. District Court for the District of Kansas after the December 5 execution?', '2026-12-05'],
  ['2026-12-06', 'Will Congress or the Pentagon announce any review of military execution procedures following the first firing squad execution since 1945?', null],
  ['2026-12-06', 'Will President Herzog formally receive a coalition agreement from Gadi Eisenkot by the December 6 deadline or within the 14-day extension?', '2026-12-06'],
  ['2026-12-06', "Will the Knesset pass the October 7 state commission of inquiry bill in its final readings, and will Netanyahu's Likud vote for or against it?", '2026-10-07'],
  ['2026-11-29', 'Will Saudi Arabia and the Houthis agree to any UN-brokered pause in cross-border strikes before Mohammed bin Salman travels to the G-20 next month?', null],
  ['2026-11-29', 'Will the Yemeni government and Saudi-backed forces hold Aden against the Houthi advance over the next month, and will US air-defence advisers arrive in Saudi Arabia as reported?', null],
  ['2026-12-06', "Will Qatar's Prime Minister secure a scheduled round of direct US-Iran negotiations in Doha before the end of December?", '2026-12-31'],
  ['2026-12-06', "Will the federal judge in Mangione's case impose a sentence of 25 years or less at the December 2026 sentencing hearing?", '2026-12-31'],
  ['2026-12-06', 'Will Mangione or his lawyers file an appeal or post-sentencing motion within 30 days of the sentence being imposed?', null],
  ['2026-12-06', 'Will Commerce Secretary Howard Lutnick face a formal inspector general review or congressional referral over Megaspeed warnings before the end of January 2027?', '2027-01-31'],
  ['2026-12-05', 'Will the Senate Judiciary Committee request records or schedule hearings on the criteria used for the December 2026 clemency batch?', '2026-12-31'],
  ['2026-12-06', 'Will Russia publicly confirm a completed repair timeline for the Kerch Bridge road section before the end of December?', '2026-12-31'],
  ['2026-12-04', "Will the Venezuelan government publish an official count of protesters released under Delcy Rodriguez's pardons in the coming weeks?", null],
];

test('datesIn on the real watch questions: a month, a day, an ISO date or "end of the year"; relative wording is no date', () => {
  for (const [readDay, q, by] of REAL) assert.equal(F.datesIn(q, readDay).sort().pop() ?? null, by, q);
});

test('datedQuestions keeps the text as written and drops a question whose date has passed on the build day', () => {
  const qs = REAL.filter(([d]) => d === '2026-12-06').map(([, q]) => q);
  const on6 = F.datedQuestions(qs, '2026-12-06T04:41:00.000Z', '2026-12-06');
  assert.deepEqual(on6.map((x) => x.by), ['2026-12-31', '2026-12-06', '2026-12-31', '2026-12-31', '2027-01-31', '2026-12-31'], 'Dec 5 and Oct 7 have passed; Dec 6 is the build day');
  assert.ok(on6.every((x) => qs.includes(x.q)));
  assert.deepEqual(F.datedQuestions(qs, '2026-12-06T04:41:00.000Z', '2026-12-07').map((x) => x.by), ['2026-12-31', '2026-12-31', '2026-12-31', '2027-01-31', '2026-12-31']);
  assert.deepEqual(F.datedQuestions(qs, null, '2026-12-06'), [], 'no read, no date to anchor a month');
  assert.deepEqual(F.datedQuestions([], '2026-12-06T04:41:00.000Z', '2026-12-06'), []);
});

test('datesIn: forms, years, and what is not a date', () => {
  const d = (q, readDay = '2026-12-04') => F.datesIn(q, readDay).sort().pop() ?? null;
  assert.equal(d('Will it happen by January?'), '2027-01-31', 'no year: the first such date on or after the read');
  assert.equal(d('Will it happen before June?'), '2027-06-30', 'far enough back to be next year\'s');
  assert.equal(d('Will they meet on 15 December?'), '2026-12-15');
  assert.equal(d('Will they meet on Dec. 15, 2027?'), '2027-12-15');
  assert.equal(d('Will they meet on 2027-02-03?'), '2027-02-03');
  assert.equal(d('Will it hold until the end of 2027?'), '2027-12-31');
  assert.equal(d('Will it hold until the end of this year?'), '2026-12-31');
  assert.equal(d('Will talks resume between March 3 and April 30, 2027?'), '2027-04-30', 'several dates: the latest');
  for (const q of ['Will it happen next month?', 'Will it happen in the coming weeks?', 'Will the Mayor resign?', 'Will he return to Mar-a-Lago?', 'Will the 63 pardons stand?', 'Will they march on the capital in may?', 'Will it pass on February 30?']) assert.equal(d(q), null, q);
});

test('readOf: with every id in the note, a step it lacks counts only when archived on or after the read\'s day', () => {
  const refs = new Map([['late', {day: '2026-12-05', index: 3}], ['old', {day: '2026-11-01', index: 0}]]);
  const read = {generatedAt: '2026-12-04T04:42:00.000Z', entryTopicIds: ['a-1', 'b-1']};
  // `late` has a record date before the read (its source was published then) but was archived the day after: not covered
  const steps = [step('old', '2026-11-01', '2026-11-01T10:00:00.000Z'), step('a', '2026-12-02', '2026-12-02T10:00:00.000Z'), step('b', '2026-12-03', '2026-12-03T13:00:00.000Z'), step('late', '2026-12-03', '2026-12-03T22:46:00.000Z')];
  assert.deepEqual(F.readOf(read, steps, refs, '2026-12-06T04:40:00.000Z'), {at: read.generatedAt, stepsSince: 1, behind: true});
  assert.deepEqual(F.readOf(read, steps, refs, '2026-12-05T04:40:00.000Z'), {at: read.generatedAt, stepsSince: 1, behind: false}, 'a run on the step\'s archive day may have come before it');
  assert.deepEqual(F.readOf(read, steps.slice(0, 3), refs, '2026-12-06T04:40:00.000Z'), {at: read.generatedAt, stepsSince: 0, behind: false});
  assert.equal(F.readOf(null, steps, refs, '2026-12-06T04:40:00.000Z'), null);
  assert.equal(F.readOf({riskScore: 5}, steps, refs, null), null, 'an analysis with no time is no read');
});

test('readOf: without the ids (none, or exactly the old cap of 50) a step counts when its time is after the read; behind looks at the earliest such step', () => {
  const refs = new Map([['s1', {day: '2026-12-05', index: 0}], ['s2', {day: '2026-12-06', index: 0}]]);
  const steps = [step('s0', '2026-12-03', '2026-12-03T10:00:00.000Z'), step('s1', '2026-12-05', '2026-12-05T17:00:00.000Z'), step('s2', '2026-12-06', '2026-12-06T09:00:00.000Z')];
  const legacy = {generatedAt: '2026-12-04T04:41:00.000Z'};
  // the 6 Dec run saw s1 (archived Dec 5) and did not re-read the story; s2 came after that run, which does not hide it
  assert.deepEqual(F.readOf(legacy, steps, refs, '2026-12-06T04:42:00.000Z'), {at: legacy.generatedAt, stepsSince: 2, behind: true});
  const capped = {generatedAt: legacy.generatedAt, entryTopicIds: Array.from({length: 50}, (_, i) => `x-${i}`)};
  assert.equal(F.readOf(capped, steps, refs, '2026-12-06T04:42:00.000Z').stepsSince, 2);
  const duterte = {generatedAt: '2026-12-05T04:40:56.377Z'}; // newest step 02:27 the same morning: covered
  assert.deepEqual(F.readOf(duterte, [step('d', '2026-12-05', '2026-12-05T02:27:54.000Z')], new Map(), '2026-12-06T04:42:00.000Z'), {at: duterte.generatedAt, stepsSince: 0, behind: false});
});

test('moveOf: the last score change between consecutive reads, its change note when one describes the same move, tiers and recent', () => {
  const r = (at, score) => ({at, score});
  const reads = [r('2026-12-01T04:40:00.000Z', 62), r('2026-12-03T04:40:00.000Z', 62), r('2026-12-05T04:40:00.000Z', 80), r('2026-12-06T04:40:00.000Z', 80)];
  const id = 'thread-x';
  const notes = [driftNote(id, '2026-12-05T05:30:00.000Z', '2026-12-05', 62, 80, {triggerEvent: {topicId: 't', threadId: id, title: 'The event', date: '2026-12-04'}}),
    driftNote(id, '2026-12-06T05:30:00.000Z', '2026-12-06', 80, 80, {whyChanged: 'reworded headline'})];
  assert.deepEqual(F.moveOf(reads, notes, '2026-12-06'), {from: 62, to: 80, on: '2026-12-05', tierFrom: 'elevated', tierTo: 'high', recent: true,
    note: {why: 'why 62 to 80', noSingleDriver: false, otherWay: false, event: {title: 'The event', date: '2026-12-04'}}});
  assert.equal(F.moveOf(reads, notes, '2026-12-11').recent, true, 'the build day and the 6 before');
  assert.equal(F.moveOf(reads, notes, '2026-12-12').recent, false);
  assert.equal(F.moveOf(reads, [], '2026-12-06').note, null, 'no change note for this move');
  assert.equal(F.moveOf(reads, [driftNote(id, '2026-11-20T05:30:00.000Z', '2026-11-20', 62, 80)], '2026-12-06').note, null, 'an older note of the same numbers describes another move');
  const nsd = F.moveOf(reads, [driftNote(id, '2026-12-05T05:30:00.000Z', '2026-12-05', 62, 80, {noSingleDriver: true})], '2026-12-06').note;
  assert.deepEqual(nsd, {why: 'why 62 to 80', noSingleDriver: true, otherWay: false, event: null});
  assert.equal(F.moveOf([r('2026-12-01T04:40:00.000Z', 70), r('2026-12-02T04:40:00.000Z', 70)], [], '2026-12-06'), null, 'never moved');
  assert.equal(F.moveOf(undefined, [], '2026-12-06'), null);
});

test('moveOf: uses the matched step record date (publish day) over the drift note archive date', () => {
  const reads = [{at: '2026-12-11T04:40:00.000Z', score: 68}, {at: '2026-12-12T04:40:00.000Z', score: 80}];
  const id = 'thread-ceasefire';
  const notes = [driftNote(id, '2026-12-12T05:30:00.000Z', '2026-12-12', 68, 80, {
    triggerEvent: {topicId: 'ceasefire-1', threadId: id, title: 'Ceasefire proposal backed', date: '2026-12-12'},
  })];
  const steps = [{eventId: 'e1', date: '2026-12-10', at: '2026-12-10T18:00:00.000Z', topicId: 'ceasefire-1', title: 'Ceasefire proposal backed'}];
  assert.deepEqual(F.moveOf(reads, notes, '2026-12-14', steps).note.event, {title: 'Ceasefire proposal backed', date: '2026-12-10'});
  // falls back to title match when topicId is absent, and to note.date when no step matches
  const noIdNote = [driftNote(id, '2026-12-12T05:30:00.000Z', '2026-12-12', 68, 80, {
    triggerEvent: {threadId: id, title: 'Ceasefire proposal backed', date: '2026-12-12'},
  })];
  assert.equal(F.moveOf(reads, noIdNote, '2026-12-14', steps).note.event.date, '2026-12-10');
  assert.equal(F.moveOf(reads, notes, '2026-12-14', []).note.event.date, '2026-12-12');
});

test('moveOf: a note whose moved axes all went against the score names no cause of this move (otherWay): no event, the note kept as written', () => {
  // live 6 Dec: DR Congo Ebola, score 92 -> 88 while the political axis rose 45 -> 55 on a rising death toll
  const reads = [{at: '2026-11-29T04:40:00.000Z', score: 92}, {at: '2026-11-30T04:40:00.000Z', score: 88}];
  const id = 'thread-x';
  const ev = {triggerEvent: {topicId: 't', threadId: id, title: 'Death toll rises', date: '2026-11-30'}};
  const axes = (dims) => ({...ev, changeDimensions: Object.fromEntries(Object.entries(dims).map(([k, [f, t]]) => [k, {from: f, to: t, delta: t - f}]))});
  const noteOf = (extra) => F.moveOf(reads, [driftNote(id, '2026-11-30T05:30:00.000Z', '2026-11-30', 92, 88, extra)], '2026-12-06').note;
  assert.deepEqual(noteOf(axes({political: [45, 55]})), {why: 'why 92 to 88', noSingleDriver: false, otherWay: true, event: null});
  assert.deepEqual(noteOf(axes({political: [55, 45], social: [60, 50]})), {why: 'why 92 to 88', noSingleDriver: false, otherWay: false, event: {title: 'Death toll rises', date: '2026-11-30'}}, 'axes the same way as the score');
  assert.equal(noteOf(ev).otherWay, false, 'no changeDimensions');
  assert.equal(noteOf(axes({political: [50, 50]})).otherWay, false, 'a zero delta is no direction');
  assert.deepEqual(noteOf({...axes({political: [45, 55]}), noSingleDriver: true, triggerEvent: undefined}), {why: 'why 92 to 88', noSingleDriver: true, otherWay: false, event: null}, 'no cause named: never otherWay');
  assert.deepEqual(noteOf(axes({political: [45, 55], social: [50, 60]})), {why: 'why 92 to 88', noSingleDriver: false, otherWay: true, event: null}, 'every moved axis against the score');
  assert.deepEqual(noteOf(axes({political: [55, 45], security: [40, 50]})), {why: 'why 92 to 88', noSingleDriver: false, otherWay: false, event: {title: 'Death toll rises', date: '2026-11-30'}},
    'mixed axes: the cause can be that of the axis that went with the score (live: migrant deaths 72 -> 85, political -8, humanitarian +13)');
});

test('readHistoryBy: the reads of the thread that wrote the newest analysis (merged ids resolved), history copies only on days without an analysis', () => {
  const aliases = new Map([['thread-old', 'thread-s'], ['thread-sib', 'thread-s']]);
  const notes = [
    historyNote('thread-old', '2026-10-01T04:40:00.000Z', 70), historyNote('thread-old', '2026-10-02T04:40:00.000Z', 99),
    analysisNote('thread-old', '2026-10-02T04:40:01.000Z', 75), analysisNote('thread-old', '2026-12-05T04:40:00.000Z', 80),
    analysisNote('thread-sib', '2026-11-01T04:40:00.000Z', 20), // a sibling's read: not interleaved
    analysisNote('thread-old', '2026-12-06T04:40:00.000Z', 'n/a'), // no score: no read in the history (and the analysis is still the newest)
    analysisNote('thread-t', '2026-12-06T04:40:00.000Z', 50),
  ];
  const h = F.readHistoryBy(notes, aliases);
  assert.deepEqual(h.get('thread-s'), [{at: '2026-10-01T04:40:00.000Z', score: 70}, {at: '2026-10-02T04:40:01.000Z', score: 75}, {at: '2026-12-05T04:40:00.000Z', score: 80}]);
  assert.deepEqual(h.get('thread-t'), [{at: '2026-12-06T04:40:00.000Z', score: 50}]);
  assert.equal(h.has('thread-sib'), false);
});

test('orderOf: high and elevated first (recent move, level, newest step, score, id), the lead to the front, a behind story never first; then the rest by level', () => {
  const card = (tier, riskScore, recent, read = {at: 'x', stepsSince: 0, behind: false}) => ({tier, riskScore, move: recent === null ? null : {recent}, read});
  const cards = {
    behind: card('high', 90, true, {at: 'x', stepsSince: 4, behind: true}), lead: card('high', 80, true), ele: card('elevated', 70, true),
    old: card('high', 95, false), unread: card('high', 85, null, null), mod: card('moderate', 30, true), low: card('low', 10, null), none: card(null, null, null, null), none2: card(null, null, null, null),
  };
  const at = {behind: '2026-12-06T10:00:00Z', lead: '2026-12-05T10:00:00Z', ele: '2026-12-06T11:00:00Z', old: '2026-12-06T12:00:00Z', unread: '2026-12-06T12:00:00Z', mod: '2026-12-01T00:00:00Z', low: '2026-12-06T00:00:00Z', none: null, none2: '2026-12-02T00:00:00Z'};
  assert.deepEqual(F.orderOf(cards, (id) => at[id]), {leadId: 'lead', order: ['lead', 'behind', 'ele', 'old', 'unread', 'mod', 'low', 'none2', 'none']});
  assert.deepEqual(F.orderOf({behind: cards.behind, unread: cards.unread, mod: cards.mod}, (id) => at[id]), {leadId: null, order: ['behind', 'unread', 'mod']});
  assert.deepEqual(F.orderOf({}, () => null), {leadId: null, order: []});
});

test('buildViews: index/today.json carries the stamps and the order, satisfies the schema, and no other view carries them', () => {
  const D0 = '2026-10-22';
  const D1 = '2026-10-23';
  const e = (n, threadId, at) => ({topicId: `Topic ${n}-${n}`, threadId, title: `Title ${n}`, category: 'conflict', regions: ['France'], iso3: ['FRA'], actors: [], event_type: 'unrest',
    sources: [{source: 'x.com', title: 't', url: `https://x.com/n${n}`}], archivedAt: at, generationId: 'g', ai: {}});
  const days = [{day: D1, lines: inbox.inboxLines([e(1, 'thread-a', `${D1}T04:00:01.000Z`), e(2, 'thread-b', `${D1}T04:00:02.000Z`)], {batch: `${D1}T04:00:00.000Z`})}];
  const notes = [
    analysisNote('thread-a', '2026-10-19T04:40:00.000Z', 60, {entryTopicIds: ['A first-1']}),
    analysisNote('thread-a', '2026-10-21T04:40:00.000Z', 78, {entryTopicIds: ['A first-1', 'A second-1'], watchQuestions: ['Will Paris and Berlin agree before the end of October?', 'Will it last in the coming weeks?']}),
    driftNote('thread-a', '2026-10-21T05:30:00.000Z', '2026-10-21', 60, 78),
    analysisNote('thread-c', '2026-10-17T04:40:00.000Z', 55, {entryTopicIds: ['C first-1']}), // thread-c merged into thread-b
  ];
  const facts = [...X.golden(), X.entry('thread-a', `${D1}T03:00:00.000Z`, 'Title 1', {id: 'p1'}), X.entry('thread-b', `${D1}T03:00:00.000Z`, 'Title 2', {id: 'p2'})];
  // the inbox entries' eventIds are url-based: give the facts the same ids so the view places them
  const R = require('../../../shared/src/record');
  const idOf = (n) => R.entryIdentity({sources: e(n).sources, date: D1, title: `Title ${n}`}).eventId;
  const placed = facts.map((f) => (f.eventId === 'p1' ? {...f, eventId: idOf(1)} : f.eventId === 'p2' ? {...f, eventId: idOf(2)} : f));
  const v = buildViews(placed, {today: D1, builtAt: `${D1}T04:35:00.000Z`, runId: 'r', factsManifestDays: 1, notes, todayDays: days});
  const t = v.indexes['today.json'];
  assert.equal(validate(t), true, JSON.stringify(validate.errors));
  const a = t.stories['thread-a'];
  assert.deepEqual(a.read, {at: '2026-10-21T04:40:00.000Z', stepsSince: 1, behind: false}, 'Title 1 came after the read');
  assert.deepEqual(a.move, {from: 60, to: 78, on: '2026-10-21', tierFrom: 'elevated', tierTo: 'high', recent: true, note: {why: 'why 60 to 78', noSingleDriver: false, otherWay: false, event: null}});
  assert.deepEqual(a.stepDates, ['2026-10-18', '2026-10-20', D1]);
  assert.equal(a.stepDates.length, a.stepDays);
  assert.deepEqual(a.watchDated, [{q: 'Will Paris and Berlin agree before the end of October?', by: '2026-10-31'}]);
  const b = t.stories['thread-b'];
  assert.deepEqual([b.read.stepsSince, b.read.behind, b.move], [2, true, null], 'the merged-in story\'s read covers neither of the survivor\'s steps; a later run (thread-a\'s, 21 Oct) skipped it');
  assert.deepEqual(t.firstScreen, {leadId: 'thread-a', order: ['thread-a', 'thread-b']});
  // the stamps move with the build day: they must not reach a view that is written only when its bytes change
  for (const [key, obj] of writeGroups(v).flat()) {
    if (key === 'index/today.json') continue;
    const text = JSON.stringify(obj);
    for (const field of ['"firstScreen"', '"stepsSince"', '"watchDated"', '"stepDates"']) assert.equal(text.includes(field), false, `${key} carries ${field}`);
  }
});
