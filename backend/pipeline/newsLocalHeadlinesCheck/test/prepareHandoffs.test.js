'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareRun } = require('../src/prepareHandoffs');

const source = { country: 'ESP', outlet: 'Press', itemId: 'i', storyIds: ['s'], headline: 'Vote announced', textUnder: 'No agreement yet' };
const handoff = { story: { storyId: 's', eventId: 'later' }, model: 'm', instruction: 'i', cut: 0.7,
  outlets: [{ country: 'ESP', outlet: 'Press' }], items: [] };
const match = { storyId: 's', eventId: 'later', itemId: 'i', pairId: 's:later:i', model: 'm', instruction: 'i', decision: 'yes', probability: 0.95, cut: 0.7 };

test('a second step gets a new verification candidate from its own decision and collected text', () => {
  const [prepared] = prepareRun([handoff], [match], [source], ['s:earlier:i']);
  assert.equal(prepared.items[0].item.textUnder, source.textUnder);
  assert.equal(prepared.items[0].decision, match);
  assert.equal(prepared.items[0].check, undefined);
  assert.equal(handoff.items.length, 0);
  assert.equal(prepareRun([prepared], [match], [source], [])[0].items.length, 1);
  assert.deepEqual(prepareRun([handoff], [match], [source], [match.pairId]), [handoff]);
  assert.deepEqual(prepareRun([handoff], [{ ...match, decision: 'no' }], [source], []), [handoff]);
});
test('reject inconsistent decisions and missing or ambiguous sources', () => {
  for (const bad of [{ eventId: 'wrong' }, { probability: 0.1 }, { cutOff: true }, { model: 'other' }]) {
    assert.throws(() => prepareRun([handoff], [{ ...match, ...bad }], [source], []), /association/);
  }
  for (const rows of [[], [{ ...source, storyIds: ['other'] }], [source, source]]) {
    assert.throws(() => prepareRun([handoff], [match], rows, []), /association|Duplicate/);
  }
});

test('saved step reviews a previously seen headline in its new context before translating', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { checkSavedStep } = require('../src/checkSavedStep');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'saved-step-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'run1'));
  fs.mkdirSync(path.join(root, 'run2/collect'), { recursive: true });
  const save = (file, data) => fs.writeFileSync(path.join(root, file), JSON.stringify(data));
  save('run1/decisions.jsonl', { ...match, eventId: 'earlier', pairId: 's:earlier:i' });
  save('run2/decisions.jsonl', match);
  save('run2/collect/collected.jsonl', { ...source, language: 'es', headline: 'Anuncian votación', link: 'https://example.org/vote' });
  save('run2/handoff.s.json', { ...handoff, runAt: '2026-12-30T10:00:00Z',
    story: { ...handoff.story, title: 'New vote' }, outlets: [{ ...handoff.outlets[0], state: 'nothing found' }] });
  const step = handoff.story;
  await assert.rejects(checkSavedStep(root, 2, step), /explicit reviewer/);
  const calls = [];
  const chat = async ({ step, user }) => {
    calls.push(step);
    if (step === 'local_verify') {
      assert.equal(JSON.parse(user).step.title, 'New vote');
      return { content: '{"label":"same_step","evidence":"Vote announced"}', finishReason: 'stop' };
    }
    return { content: '{"translation":"Vote announced"}', finishReason: 'stop' };
  };
  await assert.rejects(checkSavedStep(root, 2, { ...step, eventId: 'earlier', chat }), /missing/);
  const { view, audit } = await checkSavedStep(root, 2, { ...step, chat });
  assert.equal(audit[0].eventId, 'later');
  assert.equal(view.items[0].translation, 'Vote announced');
  assert.equal(view.items[0].item.link, 'https://example.org/vote');
  assert.equal(view.items[0].item.textUnder, undefined);
  assert.deepEqual(calls, ['local_verify', 'local_translate']);
});
