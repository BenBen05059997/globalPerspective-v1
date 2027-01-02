'use strict';

const { prepareHandoffs } = require('./prepareHandoffs');
const { processHandoff } = require('./index');

// Local only. Restore decisions omitted by story-wide deduplication before
// selecting a dated update. Callers supply the reviewer explicitly.
async function checkSavedStep(dir, run, { storyId, eventId, chat, model, previous }) {
  if (typeof chat !== 'function') throw new Error('Provide an explicit reviewer');
  const handoff = prepareHandoffs(dir, run).find(({ story }) =>
    story.storyId === storyId && story.eventId === eventId);
  if (!handoff) throw new Error('Step missing from saved run');
  return processHandoff(handoff, { chat, model, previous });
}

module.exports = { checkSavedStep };
