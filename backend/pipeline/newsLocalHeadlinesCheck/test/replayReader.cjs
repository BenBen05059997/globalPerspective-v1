'use strict';

// node test/replayReader.cjs TRIAL_DIR EMPTY_OUTPUT_DIR
// Offline only. Decisions come from the blind reads, English from the reviewed
// examples. Serve the resulting views instead of page fixtures to test the UI.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { classifyMarks, loadTrialDataset } = require('../src/score');
const { checkSavedStep } = require('../src/checkSavedStep');
const { prepareHandoffs } = require('../src/prepareHandoffs');
const { validLocalStep, localKey } = require('../src/_shared/localStep');

async function main(dir, out) {
  const examples = path.resolve(__dirname, '../../../../global-perspectives-starter/frontend/fixtures/record-views/local');
  const runs = [5, 6, 8, 9];
  const reviews = new Map();
  loadTrialDataset(dir, runs, ({ run, storyId, eventId, itemId, row }) => {
    if (row.yes) reviews.set([run, storyId, eventId, itemId].join(':'), row);
  });
  const outputs = new Map();
  for (const run of runs) {
    for (const handoff of prepareHandoffs(dir, run)) {
      const { storyId, eventId } = handoff.story;
      const key = localKey(handoff.story);
      const file = path.join(examples, key);
      if (!fs.existsSync(file)) continue;
      const example = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Date.parse(handoff.runAt) > Date.parse(example.runAt)) continue;
      const candidates = new Map();
      for (const { item } of handoff.items) {
        const row = reviews.get([run, storyId, eventId, item.itemId].join(':'));
        assert.equal(row?.headline, item.headline, item.itemId);
        assert.equal(row.list[1], item.outlet);
        let label = classifyMarks(row.marks).expected;
        // Reviewed exception: 204 raids across Yemen, no link to the named sites.
        if (run === 5 && item.itemId === '208c478d4b221543') label = 'not_this_story';
        assert(label, 'Needs adjudication: ' + item.itemId);
        assert(!candidates.has(item.headline), 'Ambiguous translation lookup');
        candidates.set(item.headline, { item, label });
      }
      const chat = async ({ step, user }) => {
        const input = JSON.parse(user);
        const { item, label } = candidates.get((input.candidate || input).headline);
        if (step === 'local_verify') {
          assert.equal(input.candidate.outlet, item.outlet);
          return { content: JSON.stringify({ label, evidence: 'Saved reviewer decision' }), finishReason: 'stop' };
        }
        assert.equal(step, 'local_translate');
        const english = example.items.find(x => x.item.itemId === item.itemId);
        assert(english?.translation, 'Missing reviewed translation for ' + item.itemId);
        assert.equal(english.item.headline, item.headline);
        return { content: JSON.stringify({ translation: english.translation }), finishReason: 'stop' };
      };
      const { view, audit } = await checkSavedStep(dir, run, { storyId, eventId, chat, previous: outputs.get(key) });
      assert.equal(audit.length, handoff.items.length);
      assert(validLocalStep(view, key));
      const retry = await checkSavedStep(dir, run, { storyId, eventId, previous: view, chat: () => assert.fail('duplicate check') });
      assert.deepEqual(retry.view, view);
      assert.equal(retry.audit.length, 0);
      outputs.set(key, view);
      if (handoff.runAt === example.runAt) {
        const rows = doc => doc.items.map(x => [x.item.itemId, x.item.headline, x.item.link, x.item.time, x.check, x.translation]).sort();
        assert.deepEqual(rows(view), rows(example));
        assert.deepEqual(view.internationalSources, example.internationalSources);
      }
      console.log(run, eventId.slice(0, 8), audit.length, 'reviewed,', view.items.length, 'kept including prior runs');
    }
  }
  assert.equal(outputs.size, 5);
  for (const [key, view] of outputs) {
    assert.equal(view.runAt, JSON.parse(fs.readFileSync(path.join(examples, key), 'utf8')).runAt);
    const target = path.join(out, key);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(view, null, 2) + '\n', { flag: 'wx' });
  }
}
main(...process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });
