'use strict';

const { resolveIso3 } = require('./resolveIso3');

const HISTORY_MAX = 90;
const DRIFT_MAX = 90;

function readMode(env = process.env) {
  const v = String(env.NOTES_READS || 'ddb').toLowerCase();
  return v === 'notes' || v === 'compare' ? v : 'ddb';
}

const byAtDesc = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
const copyOf = (n) => n.payload && (n.payload.from === 'archive' || n.payload.from === 'history');
const bare = ({ from, ...rest }) => (from === 'archive' || from === 'history' || from === undefined ? rest : { from, ...rest });
const stored = (n) => ({ ...bare(n.payload), generatedAt: n.at });
const iso3Of = (name) => { const r = resolveIso3(String(name || '').trim()); return r ? r.iso3 : null; };

const ofSubtype = (notes, subtype, kind) => (notes || []).filter((n) => n && n.subtype === subtype && n.payload && n.subject && (!kind || n.subject.kind === kind));
const latest = (list) => list.slice().sort(byAtDesc)[0] || null;

function countryIntelligence(notes, iso3) {
  const n = latest(ofSubtype(notes, 'country', 'country').filter((x) => x.subject.id === iso3 && !copyOf(x)));
  return n ? { ...stored(n), model: n.model } : null;
}

function countryHistory(notes, iso3, max = HISTORY_MAX) {
  const perDay = new Map();
  for (const n of ofSubtype(notes, 'country', 'country').filter((x) => x.subject.id === iso3)) {
    const cur = perDay.get(n.date);
    if (!cur || n.at > cur.at) perDay.set(n.date, n);
  }
  const KEYS = ['riskLevel', 'riskScore', 'dimensions', 'lead', 'trajectory', 'headline'];
  return [...perDay.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, max).map((n) => {
    const row = { countryName: n.payload.countryName, dateKey: n.date };
    for (const k of KEYS) if (n.payload[k] !== undefined) row[k] = n.payload[k];
    row.generatedAt = n.at;
    return row;
  });
}

const driftRow = (n) => stored(n);

function countryDrift(notes, iso3, max = DRIFT_MAX) {
  const perDay = new Map();
  for (const n of ofSubtype(notes, 'drift', 'country').filter((x) => x.subject.id === iso3 && x.payload.asOf)) {
    const cur = perDay.get(n.payload.asOf);
    if (!cur || n.at > cur.at) perDay.set(n.payload.asOf, n);
  }
  return [...perDay.values()].sort((a, b) => (a.payload.asOf < b.payload.asOf ? 1 : a.payload.asOf > b.payload.asOf ? -1 : 0)).slice(0, max).map(driftRow);
}

function storyDrift(notes, threadId) {
  const perDay = new Map();
  for (const n of ofSubtype(notes, 'drift', 'story').filter((x) => x.subject.id === threadId && x.payload.asOf)) {
    const cur = perDay.get(n.payload.asOf);
    if (!cur || n.at > cur.at) perDay.set(n.payload.asOf, n);
  }
  const n = [...perDay.values()].sort((a, b) => (a.payload.asOf < b.payload.asOf ? 1 : -1))[0];
  return n ? driftRow(n) : null;
}

function storyAnalysis(notes, threadId) {
  const n = latest(ofSubtype(notes, 'story_analysis', 'story').filter((x) => x.subject.id === threadId));
  return n ? { ...stored(n), threadId, ...(n.iso3.length ? { iso3: n.iso3 } : {}), model: n.model } : null;
}

function threadHistory(analysisNotes, historyNotes, threadId) {
  const perDay = new Map();
  const add = (n, row) => { const cur = perDay.get(n.date); if (!cur || n.at > cur.at) perDay.set(n.date, { at: n.at, row }); };
  for (const n of ofSubtype(analysisNotes, 'story_analysis', 'story').filter((x) => x.subject.id === threadId)) {
    const p = n.payload;
    add(n, { threadId, dateKey: n.date, threadTitle: p.threadTitle, trajectory: p.trajectory, riskScore: p.riskScore, dimensions: p.dimensions, lead: p.lead, entryCount: p.entryCount, generatedAt: n.at });
  }
  for (const n of ofSubtype(historyNotes, 'story_history', 'story').filter((x) => x.subject.id === threadId)) {
    const p = n.payload;
    add(n, { threadId, dateKey: p.dateKey || n.date, threadTitle: p.threadTitle, trajectory: p.trajectory, riskScore: p.riskScore, dimensions: p.dimensions, lead: p.lead, entryCount: p.entryCount, generatedAt: n.at });
  }
  return [...perDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, v]) => v.row);
}

function countryFacts(notes, iso3) {
  const n = latest(ofSubtype(notes, 'country_facts', 'country').filter((x) => x.subject.id === iso3));
  return n ? { ...n.payload, lastUpdatedAt: n.at } : null;
}

function driftFeed(notes) {
  const perKey = new Map();
  for (const n of ofSubtype(notes, 'drift').filter((x) => x.payload.asOf)) {
    const key = `${n.subject.kind}|${n.subject.id}|${n.payload.asOf}`;
    const cur = perKey.get(key);
    if (!cur || n.at > cur.at) perKey.set(key, n);
  }
  return [...perKey.values()].map((n) => ({
    scope: n.subject.kind === 'story' ? 'thread' : 'country',
    name: n.subject.kind === 'story' ? n.subject.id : (n.payload.countryName || n.subject.id),
    asOf: n.payload.asOf, row: driftRow(n),
  }));
}

function makeNoteReader({ s3json, prefix = 'record/', ttlMs = 300000, now = Date.now, batch = 24 }) {
  const cache = new Map();
  async function load(subtype, days) {
    const manifest = await s3json.getJson(`${prefix}notes/${subtype}/manifest.json`);
    const list = (manifest && Array.isArray(manifest.days) ? manifest.days : []).slice().sort();
    const use = days ? list.slice(-days) : list;
    const out = [];
    for (let i = 0; i < use.length; i += batch) {
      const parts = await Promise.all(use.slice(i, i + batch).map((d) => s3json.getLines(`${prefix}notes/${subtype}/${d}.jsonl`)));
      for (const p of parts) out.push(...p.lines);
    }
    return out;
  }
  function all(subtype, days) {
    const key = `${subtype}|${days || ''}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.promise;
    const promise = load(subtype, days).catch((e) => { cache.delete(key); throw e; });
    cache.set(key, { at: now(), promise });
    return promise;
  }
  return { all, clear: () => cache.clear() };
}

function s3NoteReader({ bucket = process.env.WORLD_BUCKET || 'globalperspective-world-280362093938', prefix = process.env.NOTES_READ_PREFIX || 'record/', region = process.env.AWS_REGION || 'ap-northeast-1', ttlMs }) {
  const { S3Client, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
  const { makeS3Json } = require('./s3json');
  return makeNoteReader({ s3json: makeS3Json({ client: new S3Client({ region }), GetObjectCommand, PutObjectCommand, bucket }), prefix, ttlMs });
}

function diff(a, b) {
  const norm = (v, key) => {
    if (Array.isArray(v)) { const out = v.map((x) => norm(x)); return key === 'iso3' ? out.slice().sort() : out; }
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined && k !== 'ttl').map((k) => [k, norm(v[k], k)]));
    return v;
  };
  const na = norm(a === undefined ? null : a);
  const nb = norm(b === undefined ? null : b);
  if (JSON.stringify(na) === JSON.stringify(nb)) return '';
  const where = (p, q, path) => {
    if (JSON.stringify(p) === JSON.stringify(q)) return null;
    if (Array.isArray(p) && Array.isArray(q)) {
      if (p.length !== q.length) return `${path}.length ddb=${p.length} notes=${q.length}`;
      for (let i = 0; i < p.length; i += 1) { const w = where(p[i], q[i], `${path}[${i}]`); if (w) return w; }
    }
    if (p && q && typeof p === 'object' && typeof q === 'object' && !Array.isArray(p) && !Array.isArray(q)) {
      for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) { const w = where(p[k], q[k], `${path}.${k}`); if (w) return w; }
    }
    return `${path} ddb=${JSON.stringify(p)?.slice(0, 100)} notes=${JSON.stringify(q)?.slice(0, 100)}`;
  };
  return where(na, nb, '$');
}

async function viaMode({ mode, label, fromDdb, fromNotes, normalise = (x) => x, log = console }) {
  if (mode === 'notes') return fromNotes();
  const out = await fromDdb();
  if (mode === 'compare') {
    try {
      const d = diff(normalise(out), normalise(await fromNotes()));
      if (d) log.warn(`[notes-compare] ${label}: ${d}`); else log.info(`[notes-compare] ${label}: same`);
    } catch (e) { log.warn(`[notes-compare] ${label}: notes read failed: ${e.message}`); }
  }
  return out;
}

function lambdaSource({ env = process.env, log = console, ttlMs = Number(env.NOTES_CACHE_SECONDS || '60') * 1000, reader } = {}) {
  const mode = readMode(env);
  let live = reader || null;
  const notes = { all: (...a) => (live || (live = s3NoteReader({ ttlMs }))).all(...a) };
  return {
    mode, notes,
    reset: () => { if (!reader) live = null; },
    via: (label, fromDdb, fromNotes, normalise) => viaMode({ mode, label, fromDdb, fromNotes, normalise, log }),
  };
}

function rowReaders(src, ddbGet) {
  return {
    country: (name) => src.via(`COUNTRY_INTELLIGENCE ${name}`, () => ddbGet(`COUNTRY#${name}`, 'COUNTRY_INTELLIGENCE'), async () => {
      const iso3 = iso3Of(name);
      const row = iso3 && countryIntelligence(await src.notes.all('country'), iso3);
      return row && row.countryName === name ? { PK: `COUNTRY#${name}`, SK: 'COUNTRY_INTELLIGENCE', ...row } : null;
    }),
    thread: (threadId) => src.via(`THREAD_ANALYSIS ${threadId}`, () => ddbGet(`THREAD#${threadId}`, 'THREAD_ANALYSIS'), async () => {
      const row = storyAnalysis(await src.notes.all('story_analysis'), threadId);
      return row ? { PK: `THREAD#${threadId}`, SK: 'THREAD_ANALYSIS', ...row } : null;
    }),
  };
}

module.exports = {
  s3NoteReader, viaMode, lambdaSource, rowReaders,
  readMode, iso3Of, makeNoteReader,
  countryIntelligence, countryHistory, countryDrift, storyDrift, storyAnalysis, threadHistory, countryFacts, driftFeed,
};
