'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { checkSavedRun } = require('../src/checkSavedRun');
const { makePublisher } = require('../../../record/newsStoryRecord/src/publish');
const { entry } = require('../../../record/newsStoryRecord/test/views-fixture');
const { fakeS3 } = require('../../../record/newsStoryRecord/test/fake-s3');

test('complete batch checks all steps, defaults to dry run and preserves inbox decisions on retry', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'check-run-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, 'run1');
  fs.mkdirSync(path.join(folder, 'collect'), { recursive: true });
  const save = (file, data) => fs.writeFileSync(path.join(folder, file), JSON.stringify(data));
  const runAt = '2026-12-30T10:00:00Z';
  const item = { itemId: 'i', country: 'ESP', outlet: 'Press', language: 'es',
    headline: 'Anuncian votación', link: 'https://example.org/vote' };
  const config = { model: 'm', instruction: 'i', cut: 0.7 };
  save('collect/collected.jsonl', { ...item, storyIds: ['s'] });
  save('decisions.jsonl', { ...config, itemId: 'i', storyId: 's', eventId: 'vote',
    pairId: 's:vote:i', probability: 0.96, decision: 'yes' });
  save('run_log.json', { finishedAt: runAt, storiesWorked: ['s', 'other'] });
  const handoff = { ...config, runAt, story: { storyId: 's', eventId: 'vote', title: 'Vote' },
    outlets: [{ country: 'ESP', outlet: 'Press', state: 'matched' }], items: [] };
  save('handoff.s.json', handoff);
  const calls = [];
  const chat = async ({ step }) => {
    calls.push(step);
    const reply = step === 'local_verify' ? { label: 'same_step', evidence: 'Vote announced' } : { translation: 'Vote announced' };
    return { content: JSON.stringify(reply), finishReason: 'stop' };
  };
  const store = fakeS3();
  const options = { chat, s3json: store.s3json, prefix: 'test/' };
  await assert.rejects(checkSavedRun(root, 1), /explicit reviewer/);
  await assert.rejects(checkSavedRun(root, 1, { chat, dryRun: false }), /require a store/);
  await assert.rejects(checkSavedRun(root, 1, options), /Incomplete/);
  assert.equal(calls.length, 0);
  save('handoff.other.json', { ...handoff, story: { storyId: 'other', eventId: 'other', title: 'Other' } });
  const dry = await checkSavedRun(root, 1, options);
  assert.equal(dry.processed, 2);
  assert.equal(store.puts.length, 0);
  assert.deepEqual(calls, ['local_verify', 'local_translate']);
  const live = await checkSavedRun(root, 1, { ...options, dryRun: false });
  assert.equal(store.json('test/inbox/local/s/vote.json').items[0].translation, 'Vote announced');
  assert.equal(store.json('test/inbox/local/other/other.json').items.length, 0);
  assert.equal(store.json('test/inbox/local/manifest.json').keys.length, 2);
  const retry = await checkSavedRun(root, 1, { ...options, dryRun: false });
  assert.deepEqual(retry.results.map(r => r.view), live.results.map(r => r.view));
  assert.equal(calls.length, 4);

  // Pass the actual batch inbox through the same publisher the reader uses.
  const { s3json } = store;
  await s3json.putLatest('test/facts/manifest.json', { schemaVersion: 1, days: ['2026-12-30'] });
  await s3json.appendLines('test/facts/2026-12-30.jsonl', [entry('s', runAt, 'Vote')]);
  const publisher = makePublisher({ s3json, log: { log() {}, warn() {} } });
  await publisher.publish({ prefix: 'test/', today: '2026-12-30', builtAt: runAt, runId: 'batch' });
  for (const result of live.results) {
    const key = 'test/views/local/' + result.storyId + '/' + result.eventId + '.json';
    assert.deepEqual(store.json(key), result.view);
  }
});
