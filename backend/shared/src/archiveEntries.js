'use strict';

const { keepDayZero, archiveRowKey } = require('./dayZero');

const warnFailedRead = (key, err) => console.warn(`Failed to read ${key}:`, err.message);

async function readArchiveEntries({ days, getRow, project, onError = warnFailedRead }) {
  const entries = [];
  const now = new Date();

  for (let i = 0; i <= days; i++) {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - i);

    const key = i === 0 ? 'today-archive' : archiveRowKey(date);
    const dateStr = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;

    try {
      const { Item } = await getRow(key);
      if (Item && Array.isArray(Item.entries)) {
        for (const e of (i === 0 ? keepDayZero(Item.entries) : Item.entries)) {
          const row = project(e, dateStr);
          if (row) entries.push(row);
        }
      }
    } catch (err) {
      onError(key, err);
    }
  }

  return entries;
}

module.exports = { readArchiveEntries };
