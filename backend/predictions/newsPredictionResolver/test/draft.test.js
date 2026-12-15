'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../src/lib');
const { buildPrompt, draftQuestion } = require('../src/draft');
const { run } = require('../src/index');
const { fakeStore, fakeFacts, entryFact, articleFact } = require('./helpers');

const Q = { qid: 'x', threadId: 'tQ', question: 'Country A ratifies the trade treaty', deadline: '2026-11-10', issuedAt: '2026-10-01T05:00:00Z', storyTitle: 'Trade talks', resolutionSource: 'Official Gazette of Country A' };
const ENTRIES = [{ eventId: 'e1', title: 'Country A ratifies the trade treaty in parliament vote', summary: 'Lawmakers voted 200-10 on Tuesday.', date: '2026-11-05', url: 'https://ex.com/a' }];
const FACTS = fakeFacts({ '2026-11-05': [entryFact('tQ', '2026-11-05', { eventId: 'e1', payload: { title: ENTRIES[0].title, summary: ENTRIES[0].summary } })] });
const QB = { ...Q, bundle: { entries: ENTRIES, complete: true } };
const NOW = '2026-11-20T10:30:00.000Z';

test('p never appears in a prompt, even if the object carries it', () => {
  const p = buildPrompt({ ...Q, p: 73, probability: 0.61, scenarioProbability: 0.4 }, ENTRIES, '2026-11-20');
  assert.ok(!/\b73\b/.test(p) && !/0\.61/.test(p) && !/probab/i.test(p.replace(/never guess/gi, '')) );
});

test('quote must occur in the cited entry; otherwise yes becomes needs_human', () => {
  const ok = lib.validateDraft({ verdict: 'yes', quote: 'Lawmakers voted 200-10 on Tuesday.', event_id: 'e1' }, ENTRIES, NOW, Q.deadline);
  assert.equal(ok.verdict, 'yes');
  const bad = lib.validateDraft({ verdict: 'yes', quote: 'The treaty was signed by the president', event_id: 'e1' }, ENTRIES, NOW, Q.deadline);
  assert.equal(bad.verdict, 'needs_human');
  const wrongEntry = lib.validateDraft({ verdict: 'yes', quote: 'Lawmakers voted 200-10 on Tuesday.', event_id: 'nope' }, ENTRIES, NOW, Q.deadline);
  assert.equal(wrongEntry.verdict, 'needs_human');
});

test('NO before deadline + 3 days becomes not_yet; after it, no', () => {
  assert.equal(lib.validateDraft({ verdict: 'no' }, [], '2026-11-12', Q.deadline).verdict, 'not_yet');
  assert.equal(lib.validateDraft({ verdict: 'no' }, [], '2026-11-13', Q.deadline).verdict, 'no');
});

test('void needs a valid reason', () => {
  assert.equal(lib.validateDraft({ verdict: 'void', void_reason: 'event_moot' }, [], NOW, Q.deadline).verdict, 'void');
  assert.equal(lib.validateDraft({ verdict: 'void', void_reason: 'whatever' }, [], NOW, Q.deadline).verdict, 'needs_human');
});

test('yes needs two agreeing passes', async () => {
  let call = 0;
  const yes = { verdict: 'yes', quote: 'Lawmakers voted 200-10 on Tuesday.', event_id: 'e1' };
  const both = await draftQuestion(QB, { now: () => NOW, facts: FACTS, llm: async () => yes });
  assert.equal(both.verdict, 'yes');
  const disagree = await draftQuestion(QB, { now: () => NOW, facts: FACTS, llm: async () => (call++ === 0 ? yes : { verdict: 'not_yet' }) });
  assert.equal(disagree.verdict, 'needs_human');
});

test('an LLM failure becomes needs_human, never a verdict', async () => {
  const d = await draftQuestion(QB, { now: () => NOW, facts: FACTS, llm: async () => { throw new Error('402'); } });
  assert.equal(d.verdict, 'needs_human');
});

test('draft pass: only sampled questions past their deadline, no verdict yet; DRAFT rows are written, never VERDICT', async () => {
  const store = fakeStore();
  await store.putOnce({ PK: 'Q#due', SK: 'SAMPLED', qid: 'due', ...Q, deadline: '2026-11-10' });
  await store.putOnce({ PK: 'Q#future', SK: 'SAMPLED', qid: 'future', ...Q, deadline: '2026-12-31' });
  await store.putOnce({ PK: 'Q#done', SK: 'SAMPLED', qid: 'done', ...Q });
  await store.putOnce({ PK: 'Q#done', SK: 'VERDICT', verdict: 'yes' });
  const deps = { store, now: () => NOW, facts: FACTS, llm: async () => ({ verdict: 'not_yet', why: 'unclear' }), draftModel: 'm' };
  const dry = await run({ action: 'draft', dryRun: true }, deps);
  assert.deepEqual(dry.wouldCheck.map((x) => x.qid), ['due']);
  assert.equal([...store.rows.values()].filter((r) => r.SK.startsWith('DRAFT#')).length, 0);
  const out = await run({ action: 'draft' }, deps);
  assert.deepEqual(out.drafted, [{ qid: 'due', verdict: 'not_yet' }]);
  assert.equal([...store.rows.values()].filter((r) => r.SK.startsWith('VERDICT')).length, 1); // only the pre-existing one
  // not redrafted the next day
  const again = await run({ action: 'draft', dryRun: true }, { ...deps, now: () => '2026-11-21T10:30:00.000Z' });
  assert.equal(again.wouldCheck.length, 0);
});

test('replay writes nothing and returns usage', async () => {
  const store = fakeStore();
  const out = await run({ action: 'replay', items: [QB] }, { store, now: () => NOW, facts: FACTS, llm: async () => ({ verdict: 'not_yet' }), usage: () => ({ llmCalls: 1 }) });
  assert.equal(out.results.length, 1);
  assert.equal(store.rows.size, 0);
  assert.deepEqual(out.usage, { llmCalls: 1 });
});

// ---- auto verdicts (decision 0034) ----
const YES = { verdict: 'yes', quote: 'Lawmakers voted 200-10 on Tuesday.', event_id: 'e1', why: 'w' };
const verdictRows = (store, qid) => [...store.rows.values()].filter((r) => r.PK === `Q#${qid}` && r.SK.startsWith('VERDICT')).sort((a, b) => a.SK.localeCompare(b.SK));
async function sampledStore(deadline = '2026-11-10') {
  const store = fakeStore();
  await store.putOnce({ PK: 'Q#due', SK: 'SAMPLED', qid: 'due', ...Q, deadline });
  return store;
}

test('draft pass writes the verdict at once: confirmedBy resolver, draftSk, evidence', async () => {
  const store = await sampledStore();
  const out = await run({ action: 'draft' }, { store, now: () => NOW, facts: FACTS, llm: async () => YES, draftModel: 'm' });
  assert.deepEqual(out.settled, [{ qid: 'due', verdict: 'yes' }]);
  const [v] = verdictRows(store, 'due');
  const draft = [...store.rows.values()].find((r) => r.SK.startsWith('DRAFT#'));
  assert.equal(v.SK, 'VERDICT');
  assert.equal(v.verdict, 'yes');
  assert.equal(v.confirmedBy, 'resolver');
  assert.equal(v.draftSk, draft.SK);
  assert.deepEqual(v.evidence, { eventId: 'e1', quote: 'Lawmakers voted 200-10 on Tuesday.', date: '2026-11-05' });
  assert.equal(v.p, undefined);
  // settled questions are not drafted again
  assert.equal((await run({ action: 'draft', dryRun: true }, { store, now: () => '2026-11-30T10:30:00.000Z' })).wouldCheck.length, 0);
});

test('void draft becomes a void verdict with its reason; a NO draft has no quote', async () => {
  const store = await sampledStore();
  await run({ action: 'draft' }, { store, now: () => NOW, facts: FACTS, llm: async () => ({ verdict: 'void', void_reason: 'event_moot' }), draftModel: 'm' });
  const [v] = verdictRows(store, 'due');
  assert.equal(v.verdict, 'void'); assert.equal(v.voidReason, 'event_moot'); assert.equal(v.evidence, null);
  const s2 = await sampledStore();
  await run({ action: 'draft' }, { store: s2, now: () => NOW, facts: FACTS, llm: async () => ({ verdict: 'no' }), draftModel: 'm' });
  assert.equal(verdictRows(s2, 'due')[0].verdict, 'no');
});

test('unclear drafts stay open, are re-drafted after 5 days, and the third makes a void', async () => {
  const store = await sampledStore();
  const unclear = async () => ({ verdict: 'not_yet', why: 'unclear' });
  const at = (iso) => ({ store, now: () => iso, facts: FACTS, llm: unclear, draftModel: 'm' });
  await run({ action: 'draft' }, at('2026-11-20T10:30:00.000Z'));
  assert.equal(verdictRows(store, 'due').length, 0);
  // not re-drafted before the threshold, drafted again on day 5
  assert.equal((await run({ action: 'draft', dryRun: true }, at('2026-11-24T10:30:00.000Z'))).wouldCheck.length, 0);
  assert.equal((await run({ action: 'draft', dryRun: true }, at('2026-11-25T10:30:00.000Z'))).wouldCheck.length, 1);
  await run({ action: 'draft' }, at('2026-11-25T10:30:00.000Z'));
  assert.equal(verdictRows(store, 'due').length, 0); // two unclear drafts: still open
  const out = await run({ action: 'draft' }, at('2026-11-30T10:30:00.000Z'));
  assert.deepEqual(out.settled, [{ qid: 'due', verdict: 'void' }]);
  const [v] = verdictRows(store, 'due');
  assert.equal(v.voidReason, 'unclear after 3 drafts');
  assert.equal(v.confirmedBy, 'resolver');
  assert.equal([...store.rows.values()].filter((r) => r.SK.startsWith('DRAFT#')).length, 3);
});

test('LLM outages never count toward voiding a question', async () => {
  const store = await sampledStore();
  const failing = async () => { throw new Error('502 upstream'); };
  const at = (iso) => ({ store, now: () => iso, facts: FACTS, llm: failing, draftModel: 'm' });
  await run({ action: 'draft' }, at('2026-11-20T10:30:00.000Z'));
  await run({ action: 'draft' }, at('2026-11-25T10:30:00.000Z'));
  const out = await run({ action: 'draft' }, at('2026-11-30T10:30:00.000Z'));
  assert.equal(out.settled.length, 0);
  assert.equal(verdictRows(store, 'due').length, 0);
  assert.equal([...store.rows.values()].filter((r) => r.SK.startsWith('DRAFT#') && /^llm error/.test(r.note)).length, 3);
});

test('tick settles a draft that is already waiting, without calling the LLM, and is idempotent', async () => {
  const store = await sampledStore();
  await store.putOnce({ PK: 'Q#due', SK: 'DRAFT#2026-11-16T10:30:00.000Z', qid: 'due', verdict: 'no', why: 'w' });
  const deps = { store, now: () => '2026-11-21T10:30:00.000Z', llm: async () => { throw new Error('no llm'); } };
  const dry = await run({ action: 'tick', dryRun: true }, deps);
  assert.deepEqual(dry.wouldSettle, [{ qid: 'due', verdict: 'no' }]);
  assert.equal(verdictRows(store, 'due').length, 0);
  const out = await run({ action: 'tick' }, deps);
  assert.deepEqual(out.settled, [{ qid: 'due', verdict: 'no' }]);
  assert.equal(verdictRows(store, 'due')[0].draftSk, 'DRAFT#2026-11-16T10:30:00.000Z');
  assert.equal((await run({ action: 'tick' }, deps)).settled.length, 0);
});

test('a verdict that already exists is never overwritten by the settle pass (put-once rejection)', async () => {
  const store = await sampledStore();
  await store.putOnce({ PK: 'Q#due', SK: 'DRAFT#2026-11-16T10:30:00.000Z', qid: 'due', verdict: 'no' });
  const realGroups = store.listQuestionRows;
  // the verdict lands between the scan and the write
  store.listQuestionRows = async () => { const rows = await realGroups(); await store.putOnce({ PK: 'Q#due', SK: 'VERDICT', verdict: 'yes', confirmedBy: 'operator' }); return rows; };
  const out = await run({ action: 'tick' }, { store, now: () => '2026-11-21T10:30:00.000Z' });
  assert.deepEqual(out.settled, []);
  assert.equal(out.errors.length, 0);
  assert.equal(verdictRows(store, 'due')[0].verdict, 'yes');
});

test('correct appends VERDICT#2 after the auto verdict, then VERDICT#3, with reason and operator', async () => {
  const store = await sampledStore();
  const deps = { store, now: () => NOW };
  await store.putOnce({ PK: 'Q#due', SK: 'VERDICT', qid: 'due', verdict: 'yes', confirmedBy: 'resolver' });
  const a = await run({ action: 'correct', qid: 'due', verdict: 'no', reason: 'quote was about another treaty' }, deps);
  assert.deepEqual(a.corrected, { qid: 'due', sk: 'VERDICT#2', verdict: 'no' });
  const b = await run({ action: 'correct', qid: 'due', verdict: 'void', reason: 'criterion ambiguous' }, deps);
  assert.equal(b.corrected.sk, 'VERDICT#3');
  const rows = verdictRows(store, 'due');
  assert.deepEqual(rows.map((r) => r.SK), ['VERDICT', 'VERDICT#2', 'VERDICT#3']);
  assert.equal(rows[1].confirmedBy, 'operator'); assert.equal(rows[1].reason, 'quote was about another treaty'); assert.equal(rows[1].decidedAt, NOW);
  assert.equal(rows[2].voidReason, 'criterion ambiguous'); assert.equal(rows[2].evidence, null);
  assert.equal(rows[0].verdict, 'yes'); // the original is untouched
});

test('correct on a question with no verdict writes VERDICT#1; bad input and unknown qid write nothing', async () => {
  const store = await sampledStore();
  const deps = { store, now: () => NOW };
  const ok = await run({ action: 'correct', qid: 'due', verdict: 'yes', reason: 'found it', evidence: { url: 'https://ex.com/a', quote: 'qq' } }, deps);
  assert.equal(ok.corrected.sk, 'VERDICT#1');
  assert.deepEqual(verdictRows(store, 'due')[0].evidence, { url: 'https://ex.com/a', quote: 'qq' });
  for (const ev of [{ qid: 'due', verdict: 'maybe', reason: 'x' }, { qid: 'due', verdict: 'no', reason: ' ' }, { qid: 'nope', verdict: 'no', reason: 'x' }]) {
    const r = await run({ action: 'correct', ...ev }, deps);
    assert.equal(r.corrected, undefined); assert.equal(r.errors.length, 1);
  }
  assert.equal(verdictRows(store, 'due').length, 1);
});

test('correct handles a put-once rejection (a racing writer took the number)', async () => {
  const store = await sampledStore();
  const real = store.queryPK;
  store.queryPK = async (pk) => { const rows = await real(pk); await store.putOnce({ PK: pk, SK: 'VERDICT#1', verdict: 'no' }); return rows; };
  const r = await run({ action: 'correct', qid: 'due', verdict: 'yes', reason: 'x' }, { store, now: () => NOW });
  assert.equal(r.corrected, undefined);
  assert.match(r.errors[0], /written by someone else/);
  assert.equal(verdictRows(store, 'due')[0].verdict, 'no');
});

// ---- own-entry judge rules (operator decision 2026-10-22) ----
test('a quote under 12 characters is rejected even when it is in the entry', () => {
  const short = lib.validateDraft({ verdict: 'yes', quote: 'voted 200-10', event_id: 'e1' }, ENTRIES, NOW, Q.deadline); // 12 chars
  assert.equal(short.verdict, 'yes');
  assert.equal(lib.validateDraft({ verdict: 'yes', quote: 'voted 200-1', event_id: 'e1' }, ENTRIES, NOW, Q.deadline).verdict, 'needs_human'); // 11 chars
});

test('no is allowed only after due + 3 days and only on a complete bundle; it carries not_reported_by_due', () => {
  assert.equal(lib.validateDraft({ verdict: 'no' }, ENTRIES, '2026-11-12', Q.deadline).verdict, 'not_yet');
  const incomplete = lib.validateDraft({ verdict: 'no' }, ENTRIES, '2026-11-13', Q.deadline, { complete: false });
  assert.equal(incomplete.verdict, 'not_yet');
  const ok = lib.validateDraft({ verdict: 'no' }, ENTRIES, '2026-11-13', Q.deadline, { complete: true });
  assert.deepEqual([ok.verdict, ok.reason], ['no', 'not_reported_by_due']);
});

test('an empty bundle (no entry since the draw, no matching article): not_yet before grace (no model call), a rule-made no with the reason after grace', async () => {
  const boom = async () => { throw new Error('the model must not be called'); };
  const empty = { ...Q, bundle: { entries: [], complete: true } };
  const early = await draftQuestion(empty, { now: () => '2026-11-12T10:30:00.000Z', llm: boom });
  assert.equal(early.verdict, 'not_yet');
  const late = await draftQuestion(empty, { now: () => '2026-11-13T10:30:00.000Z', llm: boom });
  assert.deepEqual([late.verdict, late.reason, late.model], ['no', 'not_reported_by_due', 'rule:no_entry_no_article']);
  const unsure = await draftQuestion({ ...Q, bundle: { entries: [], complete: false } }, { now: () => '2026-11-13T10:30:00.000Z', llm: boom });
  assert.equal(unsure.verdict, 'not_yet'); // a story we cannot identify is never a no
});

test('a no verdict row records reason not_reported_by_due and decidedBy the model that said it', async () => {
  const store = await sampledStore();
  await run({ action: 'draft' }, { store, now: () => NOW, facts: FACTS, llm: async () => ({ verdict: 'no', why: 'nothing about it' }), draftModel: 'm' });
  const [v] = verdictRows(store, 'due');
  assert.deepEqual([v.verdict, v.reason, v.decidedBy], ['no', 'not_reported_by_due', 'm']);
});

test('after grace with no entry since the draw and no matching article the pass writes a no (reason not_reported_by_due) without a model', async () => {
  const store = await sampledStore();
  // the story's only entry was published an hour before the draw (05:00 UTC); an article of another subject shares no words with the question
  const files = { '2026-10-01': [entryFact('tQ', '2026-10-01', { at: '2026-10-01T04:00:00.000Z' })], '2026-10-20': [articleFact('other', '2026-10-20T09:00:00.000Z', 'Markets close mixed in quiet trading')] };
  const out = await run({ action: 'draft' }, { store, now: () => NOW, facts: fakeFacts(files), llm: async () => { throw new Error('no llm'); }, draftModel: 'm' });
  assert.deepEqual(out.settled, [{ qid: 'due', verdict: 'no' }]);
  const [v] = verdictRows(store, 'due');
  assert.deepEqual([v.reason, v.decidedBy, v.evidence.quote], ['not_reported_by_due', 'rule:no_entry_no_article', null]);
  const draft = [...store.rows.values()].find((r) => r.SK.startsWith('DRAFT#'));
  assert.deepEqual([draft.nEntries, draft.nPicked], [0, 0]);
});

// ---- decision 0069: the draw day by time, the articles of all feeds, "already true at the draw" ----
const TREATY = (id, at) => articleFact(id, at, 'Country A ratifies the trade treaty after late-night vote', 'Parliament of Country A approved the trade treaty by 200 votes to 10.');
const judged = async (files, llm, today = NOW) => {
  const store = await sampledStore();
  const prompts = [];
  const out = await run({ action: 'draft' }, { store, now: () => today, facts: fakeFacts(files), llm: async (p) => { prompts.push(p); return llm(p); }, draftModel: 'judge-model' });
  return { out, prompts, store, v: verdictRows(store, 'due')[0], draft: [...store.rows.values()].find((r) => r.SK.startsWith('DRAFT#')) };
};

test('an entry of the story published on the draw day after the draw time is judged, not passed over by the rule', async () => {
  const files = { '2026-10-01': [entryFact('tQ', '2026-10-01', { eventId: 'sameDay', at: '2026-10-01T09:00:00.000Z', payload: { title: 'Country A ratifies the trade treaty hours after the forecast', summary: '' } })] };
  const r = await judged(files, async () => ({ verdict: 'yes', quote: 'Country A ratifies the trade treaty', event_id: 'sameDay' }));
  assert.equal(r.prompts.length, 2);
  assert.deepEqual([r.v.verdict, r.v.decidedBy, r.v.evidence.eventId], ['yes', 'judge-model', 'sameDay']);
});

test('no entry of the story, but an article of another feed reports the event: the judge is called and its yes is the verdict, with the article\'s address', async () => {
  const r = await judged({ '2026-11-04': [TREATY('feed1', '2026-11-04T07:30:00.000Z')] }, async () => ({ verdict: 'yes', quote: 'approved the trade treaty by 200 votes to 10', event_id: 'feed1' }));
  assert.equal(r.prompts.length, 2); // a yes still needs two agreeing passes
  assert.match(r.prompts[0], /\[feed1\] Country A ratifies the trade treaty after late-night vote \(2026-11-04\) \[feed article\]\nParliament of Country A approved/);
  assert.deepEqual(r.v.evidence, { eventId: 'feed1', quote: 'approved the trade treaty by 200 votes to 10', date: '2026-11-04', url: 'https://feed.example/feed1' });
  assert.deepEqual([r.v.verdict, r.v.decidedBy, r.draft.nEntries, r.draft.nPicked], ['yes', 'judge-model', 1, 1]);
});

test('a matching article that does not report the event: the no is the judge\'s, never the rule\'s', async () => {
  const files = { '2026-11-04': [articleFact('talks', '2026-11-04T07:30:00.000Z', 'Country A delays the vote on the trade treaty', 'Lawmakers in Country A postponed the treaty vote.')] };
  const r = await judged(files, async () => ({ verdict: 'no', why: 'the vote was delayed' }));
  assert.equal(r.prompts.length, 1);
  assert.deepEqual([r.v.verdict, r.v.decidedBy, r.v.reason], ['no', 'judge-model', 'not_reported_by_due']);
});

test('an article from before the draw is shown as "before issue": it cannot carry a yes', async () => {
  const files = { '2026-09-30': [TREATY('old', '2026-09-30T18:00:00.000Z')] };
  const r = await judged(files, async () => ({ verdict: 'yes', quote: 'approved the trade treaty by 200 votes to 10', event_id: 'old' }));
  assert.match(r.prompts[0], /\(2026-09-30\) \[feed article\] \[before issue\]/);
  assert.equal(r.v, undefined);
  assert.deepEqual([r.draft.verdict, r.draft.note], ['needs_human', 'yes cites an item written before the draw']);
  assert.equal(r.prompts.length, 1); // not a yes: no second pass
});

test('already true at the draw: void criterion_met_at_issue needs a quote found in a cited item and a second pass that agrees', async () => {
  const files = { '2026-09-30': [TREATY('old', '2026-09-30T18:00:00.000Z')] };
  const met = { verdict: 'void', void_reason: 'criterion_met_at_issue', quote: 'approved the trade treaty by 200 votes to 10', event_id: 'old', why: 'ratified before the forecast' };
  const ok = await judged(files, async () => met);
  assert.equal(ok.prompts.length, 2);
  assert.deepEqual([ok.v.verdict, ok.v.voidReason, ok.v.evidence, ok.v.decidedBy], ['void', 'criterion_met_at_issue', null, 'judge-model']);
  assert.deepEqual([ok.draft.quote, ok.draft.eventId], [met.quote, 'old']); // the quote stays on the draft row

  let n = 0;
  const split = await judged(files, async () => (n++ === 0 ? met : { verdict: 'no' }));
  assert.equal(split.v, undefined);
  assert.deepEqual([split.draft.verdict, split.draft.note], ['needs_human', 'second pass did not confirm criterion_met_at_issue']);

  const bare = await judged(files, async () => ({ verdict: 'void', void_reason: 'criterion_met_at_issue', why: 'I remember it was ratified' }));
  assert.equal(bare.prompts.length, 1);
  assert.deepEqual([bare.draft.verdict, bare.draft.note], ['needs_human', 'criterion_met_at_issue without a quote found in a cited entry']);
});

test('validateDraft: the other void reasons need no quote; a yes and a void never confirm each other', () => {
  const before = [{ eventId: 'old', title: 'Country A ratifies the trade treaty', summary: '', before: true, picked: true }];
  assert.deepEqual(lib.validateDraft({ verdict: 'void', void_reason: 'event_moot' }, before, NOW, Q.deadline), { verdict: 'void', voidReason: 'event_moot', why: '' });
  const yes = { verdict: 'yes', quote: 'q', eventId: 'e1', why: '' };
  const met = { verdict: 'void', voidReason: 'criterion_met_at_issue', quote: 'q', eventId: 'e1', why: '' };
  assert.equal(lib.combinePasses(yes, met).note, 'second pass did not confirm yes');
  assert.equal(lib.combinePasses(met, yes).note, 'second pass did not confirm criterion_met_at_issue');
  assert.equal(lib.combinePasses(met, { ...met, voidReason: 'event_moot' }).verdict, 'needs_human');
  assert.equal(lib.combinePasses(met, null).verdict, 'needs_human');
  assert.deepEqual(lib.combinePasses(met, met).pass2, { eventId: 'e1', quote: 'q' });
  assert.equal(lib.combinePasses({ verdict: 'void', voidReason: 'event_moot' }, null).verdict, 'void'); // no quote to confirm: one pass
});

test('prompt: the issue time, the marks of an item, the date rule', () => {
  const items = [
    { eventId: 'own', title: 'Own entry', summary: 's', date: '2026-10-02' },
    { eventId: 'feed', title: 'Feed article', summary: 's', date: '2026-10-02', picked: true },
    { eventId: 'old', title: 'Old article', summary: 's', date: '2026-09-30', picked: true, before: true },
  ];
  const p = buildPrompt(Q, items, '2026-11-20');
  assert.match(p, /Issued at: 2026-10-01T05:00:00Z \(UTC\)\. Deadline: 2026-11-10\./);
  assert.match(p, /\[own\] Own entry \(2026-10-02\)\ns/);
  assert.match(p, /\[feed\] Feed article \(2026-10-02\) \[feed article\]\ns/);
  assert.match(p, /\[old\] Old article \(2026-09-30\) \[feed article\] \[before issue\]\ns/);
  assert.match(p, /"Early" in a year means January to April, "mid" May to August, "late" September to December\. A period or a deadline includes its first and its last day\./);
  assert.match(p, /marked "before issue" was published before the forecast was issued\. It can never support "yes"/);
  assert.match(p, /use one only when it is about the same event, the same actor and the same place as the question/);
});

test('before grace the same question stays open', async () => {
  const store = await sampledStore('2026-11-19'); // due 11-19, grace ends 11-22; NOW is 11-20
  const out = await run({ action: 'draft' }, { store, now: () => NOW, facts: fakeFacts({}), llm: async () => { throw new Error('no llm'); }, draftModel: 'm' });
  assert.equal(out.settled.length, 0);
  assert.equal(out.drafted.length, 0); // not a candidate: its story has not moved and it is not past due + 3
});

// ---- a `no` needs every page of the bundle (review of 2026-12-15) ----
// A busy story: 13 feed articles since the draw match the question better than the one that reports the event, so that one is the 14th.
const TALKS = (i) => articleFact(`talk${String(i).padStart(2, '0')}`, `2026-10-${String(10 + i).padStart(2, '0')}T09:00:00.000Z`, `Country A trade treaty talks: round ${i}`, 'Negotiators met again; no vote was held.');
const CONFIRM = articleFact('confirm', '2026-11-05T09:00:00.000Z', 'Parliament approves the trade treaty', 'Lawmakers voted 200-10 on Tuesday.'); // other words than the question's: a weaker match
const QUIET = Array.from({ length: 40 }, (_, i) => articleFact(`quiet${i}`, '2026-10-05T09:00:00.000Z', `Markets close mixed in quiet session number${i}`));
const BUSY = { '2026-10-05': QUIET, '2026-10-10': Array.from({ length: 13 }, (_, i) => TALKS(i)), '2026-11-05': [CONFIRM] };
const CONFIRM_YES = { verdict: 'yes', quote: 'Lawmakers voted 200-10 on Tuesday.', event_id: 'confirm', why: 'ratified' };
const reads = (prompt) => (prompt.includes('[confirm]') ? CONFIRM_YES : { verdict: 'no', why: 'none of these reports a ratification' });

test('the report of the event is not among the first 12 articles: the judge\'s no to the first page does not stand, the next page is read and its yes is the verdict', async () => {
  const r = await judged(BUSY, async (p) => reads(p));
  assert.equal(r.prompts.length, 3); // the first page (no), the second page (yes), the second page in the opposite order (yes)
  assert.ok(!r.prompts[0].includes('[confirm]')); // 12 articles shown, 14 candidates: the cut of the first version ended here with a `no`
  assert.match(r.prompts[0], /The items below are part 1 of 2 of what our record holds on the question\. The other parts are judged separately: answer for these items only\./);
  assert.match(r.prompts[1], /The items below are part 2 of 2 /);
  assert.deepEqual([r.v.verdict, r.v.evidence.eventId, r.v.evidence.url, r.v.decidedBy], ['yes', 'confirm', 'https://feed.example/confirm', 'judge-model']);
  assert.deepEqual([r.draft.nEntries, r.draft.nPicked, r.draft.nUnread, r.draft.eventIds.length], [14, 14, 0, 14]);
});

test('a no is the verdict only when every page was read and each answered no: one model call a page, and the draft lists every item shown', async () => {
  const r = await judged(BUSY, async () => ({ verdict: 'no', why: 'not reported' }));
  assert.equal(r.prompts.length, 2);
  assert.deepEqual([r.v.verdict, r.v.reason, r.v.decidedBy], ['no', 'not_reported_by_due', 'judge-model']);
  assert.deepEqual([r.draft.nEntries, r.draft.nUnread], [14, 0]);
  assert.ok(r.draft.eventIds.includes('confirm') && r.draft.eventIds.includes('talk00'));
});

test('a no to the first page and no clear answer to a later one is no verdict; neither is a model failure on a later page', async () => {
  let n = 0;
  const unclear = await judged(BUSY, async () => (n++ === 0 ? { verdict: 'no' } : { verdict: 'not_yet', why: 'unclear' }));
  assert.equal(unclear.v, undefined);
  assert.deepEqual([unclear.draft.verdict, unclear.draft.nUnread], ['not_yet', 0]);
  n = 0;
  const failed = await judged(BUSY, async () => { if (n++ === 0) return { verdict: 'no' }; throw new Error('provider down'); });
  assert.equal(failed.v, undefined);
  assert.deepEqual([failed.draft.verdict, failed.draft.note], ['needs_human', 'llm error: provider down']); // not a judgment: never counted as unclear
});

const PAGED = { ...Q, bundle: { complete: true,
  entries: [{ eventId: 'p1', title: 'Country A trade treaty talks continue', summary: 'No vote yet.', date: '2026-11-04', picked: true }],
  more: [[{ eventId: 'p2', title: 'Parliament ratifies the treaty', summary: 'Lawmakers in Country A voted 200-10 on Tuesday.', date: '2026-11-05', picked: true }], [{ eventId: 'p3', title: 'Treaty text published', summary: '', date: '2026-11-06', picked: true }]] } };
const drafted = async (q, answers, now = NOW, deps = {}) => {
  const prompts = [];
  const d = await draftQuestion(q, { now: () => now, llm: async (p) => { prompts.push(p); return answers[Math.min(prompts.length, answers.length) - 1]; }, ...deps });
  return { d, prompts };
};

test('further pages are read only while the answer is no: any other answer to a page ends the reading, and the draft says how many candidates were not read', async () => {
  const unclear = await drafted(PAGED, [{ verdict: 'not_yet', why: 'w' }]);
  assert.deepEqual([unclear.prompts.length, unclear.d.verdict, unclear.d.nEntries, unclear.d.nUnread], [1, 'not_yet', 1, 2]);
  const yes = await drafted(PAGED, [{ verdict: 'no' }, { verdict: 'yes', quote: 'voted 200-10 on Tuesday', event_id: 'p2' }]);
  assert.deepEqual([yes.prompts.length, yes.d.verdict, yes.d.evidence.eventId, yes.d.nUnread], [3, 'yes', 'p2', 1]); // a yes needs no further page
  const no = await drafted(PAGED, [{ verdict: 'no', why: 'w' }]);
  assert.deepEqual([no.prompts.length, no.d.verdict, no.d.nUnread, no.d.eventIds], [3, 'no', 0, ['p1', 'p2', 'p3']]);
});

test('the rule no needs that NO page holds a candidate: an empty first page with a candidate on a later page goes to the judge, never to the rule', async () => {
  const later = { ...Q, bundle: { complete: true, entries: [], more: PAGED.bundle.more.slice(0, 1) } }; // buildBundle never makes this shape; a later caller could
  const judgedNo = await drafted(later, [{ verdict: 'no', why: 'w' }]);
  assert.deepEqual([judgedNo.prompts.length, judgedNo.d.verdict, judgedNo.d.model, judgedNo.d.nUnread, judgedNo.d.eventIds], [1, 'no', undefined, 0, ['p2']]);
  assert.ok(judgedNo.prompts[0].includes('[p2] Parliament ratifies the treaty') && !/part \d+ of/.test(judgedNo.prompts[0])); // the one page that holds items
  const yes = await drafted(later, [{ verdict: 'yes', quote: 'voted 200-10 on Tuesday', event_id: 'p2' }]);
  assert.deepEqual([yes.d.verdict, yes.d.evidence.eventId], ['yes', 'p2']); // the old rule wrote `no` here with nUnread 1 and no model call
  const down = await draftQuestion(later, { now: () => NOW, llm: async () => { throw new Error('provider down'); } });
  assert.deepEqual([down.verdict, down.note], ['needs_human', 'llm error: provider down']);
  // no candidate on any page: the rule, no model call
  for (const more of [undefined, [], [[]]]) {
    const empty = await drafted({ ...Q, bundle: { complete: true, entries: [], ...(more ? { more } : {}) } }, [{ verdict: 'yes' }]);
    assert.deepEqual([empty.prompts.length, empty.d.verdict, empty.d.model, empty.d.nEntries, empty.d.nUnread], [0, 'no', 'rule:no_entry_no_article', 0, 0]);
  }
});

test('before due + 3 days a no cannot be accepted, so only the first page is read', async () => {
  const r = await drafted(PAGED, [{ verdict: 'no', why: 'w' }], '2026-11-12T10:30:00.000Z'); // due 11-10
  assert.deepEqual([r.prompts.length, r.d.verdict, r.d.note, r.d.nUnread], [1, 'not_yet', 'NO not allowed before deadline + 3 days', 2]);
});

test('a no that only a gap in our own record blocks also needs every page: the record-gap void never follows a first page alone', async () => {
  const gap = { ...PAGED, bundle: { ...PAGED.bundle, coverageGaps: [{ day: '2026-11-01', why: 'no run' }] } };
  const all = await drafted(gap, [{ verdict: 'no', why: 'w' }]);
  assert.deepEqual([all.prompts.length, all.d.verdict, all.d.reason, all.d.bundleComplete, all.d.nUnread], [3, 'not_yet', 'coverage_gap', true, 0]);
  const found = await drafted(gap, [{ verdict: 'no' }, { verdict: 'yes', quote: 'voted 200-10 on Tuesday', event_id: 'p2' }]);
  assert.equal(found.d.verdict, 'yes'); // the gap never blocks a yes
  // an incomplete bundle can end neither as `no` nor as the record-gap void: nothing is gained by further pages
  const open = await drafted({ ...gap, bundle: { ...gap.bundle, complete: false } }, [{ verdict: 'no', why: 'w' }]);
  assert.deepEqual([open.prompts.length, open.d.reason, open.d.bundleComplete, open.d.nUnread], [1, 'coverage_gap', false, 2]);
});

test('the run is out of time before a further page: no draft at all, the question is read again the next night', async () => {
  const r = await drafted(PAGED, [{ verdict: 'no', why: 'w' }], NOW, { outOfTime: () => true });
  assert.deepEqual([r.d, r.prompts.length], [null, 1]);
  // the nightly pass: the model answers after the time is spent
  const store = await sampledStore();
  const slow = async () => { await new Promise((ok) => setTimeout(ok, 30)); return { verdict: 'no', why: 'w' }; };
  const out = await run({ action: 'draft' }, { store, now: () => NOW, facts: fakeFacts(BUSY), llm: slow, draftModel: 'judge-model', budgetMs: 5 });
  assert.deepEqual([out.skippedForTime, out.drafted.length, out.settled.length], [1, 0, 0]);
  assert.ok(![...store.rows.values()].some((x) => x.SK.startsWith('DRAFT#') || x.SK.startsWith('VERDICT')));
});

test('prompt: it never says the items are all our record holds; a bundle of one page has no part line', () => {
  const one = buildPrompt(Q, ENTRIES, '2026-11-20', { n: 1, of: 1 });
  assert.ok(!/part \d+ of/.test(one) && !/part \d+ of/.test(buildPrompt(Q, ENTRIES, '2026-11-20')));
  assert.match(one, /- "no": none of the items below reports that the event happened by the deadline\.\n/);
  for (const p of [one, buildPrompt(Q, ENTRIES, '2026-11-20', { n: 2, of: 3 })]) assert.ok(!/\ball\b[^.\n]*\bour record holds\b/.test(p) && !p.includes('They are all from'));
  assert.match(buildPrompt(Q, ENTRIES, '2026-11-20', { n: 2, of: 3 }), /part 2 of 3 of what our record holds/);
});

test('already true at the draw may rest on an item published AFTER the draw (a later article can report an earlier event): quote and second pass as for any such void', async () => {
  const files = { '2026-10-03': [articleFact('lookback', '2026-10-03T09:00:00.000Z', 'Country A trade treaty: how the ratification unfolded', 'Parliament of Country A ratified the trade treaty on 28 September, days before the forecast.')] };
  const met = { verdict: 'void', void_reason: 'criterion_met_at_issue', quote: 'ratified the trade treaty on 28 September', event_id: 'lookback', why: 'ratified before the forecast was issued' };
  const r = await judged(files, async () => met);
  assert.ok(!/\[lookback\][^\n]*before issue/.test(r.prompts[0])); // published after the draw: not marked before issue
  assert.equal(r.prompts.length, 2);
  assert.deepEqual([r.v.verdict, r.v.voidReason, r.draft.eventId], ['void', 'criterion_met_at_issue', 'lookback']);
});

// ---- the deployed model call (defaultDeps().llm): the shared client's chat is replaced, nothing leaves the machine ----
test('a verdict answer cut off at the token limit is an llm error on that question, with the fixed [llm] cut-off line: never a verdict, never counted as unclear', async (t) => {
  const { stubAws } = require('../../../shared/test/stubAws');
  const realLlm = require('../../../shared/src/llm');
  const INDEX = require.resolve('../src/index');
  let reply;
  const aws = stubAws({ modules: { './_shared/llm': { ...realLlm, chat: async () => reply } } });
  const warns = [];
  t.mock.method(console, 'warn', (...a) => warns.push(a.join(' ')));
  t.after(() => { aws.restore(); delete process.env.XAI_API_KEY; delete process.env.AWS_LAMBDA_FUNCTION_NAME; delete require.cache[INDEX]; });
  const { handler } = aws.load(INDEX, { XAI_API_KEY: 'k', AWS_LAMBDA_FUNCTION_NAME: 'newsPredictionResolver' });
  const draft = async (r) => { reply = r; return (await handler({ action: 'replay', items: [QB] })).results[0]; };

  // half a verdict; a whole yes that still ended at the limit; an empty answer (which parses as "no verdict")
  for (const content of ['{"verdict":"yes","quote":"Lawmakers vo', JSON.stringify(YES), '']) {
    const d = await draft({ content, finishReason: 'length', usage: { completion_tokens: 500 } });
    assert.deepEqual(d, { verdict: 'needs_human', note: 'llm error: answer cut off at the token limit (500 tokens)', nEntries: 1, nPicked: 0, eventIds: ['e1'], nUnread: 0 });
  }
  const line = '[llm] cut-off job=newsPredictionResolver item=x';
  assert.deepEqual(warns.filter((l) => l.startsWith('[llm]')), [line, line, line]);
  // a complete answer is judged as before
  assert.equal((await draft({ content: JSON.stringify({ verdict: 'not_yet', why: 'w' }), finishReason: 'stop' })).verdict, 'not_yet');
  assert.equal(warns.filter((l) => l.startsWith('[llm]')).length, 3);
});
