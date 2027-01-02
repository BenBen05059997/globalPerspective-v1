'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { classifyMarks, loadTrialDataset, scorePredictions, runOfflineScore } = require('../src/score');
const { coverage } = require('../src/trialCoverage');

// Reproduce the reference denominators without shipping any trial files.
function reference() {
  const predictions = new Map();
  const rows = Array.from({ length: 524 }, (_, i) => {
    const key = String(i);
    const marks = i < 415 ? ['event', 'event'] : i < 466 ? ['other', 'other']
      : i < 501 ? ['event', 'other'] : ['unsure', 'other'];
    const truth = classifyMarks(marks);
    predictions.set(key, { stage: '7b', label: truth.expected || 'unclear' });
    const story = { storyId: 'story', eventId: i >= 122 && i < 154 ? 'second' : 'first' };
    return { key, story, entry: { item: { outlet: 'paper' + (i % 122) } }, marks, ...truth };
  });
  return { rows, predictions };
}

test('a single row, missing verdicts and invalid replies cannot certify the copied reference', () => {
  const { rows, predictions } = reference();
  assert.equal(scorePredictions(rows, predictions).allPass, true);
  assert.equal(scorePredictions([rows[0]], new Map([['0', predictions.get('0')]])).allPass, false);
  predictions.delete('500');
  assert.equal(scorePredictions(rows, predictions).allPass, false);
  predictions.set('500', { stage: '7b', label: 'unclear', valid: false });
  assert.equal(scorePredictions(rows, predictions).allPass, false);
  predictions.set('500', { stage: '7a_pass', label: 'same_step' });
  assert.equal(scorePredictions(rows, predictions).checks.predictionsComplete, false);
});

test('a match for the first step cannot hide losses on another step with the same outlet', () => {
  const { rows, predictions } = reference();
  for (let i = 122; i < 146; i++) predictions.set(String(i), { stage: '7b', label: 'unclear' });
  predictions.set('415', { stage: '7b', label: 'same_step' });
  const result = scorePredictions(rows, predictions);
  assert.equal(result.rates.trueListRecall, 1);
  assert.equal(result.rates.trueStepListRecall, 130 / 154);
  assert.equal(result.checks.bothTrueItemRecall, true);
  assert.equal(result.checks.bothTrueStepListRecall, false);
  assert.equal(result.allPass, false);
  assert.equal(result.issues.length, 25);
  assert.deepEqual(result.issues.at(-1).marks, ['other', 'other']);
});

test('prefilter-only does not treat retained candidates as verified events', async () => {
  const { rows } = reference();
  rows[0].entry.item.headline = 'Candidate';
  const score = await runOfflineScore([rows[0]], { prefilterOnly: true });
  assert.equal(score.predictions.get('0').label, null);
  assert.deepEqual(score.issues, []);
  assert.equal(score.allPass, false);
});

function trial(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-score-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const save = (file, value) => fs.writeFileSync(path.join(dir, file), JSON.stringify(value));
  for (const r of [1, 2]) {
    const eventId = 'event' + r;
    const pairId = 's:' + eventId + ':a';
    fs.mkdirSync(path.join(dir, 'read', 'run' + r), { recursive: true });
    fs.mkdirSync(path.join(dir, 'run' + r));
    const item = { itemId: 'a', outlet: 'P', headline: 'Headline' };
    save(`run${r}/run_log.json`, { pairsScored: 3, yes: r === 1 ? 2 : 1, copiedOut: r === 1 ? 1 : 0, storiesWorked: ['s'] });
    save(`run${r}/handoff.s.json`, { story: { storyId: 's', eventId },
      items: r === 1 ? [{ item, decision: { pairId } }] : [] });
    save(`read/run${r}/key.json`, { rows: { a: pairId, b: 's:' + eventId + ':b', c: 's:' + eventId + ':c' } });
    save(`read/run${r}/rows_counted.json`, [
      { where: 'a', list: ['s', 'P'], marks: ['event', 'event'], headline: 'Headline', yes: true },
      { where: 'b', list: ['s', 'Q'], marks: ['other', 'other'], yes: r === 1 },
      { where: 'c', list: ['s', 'R'], marks: r === 1 ? ['follow', 'follow'] : ['unsure', 'other'], yes: false },
    ]);
  }
  return { dir, save };
}

test('trial report separates pooled, per-step, matched, copied, negative and unresolved lists', (t) => {
  const { dir } = trial(t);
  const { storyOutlet, stepOutlet } = coverage(dir, 2);
  assert.equal(storyOutlet.relevant, 2);
  assert.equal(storyOutlet.matched, 1);
  assert.equal(storyOutlet.details.missed[0].outlet, 'R');
  assert.equal(storyOutlet.details.falsePasses[0].outlet, 'Q');
  assert.equal(stepOutlet.relevant, 3);
  assert.equal(stepOutlet.matched, 2);
  assert.equal(stepOutlet.copied, 1);
  assert.equal(stepOutlet.details.matchedWithoutCopy[0].eventId, 'event2');
  assert.equal(stepOutlet.unresolved, 1);
});

test('stop on missing runs, mis-keyed reviews, invalid marks or missing handoffs', (t) => {
  const { dir, save } = trial(t);
  assert.throws(() => loadTrialDataset(dir, [3]), /ENOENT/);
  assert.throws(() => loadTrialDataset(dir, [1, 1]), /distinct/);
  assert.equal(classifyMarks(['event', 'missing']), null);
  assert.equal(classifyMarks(['event', 'follow', 'other']), null);
  save('read/run1/key.json', { rows: { a: 's:wrong:a', b: 's:event1:b', c: 's:event1:c' } });
  assert.throws(() => loadTrialDataset(dir, [1]), /unmatched/);
  fs.unlinkSync(path.join(dir, 'run2/handoff.s.json'));
  assert.throws(() => loadTrialDataset(dir, [2]), /handoffs/);
});
