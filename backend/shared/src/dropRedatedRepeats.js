'use strict';

function dropRedatedRepeats(entries) {
  if (!Array.isArray(entries)) return entries;
  const earliest = new Map();
  for (const e of entries) {
    const key = String(e?.title || '').trim().toLowerCase();
    if (!key) continue;
    const prev = earliest.get(key);
    if (!prev || String(e.date || '') < String(prev.date || '')) earliest.set(key, e);
  }
  return entries.filter((e) => {
    const key = String(e?.title || '').trim().toLowerCase();
    return !key || earliest.get(key) === e;
  });
}

module.exports = { dropRedatedRepeats };
