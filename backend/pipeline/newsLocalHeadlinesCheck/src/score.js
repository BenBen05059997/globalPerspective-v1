'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { prefilterItem } = require('./prefilter');
const { verifyItem, DEFAULT_MODEL, LABELS } = require('./verifier');
const { translateHeadline } = require('./translator');

const BARS = {
  maxWrongPassRate: 0.05,
  maxWrongPassesOn51: 2,
  minTrueItemRecall: 0.90,
  minTrueListRecall: 0.95,
  maxUnsureSameStep: 0,
  maxUnsureReactionRate: 0.125,
  minEventReactionAgreement: 0.85,
  maxPrefilterTrueDrops: 0,
};

// Step 7 measures retention of the fixed copied set, not upstream matcher recall.
// The 1–9 reference and subsequent trial diagnostics must stay distinguishable.
const REFERENCE_RUNS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const REFERENCE = { total: 524, bothTrue: 415, bothWrong: 51, oneTrue: 35, unsureOnly: 23,
  trueListsTotal: 122, trueStepListsTotal: 154 };
const MARKS = new Set(['event', 'follow', 'other', 'unsure']);

function classifyMarks(marks) {
  if (!Array.isArray(marks) || marks.length !== 2 || !marks.every((m) => MARKS.has(m))) return null;
  const s = [...marks].sort();
  if (s[0] === 'event' && s[1] === 'event') return { group: 'both_true', expected: 'same_step', agreed: true };
  if (s[0] === 'follow' && s[1] === 'follow') return { group: 'both_true', expected: 'related_reaction', agreed: true };
  if (s[0] === 'event' && s[1] === 'follow') return { group: 'both_true', expected: 'related_reaction', agreed: false };
  if (s[0] === 'other' && s[1] === 'other') return { group: 'both_wrong', expected: 'not_this_story', agreed: true };
  if (s.includes('event') || s.includes('follow')) return { group: 'one_true', expected: null, agreed: false };
  return { group: 'unsure_only', expected: 'unclear', agreed: true };
}

function loadTrialDataset(trialDir, runs = REFERENCE_RUNS, onReviewed) {
  const seen = new Set();
  const rows = [];
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!runs.length || new Set(runs).size !== runs.length) throw new Error('Expected distinct trial runs');

  for (const r of runs) {
    const readDir = path.join(trialDir, 'read', `run${r}`);
    const runDir = path.join(trialDir, `run${r}`);
    const log = read(path.join(runDir, 'run_log.json'));
    const counted = read(path.join(readDir, 'rows_counted.json'));
    const keys = read(path.join(readDir, 'key.json')).rows;
    const byPair = new Map();
    const stories = new Map();
    const fail = (reason) => { throw new Error(`run${r}: ${reason}`); };
    if (counted.length !== log.pairsScored || Object.keys(keys).length !== counted.length) {
      fail('incomplete review');
    }
    for (const row of counted) {
      const pid = keys[row.where];
      if (!pid || byPair.has(pid) || !classifyMarks(row.marks) || typeof row.yes !== 'boolean') {
        fail(`invalid or duplicate label at ${row.where}`);
      }
      byPair.set(pid, row);
    }

    if (counted.filter((row) => row.yes).length !== log.yes) fail('inconsistent matcher count');
    const before = rows.length;
    const files = fs.readdirSync(runDir).filter((f) => /^handoff\..+\.json$/.test(f)).sort();
    for (const file of files) {
      const doc = read(path.join(runDir, file));
      const { storyId, eventId } = doc.story;
      if (!storyId || !eventId || stories.has(storyId)) fail(`invalid or duplicate story in ${file}`);
      stories.set(storyId, eventId);
      for (const entry of doc.items) {
        const { itemId, outlet, headline } = entry.item;
        const pid = [storyId, eventId, itemId].join(':');
        const row = byPair.get(pid);
        if (!itemId || entry.decision?.pairId !== pid || !row?.yes || row.list[1] !== outlet ||
            row.headline !== headline || seen.has(pid)) fail(`unmatched or duplicate copy ${pid}`);
        seen.add(pid);
        rows.push({
          key: [storyId, eventId, itemId].join('::'),
          run: r,
          story: doc.story,
          internationalSources: doc.internationalSources || [],
          entry,
          marks: row.marks,
          ...classifyMarks(row.marks),
        });
      }
    }
    if (rows.length - before !== log.copiedOut || stories.size !== log.storiesWorked.length ||
        log.storiesWorked.some(id => !stories.has(id))) fail('missing or inconsistent handoffs');
    for (const [pid, row] of byPair) {
      const [storyId, eventId, itemId] = pid.split(':');
      if (stories.get(storyId) !== eventId || row.list[0] !== storyId || !row.list[1] || !itemId) {
        fail(`review does not match step ${pid}`);
      }
      onReviewed?.({ run: r, row, storyId, eventId, itemId });
    }
  }
  return rows;
}

function scorePredictions(dataset, predictionsByKey) {
  const counts = {
    total: dataset.length,
    bothTrue: 0,
    bothTruePassed: 0,
    bothWrong: 0,
    bothWrongPassed: 0,
    oneTrue: 0,
    oneTruePassed: 0,
    unsureOnly: 0,
    unsureSameStep: 0,
    unsureReaction: 0,
    agreedTruePassed: 0,
    agreedTrueExact: 0,
    prefilterDropped: 0,
    prefilterTrueDrops: 0,
    prefilterWrongDrops: 0,
  };

  const trueLists = new Set();
  const trueListsFound = new Set();
  const trueStepLists = new Set();
  const trueStepListsFound = new Set();
  const issues = [];
  const keys = new Set();
  let complete = predictionsByKey.size === dataset.length;
  let validSteps = true;

  for (const row of dataset) {
    const pred = predictionsByKey.get(row.key) || { stage: 'none', label: 'unclear' };
    if (!row.key || keys.has(row.key) || !LABELS.has(pred.label) || pred.valid === false ||
        !(pred.stage === '7b' || (pred.stage === '7a' && pred.label === 'not_this_story'))) complete = false;
    keys.add(row.key);
    const passed = pred.label === 'same_step' || pred.label === 'related_reaction';
    const listKey = JSON.stringify([row.story.storyId, row.entry.item.outlet]);
    const stepListKey = JSON.stringify([row.story.storyId, row.story.eventId, row.entry.item.outlet]);
    const truth = classifyMarks(row.marks);
    if (!row.story.storyId || !row.story.eventId || !row.entry.item.outlet || !truth ||
        truth.group !== row.group || truth.expected !== row.expected || truth.agreed !== row.agreed) validSteps = false;
    if ((row.group === 'both_true' && (!passed || (row.agreed && row.expected !== pred.label))) ||
        (row.group === 'both_wrong' && passed) || pred.stage === 'none' || pred.valid === false) {
      issues.push({ key: row.key, outlet: row.entry.item.outlet, marks: row.marks, expected: row.expected,
        label: pred.label, stage: pred.stage, valid: pred.valid });
    }

    if (pred.stage === '7a') {
      counts.prefilterDropped += 1;
      if (row.group === 'both_true') counts.prefilterTrueDrops += 1;
      if (row.group === 'both_wrong') counts.prefilterWrongDrops += 1;
    }

    if (row.group === 'both_true') {
      counts.bothTrue += 1;
      trueLists.add(listKey);
      trueStepLists.add(stepListKey);
      if (passed) {
        counts.bothTruePassed += 1;
        trueListsFound.add(listKey);
        trueStepListsFound.add(stepListKey);
        if (row.agreed) {
          counts.agreedTruePassed += 1;
          if (pred.label === row.expected) counts.agreedTrueExact += 1;
        }
      }
    } else if (row.group === 'both_wrong') {
      counts.bothWrong += 1;
      if (passed) counts.bothWrongPassed += 1;
    } else if (row.group === 'one_true') {
      counts.oneTrue += 1;
      if (passed) counts.oneTruePassed += 1;
    } else if (row.group === 'unsure_only') {
      counts.unsureOnly += 1;
      if (pred.label === 'same_step') counts.unsureSameStep += 1;
      else if (pred.label === 'related_reaction') counts.unsureReaction += 1;
    }
  }

  const trueListsTotal = trueLists.size;
  const trueListsHit = trueListsFound.size;
  const wrongPassRate = counts.bothWrong ? counts.bothWrongPassed / counts.bothWrong : 0;
  const trueItemRecall = counts.bothTrue ? counts.bothTruePassed / counts.bothTrue : 0;
  const trueListRecall = trueListsTotal ? trueListsHit / trueListsTotal : 0;
  const unsureReactionRate = counts.unsureOnly ? counts.unsureReaction / counts.unsureOnly : 0;
  const eventReactionAgreement = counts.agreedTruePassed ? counts.agreedTrueExact / counts.agreedTruePassed : 0;

  const trueStepListRecall = trueStepLists.size ? trueStepListsFound.size / trueStepLists.size : 0;
  const totals = { ...counts, trueListsTotal, trueListsHit,
    trueStepListsTotal: trueStepLists.size, trueStepListsHit: trueStepListsFound.size };
  const checks = {
    referenceComplete: validSteps && Object.entries(REFERENCE).every(([field, count]) => totals[field] === count),
    predictionsComplete: complete,
    prefilterTrueDrops: counts.prefilterTrueDrops <= BARS.maxPrefilterTrueDrops,
    bothWrong: counts.bothWrongPassed <= BARS.maxWrongPassesOn51 && wrongPassRate <= BARS.maxWrongPassRate,
    bothTrueItemRecall: trueItemRecall >= BARS.minTrueItemRecall,
    bothTrueListRecall: trueListRecall >= BARS.minTrueListRecall,
    bothTrueStepListRecall: trueStepListRecall >= BARS.minTrueListRecall,
    unsureSameStep: counts.unsureSameStep <= BARS.maxUnsureSameStep,
    unsureReaction: unsureReactionRate <= BARS.maxUnsureReactionRate,
    eventReactionAgreement: eventReactionAgreement >= BARS.minEventReactionAgreement,
  };

  return {
    counts: totals,
    issues,
    rates: { wrongPassRate, trueItemRecall, trueListRecall, trueStepListRecall, unsureReactionRate, eventReactionAgreement },
    checks,
    allPass: Object.values(checks).every(Boolean),
  };
}

async function runOfflineScore(dataset, { chat = null, model = process.env.GROK_MODEL || DEFAULT_MODEL, prefilterOnly = false, translate = false } = {}) {
  const predictions = new Map();
  let translated = 0;

  for (const row of dataset) {
    const pre = prefilterItem(row.entry);
    if (!pre.pass) {
      predictions.set(row.key, { stage: '7a', label: 'not_this_story', evidence: pre.reason });
      continue;
    }
    if (prefilterOnly) {
      predictions.set(row.key, { stage: '7a_pass', label: null, evidence: 'prefilter_only' });
      continue;
    }
    if (!chat) throw new Error('runOfflineScore: chat client required unless prefilterOnly=true');
    const v = await verifyItem({
      story: row.story,
      internationalSources: row.internationalSources,
      candidate: row.entry,
      chat,
      model,
    });
    predictions.set(row.key, { stage: '7b', label: v.label, evidence: v.evidence, valid: v.valid });
    if (translate && (v.label === 'same_step' || v.label === 'related_reaction')) {
      const tr = await translateHeadline({ item: row.entry.item, chat, model });
      if (tr.translation) translated += 1;
    }
  }

  const score = scorePredictions(dataset, predictions);
  if (prefilterOnly) {
    // A retained candidate has no verification label yet. Avoid reporting fake passes or misses.
    const { total, bothTrue, bothWrong, prefilterDropped, prefilterTrueDrops, prefilterWrongDrops } = score.counts;
    const { referenceComplete, prefilterTrueDrops: noTrueDrops } = score.checks;
    return {
      counts: { total, bothTrue, bothWrong, prefilterDropped, prefilterTrueDrops, prefilterWrongDrops },
      checks: { referenceComplete, prefilterTrueDrops: noTrueDrops },
      issues: score.issues.filter(row => row.stage === '7a'),
      allPass: false,
      translated,
      predictions,
    };
  }
  return { ...score, translated, predictions };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const trialArgIdx = args.indexOf('--trial-dir');
  const trialDir = trialArgIdx >= 0 ? args[trialArgIdx + 1] : path.resolve(__dirname, '../../../../.board/world-headlines/sources/find/models/out/trial');
  const prefilterOnly = args.includes('--prefilter-only');
  const allowLlm = args.includes('--allow-llm');
  if (!prefilterOnly && !allowLlm) {
    console.error('Refusing to call a live model without --allow-llm (use --prefilter-only for offline Stage 7a check).');
    process.exit(2);
  }
  const dataset = loadTrialDataset(trialDir);
  const { chat } = require('./_shared/llm');
  runOfflineScore(dataset, { prefilterOnly, chat: allowLlm ? chat : null })
    .then((res) => {
      console.log(JSON.stringify({ prefilterOnly, counts: res.counts, rates: res.rates, checks: res.checks, allPass: res.allPass,
        issues: args.includes('--details') ? res.issues : undefined }, null, 2));
      if (!(prefilterOnly ? res.checks.referenceComplete && res.checks.prefilterTrueDrops : res.allPass)) process.exitCode = 1;
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { BARS, classifyMarks, loadTrialDataset, scorePredictions, runOfflineScore };
