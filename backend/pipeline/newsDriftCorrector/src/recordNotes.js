'use strict';

const notes = require('./_shared/notes');
const { s3NoteWriter } = require('./_shared/s3NoteWriter');
const { resolveIso3 } = require('./_shared/resolveIso3');

const NOTES_PREFIX = process.env.NOTES_PREFIX || 'record/shadow/';
const LAMBDA = 'newsDriftCorrector';

async function writeDriftNote({ country, item, model, runId, writer }) {
  try {
    const resolved = resolveIso3(country);
    if (!resolved) { console.warn(`[notes] drift note skipped: no ISO3 for "${country}"`); return null; }
    const note = notes.driftNote({ item, iso3: resolved.iso3, model, producer: { lambda: LAMBDA, runId } });
    const r = await (writer || s3NoteWriter(NOTES_PREFIX)).write('drift', [note]);
    console.log(`[notes] drift: ${resolved.iso3} ${item.asOf} ${r.appended} appended, ${r.skipped} already stored (${NOTES_PREFIX})`);
    return note;
  } catch (e) {
    console.error(`[notes] drift note not written: ${e.message}`);
    return null;
  }
}

async function writeStoryDriftNote({ threadId, item, model, runId, writer }) {
  try {
    const note = notes.storyDriftNote({ item, threadId, model, producer: { lambda: LAMBDA, runId } });
    const r = await (writer || s3NoteWriter(NOTES_PREFIX)).write('drift', [note]);
    console.log(`[notes] drift: story ${threadId} ${item.asOf} ${r.appended} appended, ${r.skipped} already stored (${NOTES_PREFIX})`);
    return note;
  } catch (e) {
    console.error(`[notes] story drift note not written: ${e.message}`);
    return null;
  }
}

module.exports = { writeDriftNote, writeStoryDriftNote, NOTES_PREFIX };
