'use strict';

const { resolveIso3 } = require('./resolveIso3');

const VIEWS = 'record/views';
const MODES = ['ddb', 'record', 'compare'];
const MAX_VIEW_AGE_MS = 9 * 60 * 60 * 1000;
const TODAY_SOURCES = 3;
const THREAD_TTL_DAYS = 90;
const ID = /^[A-Za-z0-9_-]{1,200}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LATEST_ONLY = ['urgency', 'urgencyReason', 'significance', 'x_trending', 'primaryCountry', 'mentionedCountries'];
const VIEW_ONLY = ['eventId', 'latest', 'notes'];

function readMode(env = process.env) {
  const v = String((env && env.RECORD_READS) || 'ddb').trim().toLowerCase();
  return MODES.includes(v) ? v : 'ddb';
}

const without = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));
const usableToday = (view) => Boolean(view && view.schemaVersion === 1 && Array.isArray(view.entries));

function latestItemOfView(view) {
  if (!usableToday(view) || !view.latest || !Array.isArray(view.latest.topicIds)) return null;
  const byId = new Map(view.entries.map((e) => [e.topicId, e]));
  const entries = view.latest.topicIds.map((id) => byId.get(id));
  if (!entries.length || entries.some((e) => !e)) return null;
  const topics = entries.map((e) => ({
    ...without(e, [...VIEW_ONLY, 'archivedAt', 'generationId', 'ai']),
    id: e.topicId,
    ...Object.fromEntries(Object.entries(e.latest || {}).filter(([k]) => LATEST_ONLY.includes(k))),
    ...(Array.isArray(e.latest && e.latest.sources) ? { sources: e.latest.sources } : {}),
  }));
  const { latest } = view;
  return {
    id: 'latest', topics, model: latest.model, limit: latest.limit, updatedAt: latest.updatedAt, generationId: latest.generationId,
    status: 'active', generatedYear: latest.generatedYear, generatedDate: latest.generatedDate,
  };
}

function todayArchiveItemOfView(view) {
  if (!usableToday(view)) return null;
  return {
    id: 'today-archive',
    entries: view.entries.map((e) => ({ ...without(e, VIEW_ONLY), sources: (e.sources || []).slice(0, TODAY_SOURCES) })),
    updatedAt: view.updatedAt,
  };
}

function threadAnalysisRowOfView(storyView, threadId) {
  const a = storyView && !storyView.aliasOf && storyView.analysis;
  if (!a || typeof a !== 'object') return null;
  const row = without(a, ['driftNote', 'model', 'iso3']);
  const at = Date.parse(row.generatedAt);
  return {
    PK: `THREAD#${threadId}`, SK: 'THREAD_ANALYSIS', ...row, threadId,
    ...(Array.isArray(a.iso3) && a.iso3.length ? { iso3: a.iso3 } : {}),
    ...(a.model ? { model: a.model } : {}),
    ...(Number.isFinite(at) ? { ttl: Math.floor(at / 1000) + THREAD_TTL_DAYS * 86400 } : {}),
  };
}

function countryIntelligenceRowOfView(countryView, name) {
  const i = countryView && countryView.intelligence;
  if (!i || typeof i !== 'object' || i.countryName !== name) return null;
  return { PK: `COUNTRY#${name}`, SK: 'COUNTRY_INTELLIGENCE', ...i };
}

function diffValues(a, b, { ignore = [], max = 20 } = {}) {
  const out = [];
  const short = (v) => (v === undefined ? undefined : String(JSON.stringify(v)).slice(0, 80));
  const walk = (x, y, path) => {
    if (out.length >= max) return;
    if (x === y) return;
    const ox = x && typeof x === 'object';
    const oy = y && typeof y === 'object';
    if (ox && oy && Array.isArray(x) === Array.isArray(y)) {
      const keys = Array.isArray(x) ? [...Array(Math.max(x.length, y.length)).keys()] : [...new Set([...Object.keys(x), ...Object.keys(y)])];
      for (const k of keys) if (!ignore.includes(k)) walk(x[k], y[k], `${path}${Array.isArray(x) ? `[${k}]` : `.${k}`}`);
      return;
    }
    out.push({ path: path || '$', a: short(x), b: short(y) });
  };
  walk(a, b, '');
  return out;
}

async function readBy({ mode, label, ddb, record, same = (a, b) => diffValues(a, b), log = console }) {
  if (mode === 'record') {
    try {
      const v = await record();
      if (v !== null && v !== undefined) return v;
      log.warn(`[record-reads] ${label}: the record has no answer, reading DynamoDB`);
    } catch (err) {
      log.warn(`[record-reads] ${label}: record read failed (${err.message}), reading DynamoDB`);
    }
    return ddb();
  }
  const fromDdb = await ddb();
  if (mode !== 'compare') return fromDdb;
  try {
    const fromRecord = await record();
    if (fromRecord === null || fromRecord === undefined) {
      (fromDdb === null || fromDdb === undefined ? log.log : log.warn)(`[record-reads] ${label}: ${fromDdb === null || fromDdb === undefined ? 'both empty' : 'DIFFER, the record has no answer'}`);
    } else if (fromDdb === null || fromDdb === undefined) {
      log.warn(`[record-reads] ${label}: DIFFER, DynamoDB has no row, the record has one`);
    } else {
      const d = same(fromDdb, fromRecord);
      if (!d.length) log.log(`[record-reads] ${label}: equal`);
      else log.warn(`[record-reads] ${label}: DIFFER ${d.length} ${JSON.stringify(d.slice(0, 8))}`);
    }
  } catch (err) {
    log.warn(`[record-reads] ${label}: compare failed (${err.message})`);
  }
  return fromDdb;
}

function makeRecordReads({ getJson, now = Date.now, ttlMs = 60000 }) {
  const memo = new Map();
  const get = (path) => {
    const hit = memo.get(path);
    if (hit && now() - hit.ts < ttlMs) return hit.p;
    const p = Promise.resolve().then(() => getJson(`${VIEWS}/${path}`));
    memo.set(path, { ts: now(), p });
    p.catch(() => { if (memo.get(path) && memo.get(path).p === p) memo.delete(path); });
    return p;
  };

  async function fresh() {
    const m = await get('manifest.json');
    const built = Date.parse(m && m.builtAt);
    return Number.isFinite(built) && now() - built <= MAX_VIEW_AGE_MS;
  }
  const whileFresh = async (read) => ((await fresh()) ? read() : null);

  return {
    fresh,
    todayView: () => whileFresh(() => get('index/today.json')),
    webIndexView: () => whileFresh(() => get('index/web.json')),
    latestItem: async () => latestItemOfView(await whileFresh(() => get('index/today.json'))),
    todayArchiveItem: async () => todayArchiveItemOfView(await whileFresh(() => get('index/today.json'))),
    threadAnalysisRow: async (threadId) => {
      if (!ID.test(threadId || '')) return null;
      let id = threadId;
      let view = await whileFresh(() => get(`stories/${id}.json`));
      for (let hop = 0; view && view.aliasOf && hop < 5; hop++) { id = view.aliasOf; view = ID.test(id) ? await get(`stories/${id}.json`) : null; }
      return threadAnalysisRowOfView(view, id);
    },
    countryIntelligenceRow: async (name) => {
      const r = resolveIso3(name);
      return r ? countryIntelligenceRowOfView(await whileFresh(() => get(`countries/${r.iso3}.json`)), name) : null;
    },
    latestWeeklyBrief: async () => {
      if (!(await fresh())) return null;
      const index = await get('index/briefs.json');
      const weekOf = index && Array.isArray(index.weekly) && index.weekly[0] && index.weekly[0].weekOf;
      if (!DAY.test(weekOf || '')) return null;
      const view = await get(`briefs/weekly/${weekOf}.json`);
      const brief = view && view.brief;
      return brief && brief.status === 'published' && brief.weekOf === weekOf ? brief : null;
    },
  };
}

const trunc = (v) => (typeof v === 'string' ? v.slice(0, 19) : v);
const times = (x) => {
  if (Array.isArray(x)) return x.map(times);
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'archivedAt' || k === 'updatedAt' ? trunc(v) : times(v)]));
};
const sortBy = (list, keyOf) => (list || []).slice().sort((x, y) => (keyOf(x) < keyOf(y) ? -1 : keyOf(x) > keyOf(y) ? 1 : 0));
const pairUp = (s) => (s.a <= s.b ? s : { ...s, a: s.b, b: s.a, sourceKey: `web-shared|${s.b}|${s.a}` });
const webSorted = (w) => ({
  ...w,
  links: sortBy(w.links, (l) => `${l.sourceKey}|${l.country}|${l.generatedAt}`),
  shared: sortBy((w.shared || []).map(pairUp), (x) => `${x.sourceKey}|${x.country}|${x.generatedAt}`),
  threads: Object.fromEntries(Object.entries(w.threads || {}).map(([id, t]) => [id, { ...t, analysedIn: sortBy(t.analysedIn, (x) => `${x.country}|${x.generatedAt}`) }])),
});
const SAME = {
  webIndex: (a, b) => diffValues(webSorted(a), webSorted(b), { ignore: ['sourceRow'] }),
  history: (a, b) => diffValues(a, b, { ignore: ['sourceRow', 'generatedAt'] }),
  latest: (a, b) => diffValues(times(a), times(b), { ignore: ['activatedAt', 'ttl'] }),
  todayArchive: (a, b) => diffValues(times(a), times(b), { ignore: ['ttl'] }),
  threadAnalysis: (a, b) => diffValues(a, b, { ignore: ['ttl', 'iso3'] }),
  countryIntelligence: (a, b) => diffValues(a, b, { ignore: ['ttl'] }),
  weeklyBrief: (a, b) => diffValues(a, b, { ignore: ['ttl', 'PK', 'SK', 'iso3'] }),
};

const READS = ['fresh', 'todayView', 'webIndexView', 'latestItem', 'todayArchiveItem', 'threadAnalysisRow', 'countryIntelligenceRow', 'latestWeeklyBrief'];
function lazyRecordReads(env = process.env) {
  let live;
  return Object.fromEntries(READS.map((m) => [m, (...args) => (live = live || liveRecordReads(env))[m](...args)]));
}

function liveRecordReads(env = process.env) {
  const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
  const { makeS3Json } = require('./s3json');
  const client = new S3Client({ region: env.AWS_REGION || 'ap-northeast-1' });
  const bucket = env.WORLD_BUCKET || 'globalperspective-world-280362093938';
  return makeRecordReads({ getJson: makeS3Json({ client, GetObjectCommand, PutObjectCommand: null, bucket }).getJson });
}

module.exports = {
  SAME, lazyRecordReads, liveRecordReads, readMode, readBy, diffValues, makeRecordReads,
  latestItemOfView, todayArchiveItemOfView, threadAnalysisRowOfView, countryIntelligenceRowOfView,
};
