'use strict';

const notes = require('./_shared/notes');
const { s3NoteWriter } = require('./_shared/s3NoteWriter');

const NOTES_PREFIX = process.env.NOTES_PREFIX || 'record/shadow/';
const LAMBDA = 'newsThreadAnalysis';

async function writeStoryNote({ item, entries, runId, writer }) {
  try {
    const note = notes.storyAnalysisNote({ item, entries, producer: { lambda: LAMBDA, runId } });
    if (!note) return null;
    const r = await (writer || s3NoteWriter(NOTES_PREFIX)).write('story_analysis', [note]);
    console.log(`[notes] story_analysis: ${item.threadId} ${r.appended} appended, ${r.skipped} already stored (${NOTES_PREFIX})`);
    return note;
  } catch (e) {
    console.error(`[notes] story_analysis note not written: ${e.message}`);
    return null;
  }
}

module.exports = { writeStoryNote, NOTES_PREFIX };
