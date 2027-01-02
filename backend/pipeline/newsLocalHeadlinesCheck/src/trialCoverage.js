'use strict';

// Read-only comparison of all reviewed candidates and actual copies.
// Usage: node src/trialCoverage.js /path/to/trial 10 [--details]
const { classifyMarks, loadTrialDataset } = require('./score');

function coverage(trialDir, through) {
  if (!Number.isInteger(through) || through < 1) throw new Error('Expected a positive final run number');
  const pooled = new Map();
  const perStep = new Map();
  let reviewed = 0;
  function group(map, key) {
    if (!map.has(key)) map.set(key, { negativesOnly: true });
    return map.get(key);
  }
  const runs = Array.from({ length: through }, (_, i) => i + 1);
  const copies = loadTrialDataset(trialDir, runs, ({ run, row, storyId, eventId, itemId }) => {
    reviewed++;
    const { group: label } = classifyMarks(row.marks);
    const outlet = row.list[1];
    const sample = { run, storyId, eventId, itemId, outlet, marks: row.marks, probability: row.probability };
    for (const list of [group(pooled, JSON.stringify([storyId, outlet])),
      group(perStep, JSON.stringify([storyId, eventId, outlet]))]) {
      if (label !== 'both_wrong') list.negativesOnly = false;
      if (row.yes) list.passed ||= sample;
      if (label === 'both_true') {
        if (!list.relevant || sample.probability > list.relevant.probability) list.relevant = sample;
        if (row.yes) list.matched ||= sample;
      }
    }
  });
  for (const { group: label, story, entry } of copies) {
    if (label !== 'both_true') continue;
    pooled.get(JSON.stringify([story.storyId, entry.item.outlet])).copied = true;
    perStep.get(JSON.stringify([story.storyId, story.eventId, entry.item.outlet])).copied = true;
  }
  return { through, reviewed, copies: copies.length, storyOutlet: summarize(pooled), stepOutlet: summarize(perStep) };
}

function summarize(map) {
  const details = { missed: [], falsePasses: [], matchedWithoutCopy: [] };
  const counts = { relevant: 0, matched: 0, copied: 0, negatives: 0, falsePasses: 0, unresolved: 0 };
  for (const list of map.values()) {
    if (list.relevant) {
      counts.relevant++;
      if (list.matched) counts.matched++;
      else details.missed.push(list.relevant);
      if (list.copied) counts.copied++;
      else if (list.matched) details.matchedWithoutCopy.push(list.matched);
    } else if (list.negativesOnly) {
      counts.negatives++;
      if (list.passed) {
        counts.falsePasses++;
        details.falsePasses.push(list.passed);
      }
    } else counts.unresolved++;
  }
  return { ...counts, details };
}

if (require.main === module) {
  const [trialDir, through, flag] = process.argv.slice(2);
  const results = coverage(trialDir, Number(through));
  console.log(JSON.stringify(results, (key, value) => key === 'details' && flag !== '--details' ? undefined : value, 2));
}

module.exports = { coverage };
