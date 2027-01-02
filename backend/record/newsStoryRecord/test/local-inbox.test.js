'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { makePublisher } = require('../src/publish');
const { fakeS3 } = require('./fake-s3');
const X = require('./views-fixture');

test('publish copies verified local step files from record/inbox/local/ into record/views/local/ and skips unchanged on re-run', async () => {
  const { s3json } = fakeS3();
  const example = JSON.parse(readFileSync(resolve(__dirname, '../schema/views/examples/local.json'), 'utf8'));
  const relKey = `${example.story.storyId}/${example.story.eventId}.json`;

  await s3json.putLatest('record/facts/manifest.json', { schemaVersion: 1, days: ['2026-10-21'] });
  await s3json.appendLines('record/facts/2026-10-21.jsonl', [X.entry('thread-a', '2026-10-21T09:00:00.000Z', 'Story A')]);
  await s3json.putLatest(`record/inbox/local/${relKey}`, example);
  await s3json.putLatest('record/inbox/local/manifest.json', { schemaVersion: 1, updatedAt: '2026-12-31T01:15:00.000Z', keys: [relKey, '../escape.json'] });

  const publisher = makePublisher({ s3json, log: { log() {}, warn() {} } });
  const first = await publisher.publish({ prefix: 'record/', today: '2026-10-22', builtAt: '2026-10-22T05:45:00.000Z', runId: 'r1' });
  assert.ok(first.written > 0);
  const published = await s3json.getJson(`record/views/local/${relKey}`);
  assert.deepEqual(published, example);
  assert.equal(await s3json.getJson('record/views/local/../escape.json'), null);

  const second = await publisher.publish({ prefix: 'record/', today: '2026-10-22', builtAt: '2026-10-22T06:45:00.000Z', runId: 'r2' });
  assert.ok(second.viewsSkipped > 0);
});

test('publisher leaves the last valid view intact when the key or public shape is invalid', async () => {
  const store = fakeS3();
  const example = require('../schema/views/examples/local.json');
  const key = `${example.story.storyId}/${example.story.eventId}.json`;
  const published = `record/views/local/${key}`;
  const publisher = makePublisher({ s3json: store.s3json, log: { log() {}, warn() {} } });
  store.put('record/inbox/local/manifest.json', { keys: [key] });
  store.put(published, example);

  for (const mutate of [
    (doc) => { doc.story.storyId = 'wrong-story'; },
    (doc) => { doc.story.eventId = 'wrong-step'; },
    (doc) => { doc.schemaVersion = 2; },
    (doc) => { doc.items[0].item.textUnder = 'Private'; },
    (doc) => { doc.outlets[0].counts.probability = 0.99; },
    (doc) => { doc.internationalSources[0].url = 'javascript:bad()'; },
    (doc) => { doc.items[0].item.link = '/wrong'; },
    (doc) => { doc.items[0].check = 'unclear'; },
    (doc) => { delete doc.items[0].item.outlet; },
    (doc) => { doc.earlierReads = [{ runAt: doc.runAt, outlets: [], internationalSources: [], leak: true }]; },
  ]) {
    const bad = structuredClone(example);
    mutate(bad);
    store.put(`record/inbox/local/${key}`, bad);
    await publisher.publish({ prefix: 'record/', today: '2026-10-22', builtAt: '2026-10-22T05:45:00.000Z', runId: 'r1' });
    assert.deepEqual(store.json(published), example);
  }
  assert.equal(store.puts.includes(published), false);
});
