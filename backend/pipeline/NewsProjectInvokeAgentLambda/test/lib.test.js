'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseTriggerDeadline,
  normalizeTrigger,
  validateTrigger,
  buildGatedScenarios,
  addDays,
  METHODOLOGY_VERSION,
} = require('../src/lib');

test('G2 rejects the New START retrodiction (pilot #2: Feb deadline, June generation)', () => {
  const r = validateTrigger(
    { text: 'New START Treaty expiration on February 5, 2026 without successor agreement', deadline: '2026-02-05' },
    '2026-06-08',
  );
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G2');
});

test('G2 rejects a historical-year deadline artifact (pilot #0: 2021)', () => {
  const r = validateTrigger(
    { text: 'Cuba releases July 2021 protest leaders before December 2026', deadline: '2021-07-31' },
    '2026-06-05',
  );
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G2');
});

test('G2 rejects a same-day deadline (pilot #29: window recorded as its anchor date)', () => {
  const r = validateTrigger(
    { text: 'Africa CDC deploys all 10 mobile laboratories within 30 days of June 5, 2026', deadline: '2026-06-05' },
    '2026-06-05',
  );
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G2');
});

test('G1 rejects a trigger with no extractable deadline', () => {
  const r = validateTrigger(normalizeTrigger('Tensions escalate significantly', 2026), '2026-07-04');
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G1');
});

test('G1 rejects a malformed deadline string', () => {
  const r = validateTrigger({ text: 'x', deadline: '2026-13-40' }, '2026-07-04');
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G1');
});

test('G3 rejects a deadline beyond the 90-day horizon', () => {
  const r = validateTrigger({ text: 'far-future junk', deadline: '2027-06-01' }, '2026-07-04');
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G3');
});

test('G4 rejects a relative-window trigger even if the deadline is otherwise valid', () => {
  const r = validateTrigger(
    { text: 'Ceasefire holds within 30 days of the announcement', deadline: '2026-08-01' },
    '2026-07-04',
  );
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G4');
});

test('G4 rejects a precedent reference (pilot #1)', () => {
  const r = validateTrigger(
    { text: 'Protesters disperse within 3 days as seen in July 2023 precedent', deadline: '2026-08-01' },
    '2026-07-04',
  );
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G4');
});

test('G6 drops a box-score participation trigger (Balogun starts vs Belgium)', () => {
  const r = validateTrigger(
    { text: 'Folarin Balogun starts or appears as a substitute in the U.S. vs. Belgium round of 16 match', deadline: '2026-07-07' },
    '2026-07-06',
  );
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G6');
});

test('G6 drops a match-outcome trigger (U.S. wins its round of 16 match)', () => {
  const r = validateTrigger(
    { text: 'U.S. wins its round of 16 match against Belgium on July 7', deadline: '2026-07-07' },
    '2026-07-06',
  );
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G6');
});

test('G6 KEEPS the institutional sport-adjacent trigger (Belgium files a FIFA protest)', () => {
  const r = validateTrigger(
    { text: "Belgium files an official protest with FIFA's Disciplinary Committee regarding the ban reversal", deadline: '2026-07-07' },
    '2026-07-06',
  );
  assert.equal(r.ok, true);
});

test('G6 KEEPS a legal-action trigger even when it mentions "match" (CAS interim measure)', () => {
  const r = validateTrigger(
    { text: "CAS grants an emergency interim measure suspending Balogun's clearance before the match", deadline: '2026-07-07' },
    '2026-07-06',
  );
  assert.equal(r.ok, true);
});

test('G6 does NOT catch political "wins/advances/starts" (no sporting context)', () => {
  const gen = '2026-07-04';
  const political = [
    { text: 'The incumbent party wins an outright majority in the July 20 parliamentary election', deadline: '2026-07-20' },
    { text: 'The challenger advances to the second round of the presidential election', deadline: '2026-07-25' },
    { text: 'The government starts formal accession talks with the bloc', deadline: '2026-08-30' },
    { text: 'Brent crude scores its largest weekly gain amid the supply shock', deadline: '2026-07-18' },
  ];
  for (const t of political) assert.equal(validateTrigger(t, gen).ok, true, t.text);
});

test('G5 rejects a trigger naming a stale office-holder (pilot #15: Nyusi vs verified Chapo)', () => {
  const facts = [{ country: 'Mozambique', current: ['Daniel Chapo'], stale: ['Nyusi'] }];
  const r = validateTrigger(
    { text: 'Ramaphosa and Nyusi hold emergency bilateral summit via video conference', deadline: '2026-07-20' },
    '2026-07-04',
    facts,
  );
  assert.equal(r.ok, false);
  assert.equal(r.gate, 'G5');
});

test('G5 skips (does not fail) when there is no FACTS coverage for the region', () => {
  const r = validateTrigger(
    { text: 'Ramaphosa and Nyusi hold a summit', deadline: '2026-07-20' },
    '2026-07-04',
    [],
  );
  assert.equal(r.ok, true);
});

test('exemplar v1 triggers (forward, absolute, in-horizon) all pass', () => {
  const gen = '2026-07-04';
  const good = [
    { text: 'Ukraine strikes another Russian oil refinery, reported by a major outlet, by 2026-07-18', deadline: '2026-07-18' },
    { text: 'Russia launches another mass attack on Kyiv with 20+ deaths by 2026-07-18', deadline: '2026-07-18' },
    { text: 'Direct or mediated Russia-Ukraine talks are formally announced by 2026-08-15', deadline: '2026-08-15' },
  ];
  for (const t of good) assert.equal(validateTrigger(t, gen).ok, true, t.text);
});

test('parseTriggerDeadline handles ISO, Month D YYYY, and bare Month YYYY (→ month end)', () => {
  assert.equal(parseTriggerDeadline('by 2026-08-15', 2026), '2026-08-15');
  assert.equal(parseTriggerDeadline('on August 15, 2026', 2026), '2026-08-15');
  assert.equal(parseTriggerDeadline('by August 2026', 2026), '2026-08-31');
  assert.equal(parseTriggerDeadline('no date here', 2026), null);
});

test('normalizeTrigger prefers a structured ISO deadline over parsing the prose', () => {
  const n = normalizeTrigger({ text: 'happens by August 2026', deadline: '2026-08-10' }, 2026);
  assert.equal(n.deadline, '2026-08-10');
});

test('addDays crosses month boundaries in UTC', () => {
  assert.equal(addDays('2026-07-04', 180), '2026-12-31');
});

test('buildGatedScenarios keeps good triggers, drops defects, and reports both', () => {
  const raw = [
    {
      label: 'Most Likely',
      probability_range: '55-65%',
      horizon: '2-4 weeks',
      rationale: 'grounded in the arc',
      triggers: [
        { text: 'Ukraine strikes another refinery by 2026-07-18', deadline: '2026-07-18' },
        { text: 'New START expired February 5, 2026', deadline: '2026-02-05' },
      ],
    },
    {
      label: 'Pessimistic',
      probability_range: '20-25%',
      horizon: '4-8 weeks',
      triggers: [
        { text: 'Escalation continues within 30 days of today', deadline: '2026-08-01' },
      ],
    },
  ];
  const out = buildGatedScenarios(raw, { generatedAtDay: '2026-07-04', fallbackYear: 2026 });

  assert.equal(out.capture.methodologyVersion, METHODOLOGY_VERSION);
  assert.equal(out.capture.kept, 1);
  assert.equal(out.capture.dropped.length, 2);
  assert.deepEqual(out.capture.dropped.map(d => d.gate).sort(), ['G2', 'G4']);

  assert.equal(out.scenarios[0].triggers.length, 1);
  assert.equal(out.scenarios[0].triggers[0].deadline, '2026-07-18');
  assert.equal(out.scenarios[0].scoreable, true);
  assert.equal(out.scenarios[1].triggers.length, 0);
  assert.equal(out.scenarios[1].scoreable, false);

  assert.equal(out.scenarios[0].probability, 0.6);
});

test('buildGatedScenarios tolerates missing/empty scenarios without throwing', () => {
  assert.deepEqual(buildGatedScenarios(undefined, { generatedAtDay: '2026-07-04', fallbackYear: 2026 }).scenarios, []);
  assert.equal(buildGatedScenarios([], { generatedAtDay: '2026-07-04', fallbackYear: 2026 }).capture.kept, 0);
});

const { sourceFingerprint, decideReuse, runOutcome, selectPruneKeys, restampFields } = require('../src/lib');

const topicWith = (urls) => ({ sources: urls.map((url) => ({ url, snippet: 's' })) });

test('R2 fingerprint: order-, www-, tracking-param- and duplicate-insensitive', () => {
  const a = sourceFingerprint(topicWith(['https://www.bbc.com/n/1?utm_source=x', 'https://cnn.com/a']));
  const b = sourceFingerprint(topicWith(['https://cnn.com/a', 'https://bbc.com/n/1', 'https://bbc.com/n/1/']));
  assert.equal(a, b);
});

test('R2 fingerprint: changes when a URL is added or removed; null without sources', () => {
  const base = sourceFingerprint(topicWith(['https://a.com/1', 'https://b.com/2']));
  assert.notEqual(base, sourceFingerprint(topicWith(['https://a.com/1', 'https://b.com/2', 'https://c.com/3'])));
  assert.notEqual(base, sourceFingerprint(topicWith(['https://a.com/1'])));
  assert.equal(sourceFingerprint({ sources: [] }), null);
  assert.equal(sourceFingerprint({}), null);
});

test('R2 fingerprint: falls back to snippets when no URLs', () => {
  const fp = sourceFingerprint({ sources: [{ snippet: 'Hello ' }, { snippet: 'world' }] });
  assert.equal(fp, sourceFingerprint({ sources: [{ snippet: 'world' }, { snippet: 'hello' }] }));
});

test('R2 decideReuse table', () => {
  const ex = { contentFormat: 'json', sourceFingerprint: 'abc' };
  assert.deepEqual(decideReuse({ kind: 'summary', existing: null, fingerprint: 'abc' }), { reuse: false, reason: 'new' });
  assert.equal(decideReuse({ kind: 'summary', existing: { sourceFingerprint: 'abc' }, fingerprint: 'abc' }).reuse, true);
  assert.equal(decideReuse({ kind: 'summary', existing: { sourceFingerprint: 'abc' }, fingerprint: 'zzz' }).reason, 'changed');
  assert.equal(decideReuse({ kind: 'summary', existing: {}, fingerprint: 'abc' }).reason, 'legacy-item');
  assert.equal(decideReuse({ kind: 'summary', existing: ex, fingerprint: null }).reason, 'no-fingerprint');
  assert.equal(decideReuse({ kind: 'trace_cause', existing: { contentFormat: 'markdown', sourceFingerprint: 'abc' }, fingerprint: 'abc' }).reason, 'bad-content');
  assert.equal(decideReuse({ kind: 'prediction', existing: ex, fingerprint: 'abc' }).reuse, true);
  assert.equal(decideReuse({ kind: 'summary', existing: ex, fingerprint: 'abc', force: true }).reason, 'force');
});

test('R2 forecast: once per UTC day even if the sources changed', () => {
  const ex = { contentFormat: 'json', sourceFingerprint: 'old' };
  assert.deepEqual(decideReuse({ kind: 'prediction', existing: ex, fingerprint: 'new', predictionLoggedToday: true }), { reuse: true, reason: 'once-per-day' });
  assert.equal(decideReuse({ kind: 'prediction', existing: ex, fingerprint: 'new', predictionLoggedToday: false }).reason, 'changed');
  assert.equal(decideReuse({ kind: 'prediction', existing: null, fingerprint: 'new', predictionLoggedToday: true }).reason, 'new');
});

test('R2 all topics skipped: the run is still usable, so the swap + archive + threadIds happen', () => {
  assert.deepEqual(runOutcome({ generated: 0, reused: 17 }), { usable: 17, swap: true });
  assert.deepEqual(runOutcome({ generated: 3, reused: 14 }), { usable: 17, swap: true });
  assert.deepEqual(runOutcome({ generated: 0, reused: 0 }), { usable: 0, swap: false });
});

test('R2 prune after an all-skipped run keeps reused items and still drops obsolete generations', () => {
  const cur = 'gen-2';
  const stored = [
    { PK: 'TOPIC#a', SK: 'SUMMARY', generationId: 'gen-1' },
    { PK: 'TOPIC#a', SK: 'PREDICTION', generationId: 'gen-1' },
    { PK: 'TOPIC#a', SK: 'RESEARCH_BRIEFING', generationId: 'gen-1' },
    { PK: 'TOPIC#gone', SK: 'SUMMARY', generationId: 'gen-1' },
    { PK: 'TOPIC#nogen', SK: 'SUMMARY' },
    { PK: 'FACTS#Iran', SK: 'COUNTRY_FACTS', generationId: 'x' },
  ];
  const after = stored.map((it) => (it.PK === 'TOPIC#a' ? restampFields(it, cur, 259200, 1_000_000) : it));
  assert.ok(after.filter((i) => i.PK === 'TOPIC#a').every((i) => i.generationId === cur && i.lastVerifiedAt && i.ttl === 1000 + 259200));
  const keys = selectPruneKeys(after, 'TOPIC#', cur);
  assert.deepEqual(keys.map((k) => k.PK).sort(), ['TOPIC#gone', 'TOPIC#nogen']);
  assert.equal(selectPruneKeys(stored, 'TOPIC#', cur).filter((k) => k.PK === 'TOPIC#a').length, 3);
  assert.deepEqual(selectPruneKeys(after, 'TOPIC#', null), []);
});

const { modelForKind } = require('../src/lib');

test('D3 modelForKind: forecast (research + prediction) uses PREDICTION_MODEL; summary / cause stay on GROK_MODEL', () => {
  const env = { GROK_MODEL: 'deepseek-flash', PREDICTION_MODEL: 'deepseek-v4-pro' };
  assert.equal(modelForKind('prediction', env), 'deepseek-v4-pro');
  assert.equal(modelForKind('research_briefing', env), 'deepseek-v4-pro');
  assert.equal(modelForKind('summary', env), 'deepseek-flash');
  assert.equal(modelForKind('trace_cause', env), 'deepseek-flash');
});

test('D3 modelForKind: PREDICTION_MODEL unset or empty falls back to GROK_MODEL (no behaviour change until the env is set)', () => {
  assert.equal(modelForKind('prediction', { GROK_MODEL: 'deepseek-flash' }), 'deepseek-flash');
  assert.equal(modelForKind('prediction', { GROK_MODEL: 'deepseek-flash', PREDICTION_MODEL: '' }), 'deepseek-flash');
  assert.equal(modelForKind('prediction', {}), 'deepseek-flash');
});

test('D3 agent calls through the shared client: same DeepSeek body (thinking off, temp 0.2, top_p 0.9, JSON mode when asked), full or base URL', () => {
  const { buildRequest } = require('../src/_shared/llm');
  const saved = { u: process.env.GROK_API_URL, k: process.env.XAI_API_KEY };
  process.env.XAI_API_KEY = 'test-key';
  try {
    for (const url of ['https://api.deepseek.com/chat/completions', 'https://api.deepseek.com']) {
      process.env.GROK_API_URL = url;
      for (const model of ['deepseek-flash', 'deepseek-v4-pro']) {
        for (const json of [false, true]) {
          const r = buildRequest({ model, user: 'x', maxTokens: 800, temperature: 0.2, topP: 0.9, json });
          assert.equal(r.url, 'https://api.deepseek.com/chat/completions');
          assert.deepEqual(r.body, {
            model, messages: [{ role: 'user', content: 'x' }], max_tokens: 800, temperature: 0.2, top_p: 0.9,
            thinking: { type: 'disabled' }, ...(json ? { response_format: { type: 'json_object' } } : {}),
          });
        }
      }
    }
  } finally {
    for (const [k, v] of [['GROK_API_URL', saved.u], ['XAI_API_KEY', saved.k]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('R2 sibling ids: same title at every other position; none for an id without a position', () => {
  const { siblingTopicIds, newestItem } = require('../src/lib');
  const ids = siblingTopicIds('G7 Agrees to Release 100 Million Barrels-2', 4);
  assert.deepEqual(ids, ['G7 Agrees to Release 100 Million Barrels-0', 'G7 Agrees to Release 100 Million Barrels-1', 'G7 Agrees to Release 100 Million Barrels-3', 'G7 Agrees to Release 100 Million Barrels-4']);
  assert.deepEqual(siblingTopicIds('Talks in Geneva-10', 2), ['Talks in Geneva-0', 'Talks in Geneva-1', 'Talks in Geneva-2']);
  assert.deepEqual(siblingTopicIds('no-position-here'), []);
  assert.deepEqual(siblingTopicIds(''), []);
  assert.equal(newestItem([{ generatedAt: '2026-10-04T04:30Z', n: 1 }, null, { generatedAt: '2026-10-04T12:30Z', n: 2 }]).n, 2);
  assert.equal(newestItem([]), null);
});

test('threadAttr adds threadId only when known', () => {
  const { threadAttr } = require('../src/lib');
  assert.deepEqual(threadAttr('thread-a-123456'), { threadId: 'thread-a-123456' });
  assert.deepEqual(threadAttr(null), {});
  assert.deepEqual(threadAttr(undefined), {});
});

test('threadPointerUpdate keys the pointer by threadId and accumulates topicIds', () => {
  const { threadPointerUpdate, selectPruneKeys } = require('../src/lib');
  const u = threadPointerUpdate('thread-x-abcdef', [{ id: 'Title-3', title: 'Title' }, { id: 'title-9', title: 'title' }], 'gen-1', '2026-10-19T00:00:00.000Z');
  assert.deepEqual(u.Key, { PK: 'THREAD#thread-x-abcdef', SK: 'TOPICS' });
  assert.match(u.UpdateExpression, /SET .*topicId = :t.* ADD topicIds :ids$/);
  assert.equal(u.ExpressionAttributeValues[':t'], 'Title-3');
  assert.ok(u.ExpressionAttributeValues[':ids'] instanceof Set);
  assert.deepEqual([...u.ExpressionAttributeValues[':ids']], ['Title-3', 'title-9']);
  assert.equal(u.ExpressionAttributeValues[':th'], 'thread-x-abcdef');
  assert.deepEqual(selectPruneKeys([{ PK: u.Key.PK, SK: u.Key.SK, generationId: 'gen-0' }], 'TOPIC#', 'gen-1'), []);
});
