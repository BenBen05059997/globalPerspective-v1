'use strict';

const MAX_SHOWN = 10;
const TITLE_MAX = 110;

const cleanTitle = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').replace(/"/g, "'").trim().slice(0, TITLE_MAX);

function pickSpreadEntries(entries, max = MAX_SHOWN) {
  const seen = new Set();
  const list = [];
  for (const e of entries || []) {
    if (!e || !e.topicId || seen.has(e.topicId)) continue;
    seen.add(e.topicId);
    list.push({ topicId: e.topicId, date: String(e.date || ''), title: cleanTitle(e.title) });
  }
  list.sort((a, b) => (a.date === b.date ? (a.topicId < b.topicId ? -1 : 1) : a.date < b.date ? -1 : 1));
  if (list.length <= max) return list;
  const picked = new Set();
  for (let i = 0; i < max; i++) picked.add(Math.round((i * (list.length - 1)) / (max - 1)));
  return [...picked].sort((a, b) => a - b).map((i) => list[i]);
}

module.exports = { pickSpreadEntries };
