'use strict';

const DRAWN = 'drawn';
const THREAD = 'thread';

const keyOf = (pk, sk) => `${pk}|${sk}`;
const plain = (o) => JSON.parse(JSON.stringify(o));

function drawnLine(row) {
  if (!row || typeof row.PK !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(String(row.SK))) throw new Error('forecastsInbox: a forecast row needs PK and a day SK');
  return { type: DRAWN, inboxId: `${keyOf(row.PK, row.SK)}|${DRAWN}`, day: row.SK, row: plain(row) };
}

function threadLine({ PK, SK, threadId, was, at }) {
  if (!PK || !SK || !threadId || !at) throw new Error('forecastsInbox: a thread line needs PK, SK, threadId and at');
  return { type: THREAD, inboxId: `${keyOf(PK, SK)}|${THREAD}|${at}`, day: SK, PK, SK, threadId: String(threadId), was: was || 'none', at };
}

function replay(lines) {
  const rows = new Map();
  let orphans = 0;
  for (const l of lines || []) {
    if (!l || typeof l !== 'object') continue;
    if (l.type === DRAWN && l.row) {
      const k = keyOf(l.row.PK, l.row.SK);
      if (!rows.has(k)) rows.set(k, plain(l.row));
    } else if (l.type === THREAD) {
      const row = rows.get(keyOf(l.PK, l.SK));
      if (!row) { orphans += 1; continue; }
      row.threadId = l.threadId;
      if (row.drawnThreadId === undefined) row.drawnThreadId = l.was;
    }
  }
  return { rows: [...rows.values()], orphans };
}

module.exports = { drawnLine, threadLine, replay };
