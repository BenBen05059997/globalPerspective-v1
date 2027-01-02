'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { prepareHandoffs } = require('./prepareHandoffs');
const { makeHandler } = require('./index');

// One completed collection goes through preparation and checking as a batch.
// Callers explicitly supply a reviewer, and opt in separately to inbox writes.
async function checkSavedRun(dir, run, { chat, model, s3json, dryRun = true, prefix } = {}) {
  if (typeof chat !== 'function') throw new Error('Provide an explicit reviewer');
  if (typeof dryRun !== 'boolean' || (!dryRun && !s3json)) throw new Error('Inbox writes require a store');
  const handoffs = prepareHandoffs(dir, run);
  const file = path.join(dir, 'run' + run, 'run_log.json');
  const log = JSON.parse(fs.readFileSync(file, 'utf8'));
  const expected = new Set(log.storiesWorked);
  if (!log.finishedAt || !expected.size || expected.size !== log.storiesWorked.length ||
      handoffs.length !== expected.size || handoffs.some(h => !expected.delete(h.story.storyId))) {
    throw new Error('Incomplete saved run');
  }
  return makeHandler({ chat, model, s3json, prefix })({ handoffs, dryRun });
}

module.exports = { checkSavedRun };
