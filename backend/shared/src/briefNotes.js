'use strict';

const notes = require('./notes');
const {s3NoteWriter} = require('./s3NoteWriter');

const BUILDERS = {daily_brief: notes.dailyBriefNote, weekly_brief: notes.weeklyBriefNote};

async function writeBriefNote({subtype, item, lambda, runId, prefix = process.env.NOTES_PREFIX, writer}) {
  if (!prefix) return null;
  try {
    const note = BUILDERS[subtype]({item, producer: {lambda, runId}});
    if (!note) return null;
    const r = await (writer || s3NoteWriter(prefix)).write(subtype, [note]);
    console.log(`[notes] ${subtype}: ${note.subject.id} ${r.appended} appended, ${r.skipped} already stored (${prefix})`);
    return note;
  } catch (e) {
    console.error(`[notes] ${subtype} note not written: ${e.message}`);
    return null;
  }
}

module.exports = {writeBriefNote};
