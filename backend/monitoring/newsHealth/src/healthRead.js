'use strict';

const { lateMarker } = require('./_shared/entriesInbox');
const errText = (e) => String((e && e.message) || e).slice(0, 200);

async function readJson(ports, key) {
  try {
    const r = await ports.readText(key);
    if (!r) return { missing: true };
    return { json: JSON.parse(r.text), at: r.at || null };
  } catch (e) { return { error: errText(e) }; }
}

async function readLines(ports, key) {
  try {
    const r = await ports.readText(key);
    if (!r) return { missing: true };
    return { lines: r.text.split('\n').filter((l) => l.trim()).length, at: r.at || null };
  } catch (e) { return { error: errText(e) }; }
}

async function readEntryLines(ports, key) {
  try {
    const r = await ports.readText(key);
    if (!r) return { missing: true };
    const lines = r.text.split('\n').filter((l) => l.trim());
    const late = lines.filter((l) => { try { return lateMarker(JSON.parse(l).writtenLate) !== null; } catch { return false; } }).length;
    return { lines: lines.length, late, at: r.at || null };
  } catch (e) { return { error: errText(e) }; }
}

module.exports = { readJson, readLines, readEntryLines, errText };
