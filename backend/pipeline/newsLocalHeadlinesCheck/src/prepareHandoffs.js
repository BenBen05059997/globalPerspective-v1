'use strict';

// The trial suppresses repeats across a whole story. A passage to another
// update still needs its own check. Never transfer a previous verdict.
// node src/prepareHandoffs.js /path/to/trial 10 > run10.for-check.json
const fs = require('node:fs');
const path = require('node:path');

function prepareRun(handoffs, decisions, collected, previousPairs) {
  const current = new Map();
  const byPair = new Set(previousPairs);
  for (const handoff of handoffs) {
    const { storyId, eventId } = handoff.story;
    const step = `${storyId}:${eventId}`;
    if (current.has(step)) throw new Error('Duplicate step in run');
    current.set(step, { ...handoff, items: [...handoff.items] });
    for (const { item } of handoff.items) byPair.add(`${step}:${item.itemId}`);
  }
  const pending = decisions.filter(d => d.decision === 'yes' && !byPair.has(d.pairId));
  const needed = new Set(pending.map(d => d.itemId));
  const sources = new Map();
  for (const item of collected) {
    if (!needed.has(item.itemId)) continue;
    if (sources.has(item.itemId)) throw new Error('Duplicate collected item');
    sources.set(item.itemId, item);
  }
  for (const decision of pending) {
    const { storyId, eventId, itemId, pairId, wordHit, matchedTerms } = decision;
    if (byPair.has(pairId)) throw new Error('Duplicate decision');
    const step = `${storyId}:${eventId}`;
    const target = current.get(step);
    const row = sources.get(itemId);
    if (!target || pairId !== `${step}:${itemId}` || !row?.storyIds.includes(storyId)
      || !target.outlets.some(o => o.outlet === row.outlet && o.country === row.country)
      || decision.model !== target.model || decision.instruction !== target.instruction
      || decision.cut !== target.cut || !Number.isFinite(decision.probability)
      || decision.probability < target.cut || decision.cutOff) {
      throw new Error(`Unverified candidate association: ${pairId}`);
    }
    const { country, outlet, kind, officialVoice, language, headline, textUnder, link, time, timeSource, undated } = row;
    target.items.push({
      item: { itemId, country, outlet, kind, officialVoice, language, headline, textUnder, link, time, timeSource, undated, wordHit, matchedTerms },
      decision,
    });
    byPair.add(pairId);
  }
  return [...current.values()];
}

function prepareHandoffs(dir, run, { snapshot = false } = {}) {
  if (!Number.isInteger(run) || run < 1) throw new Error('Expected a positive run number');
  const lines = (file, distinct = false) => {
    const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
    return (distinct ? [...new Set(rows)] : rows).map(line => JSON.parse(line));
  };
  const decisions = n => lines(path.join(dir, 'run' + n, 'decisions.jsonl'));
  const previous = new Set();
  for (let i = 1; !snapshot && i < run; i++) {
    for (const d of decisions(i)) if (d.decision === 'yes') previous.add(d.pairId);
  }
  const root = path.join(dir, 'run' + run);
  const handoffs = fs.readdirSync(root).filter(name => /^handoff\..+\.json$/.test(name)).sort()
    .map(name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')));
  // A standalone publication has no earlier inbox. Reconstruct every yes
  // from this collection, including items the trial copied on an earlier day.
  if (snapshot) {
    for (const handoff of handoffs) handoff.items = [];
  }
  return prepareRun(handoffs, decisions(run), lines(path.join(root, 'collect', 'collected.jsonl'), snapshot), previous);
}

if (require.main === module) {
  const [dir, run] = process.argv.slice(2);
  console.log(JSON.stringify({ handoffs: prepareHandoffs(dir, Number(run)) }));
}
module.exports = { prepareRun, prepareHandoffs };
