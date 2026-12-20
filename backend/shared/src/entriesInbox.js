'use strict';

const MAX_ARCHIVE_ENTRIES = 50;
const MAX_AI_CHARS = 1500;
const TODAY_WINDOW_MS = 24 * 60 * 60 * 1000;
const OWN_FIELDS = ['inboxId', 'batch', 'n', 'latest', 'run'];
const LATEST_FIELDS = ['urgency', 'urgencyReason', 'significance', 'x_trending', 'primaryCountry', 'mentionedCountries'];

function trimSummary(text) {
  const head = text.slice(0, MAX_AI_CHARS);
  if (text[MAX_AI_CHARS] === '\n') return head.trimEnd();
  const nl = head.lastIndexOf('\n');
  if (nl >= MAX_AI_CHARS / 3) return head.slice(0, nl).trimEnd();
  const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (end >= MAX_AI_CHARS / 3) return head.slice(0, end + 1);
  const sp = head.lastIndexOf(' ');
  return `${(sp > 0 ? head.slice(0, sp) : head).trimEnd()}...`;
}

function trimAi(entry) {
  if (!entry.ai) return entry;
  const trimmed = {};
  for (const [k, v] of Object.entries(entry.ai)) {
    if (typeof v !== 'string' || v.length <= MAX_AI_CHARS || (v.length <= MAX_AI_CHARS + 3 && v.endsWith('...'))) trimmed[k] = v;
    else trimmed[k] = k === 'summary' ? trimSummary(v) : `${v.slice(0, MAX_AI_CHARS)}...`;
  }
  return { ...entry, ai: trimmed };
}

function mergeArchiveDay(existing, fresh, { cap = MAX_ARCHIVE_ENTRIES, keep = () => true } = {}) {
  const ids = new Set(fresh.map((e) => e.topicId));
  return [...existing.filter((e) => !ids.has(e.topicId) && keep(e)), ...fresh].map(trimAi).slice(-cap);
}

function inboxLines(entries, { batch, selection = null } = {}) {
  if (typeof batch !== 'string' || !Number.isFinite(Date.parse(batch))) throw new Error('entriesInbox: a batch time is required');
  const topics = (selection && selection.topics) || {};
  const run = selection && selection.run ? selection.run : null;
  return entries.map(trimAi).map((e, n) => {
    const t = topics[e.topicId] || null;
    const latest = t ? Object.fromEntries(LATEST_FIELDS.filter((k) => t[k] !== undefined).map((k) => [k, t[k]])) : null;
    if (latest && Array.isArray(t.sources) && t.sources.length > (Array.isArray(e.sources) ? e.sources.length : 0)) latest.sources = t.sources;
    return { ...e, inboxId: `${batch}|${n}`, batch, n, ...(latest && Object.keys(latest).length ? { latest } : {}), ...(run ? { run } : {}) };
  });
}

function lateMarker(m) {
  const ok = (t) => typeof t === 'string' && Number.isFinite(Date.parse(t));
  return m && typeof m === 'object' && ok(m.writtenAt) && ok(m.slot) ? { writtenAt: new Date(Date.parse(m.writtenAt)).toISOString(), slot: new Date(Date.parse(m.slot)).toISOString() } : null;
}

function entryOfLine(line) {
  const out = {};
  for (const [k, v] of Object.entries(line || {})) if (!OWN_FIELDS.includes(k)) out[k] = v;
  return out;
}

function batchesOf(lines) {
  const out = [];
  const at = new Map();
  for (const [i, l] of (lines || []).entries()) {
    if (!l || typeof l !== 'object') continue;
    const key = typeof l.batch === 'string' ? l.batch : `line-${i}`;
    if (!at.has(key)) { at.set(key, out.length); out.push({ batch: key, lines: [] }); }
    out[at.get(key)].lines.push(l);
  }
  return out;
}

function replayDay(lines, { cap = MAX_ARCHIVE_ENTRIES } = {}) {
  let list = [];
  let updatedAt = null;
  for (const b of batchesOf(lines)) {
    list = mergeArchiveDay(list, b.lines.map(entryOfLine), { cap });
    updatedAt = b.batch;
  }
  return { entries: list, updatedAt };
}

function replayToday(lines, { cap = MAX_ARCHIVE_ENTRIES } = {}) {
  let list = [];
  let updatedAt = null;
  for (const b of batchesOf(lines)) {
    const cutoff = Date.parse(b.batch) - TODAY_WINDOW_MS;
    list = mergeArchiveDay(list, b.lines.map(entryOfLine), { cap, keep: (e) => Date.parse(e.archivedAt) > cutoff });
    updatedAt = b.batch;
  }
  return { entries: list, updatedAt };
}

function latestSelection(lines) {
  const batches = batchesOf(lines);
  const b = batches[batches.length - 1];
  if (!b) return null;
  const withRun = b.lines.find((l) => l.run && Number.isFinite(l.run.of));
  if (!withRun || withRun.run.of !== b.lines.length) return null;
  return { batch: b.batch, run: withRun.run, topicIds: b.lines.map((l) => l.topicId), lines: b.lines };
}

module.exports = { MAX_ARCHIVE_ENTRIES, MAX_AI_CHARS, TODAY_WINDOW_MS, LATEST_FIELDS, lateMarker, trimAi, trimSummary, mergeArchiveDay, inboxLines, entryOfLine, batchesOf, replayDay, replayToday, latestSelection };
