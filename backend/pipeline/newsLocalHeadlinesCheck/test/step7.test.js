'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const { prefilterItem } = require('../src/prefilter');
const { buildVerifierPayload, parseVerifierReply, verifyItem } = require('../src/verifier');
const { buildTranslatePayload, translateHeadline, isEnglish } = require('../src/translator');
const { buildPublicStepView, mergeStepRuns } = require('../src/merge');
const { processHandoff, makeHandler } = require('../src/index');
const { classifyMarks, loadTrialDataset, scorePredictions, runOfflineScore } = require('../src/score');

const requireFrontend = createRequire(path.resolve(__dirname, '../../../../global-perspectives-starter/frontend/node_modules/ajv/package.json'));
const Ajv = requireFrontend('ajv');
const localSchema = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../record/newsStoryRecord/schema/views/local.schema.json'), 'utf8'));
const validateLocal = new Ajv({ allErrors: true, strict: false }).compile(localSchema);

const { fakeS3 } = require('../../../record/newsStoryRecord/test/fake-s3');

test('7a prefilter drops explicit non-article shells and never drops CJK or real short headlines', () => {
  assert.equal(prefilterItem({ item: { headline: 'روزنامه شرق سه شنبه 8 دی 1405 شماره 5562' } }).pass, false);
  assert.equal(prefilterItem({ item: { headline: '24H Pujadas du lundi 28 décembre 2026' } }).pass, false);
  assert.equal(prefilterItem({ item: { headline: 'آخر ديسمبر' } }).pass, false);
  assert.equal(prefilterItem({ item: { headline: '' } }).pass, false);

  assert.equal(prefilterItem({ item: { headline: '賴總統：中國侵擾' } }).pass, true);
  assert.equal(prefilterItem({ item: { headline: '小学館に不正アクセス' } }).pass, true);
  assert.equal(prefilterItem({ item: { headline: 'التحالف: تدمير معامل كيميائية وورش صواريخ حوثية' } }).pass, true);
});

test('7b verifier omits probability/decision from payload, enforces 4 labels, and fails closed without evidence', async () => {
  const story = { storyId: 's1', eventId: 'e1', title: 'Protests against US strike', text: 'Demonstrators marched.', time: '2026-12-29T10:00:00Z', countries: ['CUB'] };
  const candidate = {
    item: { itemId: 'i1', country: 'CUB', outlet: '14ymedio', language: 'es', headline: 'Marcha en La Habana', textUnder: 'Details', time: '2026-12-29T11:00:00Z' },
    decision: { probability: 0.991, cut: 0.712, decision: 'yes', rankInOutlet: 1 },
  };
  const payload = buildVerifierPayload(story, [{ outlet: 'BBC', title: 'Protests worldwide', url: 'https://bbc.test/1', publishedAt: '2026-12-29T10:00:00Z' }], candidate);
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('0.991'), false);
  assert.equal(serialized.includes('probability'), false);
  assert.equal(serialized.includes('rankInOutlet'), false);

  assert.equal(parseVerifierReply('{"label":"same_step","evidence":"Both report the Havana march."}').label, 'same_step');
  assert.equal(parseVerifierReply('{"label":"same_step","evidence":""}').label, 'unclear');
  assert.equal(parseVerifierReply('{"label":"invented","evidence":"x"}').label, 'unclear');
  assert.equal(parseVerifierReply('not json').label, 'unclear');

  let calledOpts = null;
  const mockChat = async (opts) => {
    calledOpts = opts;
    return { content: '{"label":"related_reaction","evidence":"Official response to the march."}', finishReason: 'stop', usage: { prompt_tokens: 100, completion_tokens: 20 } };
  };
  const out = await verifyItem({ story, internationalSources: [], candidate, chat: mockChat });
  assert.equal(out.label, 'related_reaction');
  assert.equal(calledOpts.step, 'local_verify');
  assert.equal(calledOpts.json, true);
});

test('7c translator runs as a separate call, skips English, and never sends textUnder', async () => {
  assert.equal(isEnglish('en'), true);
  assert.equal(isEnglish('en-US'), true);
  assert.equal(isEnglish('ar'), false);

  const payload = buildTranslatePayload({ language: 'ar', headline: 'إحالة المتهم', textUnder: 'PRIVATE_SNIPPET' });
  assert.equal('textUnder' in payload, false);

  let calls = 0;
  const mockChat = async (opts) => {
    calls += 1;
    assert.equal(opts.step, 'local_translate');
    return { content: '{"translation":"Suspect referred to trial"}', finishReason: 'stop', usage: { prompt_tokens: 40, completion_tokens: 10 } };
  };

  const enRes = await translateHeadline({ item: { itemId: 'e1', language: 'en', headline: 'Already English' }, chat: mockChat });
  assert.equal(enRes.translation, null);
  assert.equal(calls, 0);

  const arRes = await translateHeadline({ item: { itemId: 'a1', language: 'ar', headline: 'إحالة المتهم' }, chat: mockChat });
  assert.equal(arRes.translation, 'Suspect referred to trial');
  assert.equal(calls, 1);
});

test('mergeStepRuns merges runs sharing storyId+eventId, records earlierReads on URL drift, strips private fields, and satisfies local.schema.json', () => {
  const run1 = buildPublicStepView({
    runAt: '2026-12-29T17:19:36Z',
    story: { storyId: 'thread-houthi', eventId: '2a0dcdaf', title: 'Old title', countries: ['YEM', 'SAU'], time: '2026-12-28T17:33:00Z' },
    internationalSources: [{ outlet: 'Al-Monitor', title: 'A', url: 'https://al-monitor.test/1', publishedAt: '2026-12-29T11:46:00Z' }],
    outlets: [{ country: 'YEM', outlet: 'Yemeni Press', kind: null, language: 'ar', state: 'matched', reason: null, oldestItemTime: '2026-12-28T15:51:04Z', counts: { collected: 25, clean: 25, wordHits: 0, yes: 1 } }],
    items: [{
      item: { itemId: 'i1', country: 'YEM', outlet: 'Yemeni Press', kind: null, language: 'ar', headline: 'H1', textUnder: 'STRIP_ME', link: 'https://yp.test/1', time: '2026-12-29T06:07:00Z', timeSource: 'feed', undated: false },
      decision: { probability: 0.91 },
      check: 'same_step',
      translation: 'T1',
    }],
  });

  const run2 = buildPublicStepView({
    runAt: '2026-12-30T01:09:17Z',
    story: { storyId: 'thread-houthi', eventId: '2a0dcdaf', title: 'New title', countries: ['YEM', 'SAU'], time: '2026-12-29T11:46:00Z' },
    internationalSources: [
      { outlet: 'Al-Monitor', title: 'A', url: 'https://al-monitor.test/1', publishedAt: '2026-12-29T11:46:00Z' },
      { outlet: 'MEE', title: 'B', url: 'https://mee.test/2', publishedAt: '2026-12-29T20:13:00Z' },
    ],
    outlets: [
      { country: 'YEM', outlet: 'Yemeni Press', kind: null, language: 'ar', state: 'matched', reason: null, oldestItemTime: '2026-12-28T15:51:04Z', counts: { collected: 25, clean: 25 } },
      { country: 'SAU', outlet: 'Okaz', kind: 'private', language: 'ar', state: 'matched', reason: null, oldestItemTime: '2026-12-29T19:30:00Z', counts: { collected: 50, clean: 42 } },
    ],
    items: [
      {
        item: { itemId: 'i2', country: 'SAU', outlet: 'Okaz', kind: 'private', language: 'ar', headline: 'H2', textUnder: 'STRIP_ME_2', link: 'https://okaz.test/2', time: '2026-12-29T19:53:00Z', timeSource: 'feed', undated: false },
        decision: { probability: 0.74 },
        check: 'same_step',
        translation: 'T2',
      },
      {
        item: { itemId: 'i3', country: 'SAU', outlet: 'Okaz', kind: 'private', language: 'ar', headline: 'H3', link: 'https://okaz.test/3', time: '2026-12-29T19:55:00Z', timeSource: 'feed', undated: false },
        check: 'unclear',
        translation: 'Never kept',
      },
    ],
  });

  const merged = mergeStepRuns(run1, run2);
  assert.equal(validateLocal(merged), true, JSON.stringify(validateLocal.errors));
  assert.deepEqual(merged.items.map((x) => x.item.itemId), ['i1', 'i2']);
  assert.equal(merged.earlierReads.length, 1);
  assert.equal(merged.earlierReads[0].storyTitle, 'Old title');
  assert.equal(JSON.stringify(merged).includes('STRIP_ME'), false);
  assert.equal(JSON.stringify(merged).includes('probability'), false);
});

test('Path (A) handler writes sanitized view to record/inbox/local and audit log to record/notes/local_check, never record/views/', async () => {
  const store = fakeS3();
  const { s3json } = store;
  const chat = async (opts) => {
    if (opts.step === 'local_verify') {
      const p = JSON.parse(opts.user);
      if (p.candidate.headline.includes('فلاي دبي')) {
        return { content: '{"label":"same_step","evidence":"Both report the flydubai co-pilot trial."}', finishReason: 'stop' };
      }
      return { content: '{"label":"not_this_story","evidence":"Unrelated sports article."}', finishReason: 'stop' };
    }
    return { content: '{"translation":"Suspect in flydubai hijacking referred to trial"}', finishReason: 'stop' };
  };

  const handler = makeHandler({ s3json, chat, now: () => '2026-12-31T02:00:00.000Z' });
  const handoff = {
    runAt: '2026-12-31T01:10:11Z',
    story: { storyId: 'thread-uae', eventId: '0812dbc0', title: 'UAE orders trial of flydubai co-pilot', countries: ['ARE'], time: '2026-12-30T09:46:26Z' },
    internationalSources: [{ outlet: 'Al-Monitor', title: 'UAE orders trial', url: 'https://am.test/1', publishedAt: '2026-12-30T09:46:26Z' }],
    outlets: [{ country: 'ARE', outlet: 'Al-Bayan', kind: 'state', language: 'ar', state: 'matched', reason: null, oldestItemTime: '2026-12-29T04:55:05Z', counts: { collected: 400, clean: 397 } }],
    items: [
      { item: { itemId: 'k1', country: 'ARE', outlet: 'Al-Bayan', kind: 'state', language: 'ar', headline: 'إحالة المتهم في اختطاف طائرة فلاي دبي', textUnder: 'DROP_TEXT', link: 'https://albayan.test/1', time: '2026-12-30T09:17:15Z', timeSource: 'sitemap', undated: false }, decision: { probability: 0.98 } },
      { item: { itemId: 'k2', country: 'ARE', outlet: 'Al-Bayan', kind: 'state', language: 'ar', headline: 'آخر ديسمبر', link: 'https://albayan.test/2', time: '2026-12-30T19:00:08Z', timeSource: 'sitemap', undated: false }, decision: { probability: 0.72 } },
      { item: { itemId: 'k3', country: 'ARE', outlet: 'Al-Bayan', kind: 'state', language: 'ar', headline: 'ما يحدث للتحكيم الإماراتي', link: 'https://albayan.test/3', time: '2026-12-30T13:41:27Z', timeSource: 'sitemap', undated: false }, decision: { probability: 0.94 } },
    ],
  };

  const dry = await handler({ dryRun: true, handoff });
  assert.equal(dry.dryRun, true);
  assert.equal(store.objs.size, 0);

  const live = await handler({ handoff });
  assert.equal(live.processed, 1);
  assert.equal(live.results[0].kept, 1);
  assert.equal(store.objs.has('record/inbox/local/thread-uae/0812dbc0.json'), true);
  assert.equal(store.objs.has('record/inbox/local/manifest.json'), true);
  assert.equal(store.objs.has('record/notes/local_check/2026-12-31.jsonl'), true);
  for (const k of store.objs.keys()) assert.equal(k.startsWith('record/views/'), false);

  const auditKey = 'record/notes/local_check/2026-12-31.jsonl';
  const audit = store.lines(auditKey);
  assert.deepEqual(audit.map((a) => a.itemId), ['k1', 'k2', 'k3']);
  assert.ok(audit.every((a) => a.eventId === '0812dbc0'));
  assert.equal(new Set(audit.map((a) => a.decisionId)).size, 3);
  // A replay on a later day belongs to the same run and must not append new decisions.
  const retry = await makeHandler({
    s3json, chat: async () => assert.fail('repeat must not rejudge a saved run'),
    now: () => '2027-01-01T01:00:00.000Z',
  })({ handoff });
  assert.equal(retry.results[0].audited, 0);
  assert.deepEqual(retry.results[0].view, live.results[0].view);
  assert.deepEqual(store.lines(auditKey), audit);
  assert.equal(store.objs.has('record/notes/local_check/2027-01-01.jsonl'), false);

  const stored = await s3json.getJson('record/inbox/local/thread-uae/0812dbc0.json');
  assert.equal(validateLocal(stored), true, JSON.stringify(validateLocal.errors));
  assert.equal(stored.items.length, 1);
  assert.equal(stored.items[0].check, 'same_step');
  assert.equal(stored.items[0].translation, 'Suspect in flydubai hijacking referred to trial');

  const manifest = await s3json.getJson('record/inbox/local/manifest.json');
  assert.deepEqual(manifest.keys, ['thread-uae/0812dbc0.json']);
});

test('scorer evaluates T7.92 bars accurately and Stage 7a has 0 true drops on runs 1-9 when trial data is present', async () => {
  assert.deepEqual(classifyMarks(['event', 'event']), { group: 'both_true', expected: 'same_step', agreed: true });
  assert.deepEqual(classifyMarks(['follow', 'event']), { group: 'both_true', expected: 'related_reaction', agreed: false });
  assert.deepEqual(classifyMarks(['other', 'other']), { group: 'both_wrong', expected: 'not_this_story', agreed: true });
  assert.deepEqual(classifyMarks(['unsure', 'other']), { group: 'unsure_only', expected: 'unclear', agreed: true });

  const synthetic = [
    { key: '1', story: { storyId: 's1' }, entry: { item: { outlet: 'O1', headline: 'H1' } }, group: 'both_true', expected: 'same_step', agreed: true },
    { key: '2', story: { storyId: 's2' }, entry: { item: { outlet: 'O2', headline: 'H2' } }, group: 'both_true', expected: 'related_reaction', agreed: true },
    { key: '3', story: { storyId: 's3' }, entry: { item: { outlet: 'O3', headline: 'H3' } }, group: 'both_wrong', expected: 'not_this_story', agreed: true },
    { key: '4', story: { storyId: 's4' }, entry: { item: { outlet: 'O4', headline: 'H4' } }, group: 'unsure_only', expected: 'unclear', agreed: true },
  ];
  const perfect = new Map([
    ['1', { stage: '7b', label: 'same_step' }],
    ['2', { stage: '7b', label: 'related_reaction' }],
    ['3', { stage: '7b', label: 'not_this_story' }],
    ['4', { stage: '7b', label: 'unclear' }],
  ]);
  const res = scorePredictions(synthetic, perfect);
  assert.equal(res.allPass, false); // A synthetic sample cannot certify the trial.
  assert.equal(res.rates.trueItemRecall, 1);
  assert.equal(res.rates.wrongPassRate, 0);

  const trialDir = path.resolve(__dirname, '../../../../.board/world-headlines/sources/find/models/out/trial');
  if (fs.existsSync(path.join(trialDir, 'read', 'run9', 'rows_counted.json'))) {
    const dataset = loadTrialDataset(trialDir);
    assert.equal(dataset.length, 524);
    const stage7a = await runOfflineScore(dataset, { prefilterOnly: true });
    assert.equal(stage7a.counts.prefilterTrueDrops, 0);
    assert.ok(stage7a.counts.prefilterWrongDrops >= 2);
  }
});

test('out-of-order handoffs and replay preserve the exact source snapshot and outlet for each checked item', () => {
  const example = require('../../../record/newsStoryRecord/schema/views/examples/local.json');
  function read(hour, name, itemId) {
    return buildPublicStepView({
      ...example,
      runAt: `2026-12-31T${hour}:00:00Z`,
      internationalSources: [{ outlet: 'International', title: hour, url: 'https://wire.test/a' }],
      outlets: [{ ...example.outlets[0], outlet: name }],
      items: itemId ? [{ ...example.items[0], item: { ...example.items[0].item, itemId, outlet: name } }] : [],
    });
  }
  const a = read('01', 'First', 'a');
  const b = read('02', 'Second', 'b');
  const c = read('03', 'Second', 'c');
  const d = read('04', 'Replacement', null);
  const merged = [a, b, c, d].reduce(mergeStepRuns);
  assert.equal(validateLocal(merged), true, JSON.stringify(validateLocal.errors));
  assert.equal(merged.runAt, d.runAt);
  assert.deepEqual(merged.items.map((e) => e.readAt), [a.runAt, b.runAt, c.runAt]);
  assert.deepEqual(merged.earlierReads.map((r) => [r.internationalSources[0].title, r.outlets, r.itemIds]), [
    ['01', ['First'], ['a']], ['02', ['Second'], ['b']], ['03', ['Second'], ['c']],
  ]);
  assert.equal(merged.outlets.find((o) => o.outlet === 'First').readAt, a.runAt);
  assert.equal(merged.outlets.find((o) => o.outlet === 'Second').readAt, c.runAt);
  assert.deepEqual([d, a, c, b, a, b, c, d].reduce(mergeStepRuns), merged);
});

test('handler refuses mismatched input and unsafe public links without writing any records', async () => {
  const example = require('../../../record/newsStoryRecord/schema/views/examples/local.json');
  const store = fakeS3();
  const chat = async () => ({ content: '{"label":"same_step","evidence":"same trial"}', finishReason: 'stop' });
  const handler = makeHandler({ s3json: store.s3json, chat });
  for (const mutate of [
    (h) => { h.story.storyId = '../other'; },
    (h) => { h.story.eventId = 'a/b'; },
    (h) => { h.runAt = 'invalid'; },
    (h) => { h.items[0].decision = { eventId: 'other' }; },
    (h) => { h.items[0].decision = { storyId: 'other' }; },
    (h) => { h.items[0].decision = { pairId: 'wrong:step:item' }; },
    (h) => { h.items[0].item.link = 'javascript:bad()'; },
  ]) {
    const handoff = structuredClone(example);
    mutate(handoff);
    await assert.rejects(handler({ handoff }), /Invalid|does not match/);
  }
  assert.equal(store.objs.size, 0);
});

test('a failed translation leaves the source intact without an English label', async () => {
  const item = { headline: 'Путин и Трамп обсудили по телефону мир на Украине', language: 'ru' };
  for (const translation of [item.headline, 'See https://example.org', 'A title\nAn added note', '']) {
    const chat = async () => ({ content: JSON.stringify({ translation }), finishReason: 'stop' });
    assert.equal((await translateHeadline({ item, chat })).translation, null);
  }
});
