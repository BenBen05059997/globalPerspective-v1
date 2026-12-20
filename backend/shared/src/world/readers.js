'use strict';

const { keepDayZero, utcDay } = require('../dayZero');
const { tierFromScore } = require('./tier');
const { day, isDay, eachDay } = require('./dates');
const { need } = require('./client');

const DEFAULT_TABLES = { cache: 'NewsCache', world: 'SummarizeAndPredict', predictions: 'GlobalPerspectivePredictionLog' };

function resolveTables(opts = {}) {
  const env = opts.env || {};
  return {
    ...DEFAULT_TABLES,
    ...(env.TOPICS_DDB_TABLE ? { cache: env.TOPICS_DDB_TABLE } : {}),
    ...(env.SUMMARIZE_PREDICT_TABLE ? { world: env.SUMMARIZE_PREDICT_TABLE } : {}),
    ...(env.PREDICTION_LOG_TABLE ? { predictions: env.PREDICTION_LOG_TABLE } : {}),
    ...(opts.tables || {}),
  };
}

const num = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === 'string' && x.trim() ? x.trim() : null);
const strs = (x) => arr(x).filter((v) => typeof v === 'string' && v.trim());
const { lateMarker } = require('../entriesInbox');
const inRange = (d, from, to) => !!d && (!from || d >= from) && (!to || d <= to);

const S = { cache: 'NewsCache', world: 'SummarizeAndPredict', predictions: 'GlobalPerspectivePredictionLog', s3: 'S3' };
const ddbKey = (r) => ({ PK: String(r.PK), SK: String(r.SK) });
const prov = (store, key, sourceKey, index) => ({ sourceRow: { store, key, ...(index === undefined ? {} : { index }) }, sourceKey });
const rowProv = (store, r, index) => prov(store, ddbKey(r), `${r.PK}|${r.SK}`, index);

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next; next += 1; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const source = (s) => ({
  source: str(s && s.source) || '', title: str(s && s.title), url: str(s && s.url), tier: str(s && s.tier),
  outletCountry: str(s && s.outletCountry), outletType: str(s && s.outletType), snippet: str(s && s.snippet),
  publishedAt: str(s && s.publishedAt), outlet: str(s && s.outlet),
});

function entry(e, date, withAi, rowId, index) {
  const topicId = str(e.topicId) || str(e.id);
  const gen = str(e.generationId) || str(e.archivedAt) || '';
  return {
    ...prov(S.cache, { id: rowId }, `${rowId}|${gen}|${topicId}`, index),
    date, archive: `archive#${date}`,
    topicId, threadId: str(e.threadId), title: str(e.title) || '',
    category: str(e.category), regions: strs(e.regions), iso3: strs(e.iso3), actors: strs(e.actors),
    eventType: str(e.event_type), archivedAt: str(e.archivedAt), generationId: str(e.generationId),
    continuesTopic: str(e.continues_topic),
    ...(lateMarker(e.writtenLate) ? { writtenLate: lateMarker(e.writtenLate) } : {}),
    sources: arr(e.sources).filter((s) => s && typeof s === 'object').map(source),
    ...(withAi ? { ai: e.ai || null } : {}),
  };
}

function entriesOf(raw, kept, date, withAi, rowId) {
  const all = arr(raw);
  return arr(kept || raw).map((e) => [e, all.indexOf(e)]).filter(([e]) => e && typeof e === 'object').map(([e, i]) => entry(e, date, withAi, rowId, i));
}

async function archiveDay(client, date, opts = {}) {
  if (!isDay(date)) throw new Error('archiveDay needs a YYYY-MM-DD date');
  const t = resolveTables(opts);
  const row = await need(client, 'getItem')(t.cache, { id: `archive#${date}` });
  let entries = entriesOf(row && row.entries, null, date, opts.withAi, `archive#${date}`);
  let src = 'archive';
  if (Number.isFinite(opts.nowMs) && date === utcDay(opts.nowMs)) {
    const today = await client.getItem(t.cache, { id: 'today-archive' });
    const have = new Set(entries.map((e) => e.topicId));
    const extra = entriesOf(today && today.entries, keepDayZero(today && today.entries, opts.nowMs), date, opts.withAi, 'today-archive').filter((e) => !have.has(e.topicId));
    if (!row && extra.length) src = 'today-archive';
    entries = entries.concat(extra);
  }
  if (!row && src === 'archive') return null;
  return { date, updatedAt: str(row && row.updatedAt), source: src, entries };
}

function archiveDayOfEntries(date, rawEntries, { updatedAt = null, withAi = false } = {}) {
  if (!isDay(date)) throw new Error('archiveDayOfEntries needs a YYYY-MM-DD date');
  return { date, updatedAt: str(updatedAt), source: 'archive', entries: entriesOf(rawEntries, null, date, withAi, `archive#${date}`) };
}

async function archiveRange(client, from, to, opts = {}) {
  const dates = eachDay(from, to);
  const rows = await pool(dates, 4, (d) => archiveDay(client, d, opts));
  return { from, to, days: rows.filter(Boolean), missingDays: dates.filter((_, i) => !rows[i]) };
}

function analysis(r) {
  const score = num(r.riskScore);
  const threadId = str(r.threadId) || String(r.PK || '').replace(/^THREAD#/, '');
  return {
    ...rowProv(S.world, r),
    threadId, title: str(r.threadTitle), riskScore: score, tier: tierFromScore(score), lead: str(r.lead),
    trajectory: str(r.trajectory), iso3: strs(r.iso3), dimensions: r.dimensions || null,
    keyActors: arr(r.keyActors).map((a) => (typeof a === 'string' ? { name: a, role: null, mentionCount: null } : { name: str(a && a.name), role: str(a && a.role), mentionCount: num(a && a.mentionCount) })).filter((a) => a.name),
    entryCount: num(r.entryCount), entryTopicIds: strs(r.entryTopicIds), generatedAt: str(r.generatedAt),
    asOfDay: day(r.generatedAt) || null, ttl: num(r.ttl),
  };
}

async function threadAnalysis(client, threadIds, opts = {}) {
  const ids = [...new Set(arr(threadIds).filter((id) => typeof id === 'string' && id))];
  if (!ids.length) return {};
  const rows = await need(client, 'batchGet')(resolveTables(opts).world, ids.map((id) => ({ PK: `THREAD#${id}`, SK: 'THREAD_ANALYSIS' })));
  return threadAnalysisOfRows(rows, opts);
}

function threadAnalysisOfRows(rows, opts = {}) {
  const out = {};
  for (const r of arr(rows)) {
    if (!r) continue;
    const a = analysis(r);
    if (!a.threadId) continue;
    if (Number.isFinite(opts.nowMs) && a.ttl !== null && a.ttl * 1000 < opts.nowMs) continue;
    out[a.threadId] = a;
  }
  return out;
}

function points(rows, prefix, from, to, shape) {
  return rows
    .map((r) => ({ date: str(r.dateKey) || String(r.SK || '').slice(prefix.length), score: num(r.riskScore), r }))
    .filter((p) => isDay(p.date) && p.score !== null && inRange(p.date, from, to))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((p) => ({ ...rowProv(S.world, p.r), date: p.date, score: p.score, tier: tierFromScore(p.score), trajectory: str(p.r.trajectory), generatedAt: str(p.r.generatedAt), ...shape(p.r) }));
}

const keyed = (r, pk, sk) => (r && r.PK !== undefined ? r : { PK: pk, SK: sk, ...r });

function threadHistoryOfRows(rows, from, to) {
  const withKeys = arr(rows).filter(Boolean).map((r) => keyed(r, `THREAD#${r.threadId}`, `THREAD_HISTORY#${r.dateKey}`));
  return points(withKeys, 'THREAD_HISTORY#', from, to, (r) => ({ title: str(r.threadTitle), lead: str(r.lead), dimensions: r.dimensions || null }));
}

function countryHistoryOfRows(rows, from, to) {
  const withKeys = arr(rows).filter(Boolean).map((r) => keyed(r, `COUNTRY#${r.countryName}`, `HISTORY#${r.dateKey}`));
  return points(withKeys, 'HISTORY#', from, to, (r) => ({ level: str(r.riskLevel), headline: str(r.headline) }));
}

async function threadHistory(client, threadId, from, to, opts = {}) {
  return threadHistoryOfRows(await need(client, 'query')(resolveTables(opts).world, `THREAD#${threadId}`, 'THREAD_HISTORY#'), from, to);
}

async function countryHistory(client, country, from, to, opts = {}) {
  return countryHistoryOfRows(await need(client, 'query')(resolveTables(opts).world, `COUNTRY#${country}`, 'HISTORY#'), from, to);
}

function drift(r, kind) {
  const sk = String(r.SK || '');
  const link = sk.startsWith('DRIFTLOG#') ? 'DRIFTLOG' : 'DRIFT';
  const cs = r.changeScore && typeof r.changeScore === 'object' ? { from: num(r.changeScore.from), to: num(r.changeScore.to), delta: num(r.changeScore.delta) } : null;
  const te = r.triggerEvent && typeof r.triggerEvent === 'object' ? { date: str(r.triggerEvent.date), topicId: str(r.triggerEvent.topicId), title: str(r.triggerEvent.title) } : null;
  const date = sk.slice(sk.indexOf('#') + 1);
  return {
    ...prov(S.world, ddbKey(r), `${r.PK}|DRIFT#${date}`),
    sourceRows: [ddbKey(r)],
    subject: kind === 'thread' ? { kind, id: String(r.PK).slice('THREAD#'.length) } : { kind, id: String(r.PK).slice('COUNTRY#'.length) },
    date, asOf: str(r.asOf), since: str(r.since), source: link,
    whyChanged: str(r.whyChanged) || '', noSingleDriver: r.noSingleDriver === true,
    changeScore: cs, changeLevel: r.changeLevel || null, changeDimensions: r.changeDimensions || null,
    prior: str(r.priorTitle) || str(r.priorHeadline), current: str(r.currentTitle) || str(r.currentHeadline),
    triggerEvent: te && (te.topicId || te.title) ? te : null, directionFlag: r.directionFlag || null,
    generatedAt: str(r.generatedAt),
  };
}

async function driftNotes(client, subject, from, to, opts = {}) {
  const isThread = !!(subject && subject.threadId);
  if (!isThread && !(subject && subject.country)) throw new Error('driftNotes needs {threadId} or {country}');
  const kind = isThread ? 'thread' : 'country';
  const pk = isThread ? `THREAD#${subject.threadId}` : `COUNTRY#${subject.country}`;
  const rows = await need(client, 'query')(resolveTables(opts).world, pk, 'DRIFT');
  const byDate = new Map();
  for (const r of rows) {
    const note = drift(r, kind);
    if (!isDay(note.date) || !inRange(note.date, from, to)) continue;
    const had = byDate.get(note.date);
    if (!had) { byDate.set(note.date, note); continue; }
    const keep = note.source === 'DRIFTLOG' && had.source !== 'DRIFTLOG' ? note : had;
    keep.sourceRows = [...had.sourceRows, ...note.sourceRows].sort((a, b) => (a.SK < b.SK ? -1 : 1));
    byDate.set(note.date, keep);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

const trigger = (t, i, si) => ({
  id: str(t && t.id) || `${si}-${i}`, trigger: str(t && t.text) || '', due: str(t && t.deadline), p: num(t && t.p),
  resolutionSource: str(t && t.resolutionSource) || str(t && t.resolution_source), question: t && typeof t.question === 'boolean' ? t.question : null,
  qid: str(t && t.qid), status: str(t && t.status),
});

function snapshot(r) {
  const pk = String(r.PK);
  return {
    ...rowProv(S.predictions, r),
    pk, topicId: str(r.topicId) || pk.slice('PRED#'.length), date: String(r.SK), threadId: str(r.threadId), title: str(r.title),
    generatedAt: str(r.generatedAt), model: str(r.model), questionSchema: r.questionSchema === 1 || r.questionSchema === true,
    scenarios: arr(r.scenarios).map((s, si) => ({
      ...prov(S.predictions, ddbKey(r), `${r.PK}|${r.SK}|${si}`, si),
      index: si, label: str(s && s.label), probability: num(s && s.probability) === null ? null : Math.round(num(s.probability) * 1000) / 10,
      probabilityRange: str(s && s.probabilityRange), horizon: str(s && s.horizon), rationale: str(s && s.rationale),
      scoreable: !!(s && s.scoreable), triggers: arr(s && s.triggers).map((t, ti) => trigger(t, ti, si)),
    })),
  };
}

async function scenarios(client, by = {}, opts = {}) {
  const t = resolveTables(opts);
  const { threadId, from, to } = by;
  let ids = strs(by.topicIds);
  if (threadId) {
    const ptr = await need(client, 'getItem')(t.world, { PK: `THREAD#${threadId}`, SK: 'TOPICS' });
    ids = ids.concat(strs(ptr && ptr.topicIds), ptr && ptr.topicId ? [ptr.topicId] : []);
  }
  let rows;
  if (threadId || by.topicIds) {
    ids = [...new Set(ids)];
    rows = (await pool(ids, 4, (id) => client.query(t.predictions, `PRED#${id}`))).flat();
  } else if (from && to) {
    rows = await need(client, 'scan')(t.predictions, { expression: 'begins_with(PK, :p) AND SK BETWEEN :f AND :t', values: { ':p': 'PRED#', ':f': from, ':t': to } });
  } else {
    throw new Error('scenarios needs {topicIds}, {threadId} or {from, to}');
  }
  return snapshotsOfRows(rows, { threadId, from, to });
}

function snapshotsOfRows(rows, { threadId, from, to } = {}) {
  return rows
    .filter((r) => r && String(r.PK).startsWith('PRED#') && isDay(String(r.SK)) && inRange(String(r.SK), from, to))
    .filter((r) => !threadId || !r.threadId || r.threadId === threadId)
    .map(snapshot)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.pk < b.pk ? -1 : a.pk > b.pk ? 1 : 0));
}

const verdictOrder = (sk) => { const m = /^VERDICT#(\d+)$/.exec(String(sk)); return sk === 'VERDICT' ? 1 : m ? Number(m[1]) : 0; };

const verdictRow = (r) => ({
  ...rowProv(S.predictions, r),
  qid: str(r.qid) || String(r.PK).slice('Q#'.length), n: verdictOrder(r.SK), sk: String(r.SK), verdict: str(r.verdict), decidedAt: str(r.decidedAt),
  decidedBy: str(r.decidedBy), reason: str(r.reason), voidReason: str(r.voidReason), evidence: r.evidence || null,
});

async function verdicts(client, qids, opts = {}) {
  const t = resolveTables(opts);
  const ids = [...new Set(arr(qids).filter((q) => typeof q === 'string' && q))];
  const lists = await pool(ids, 4, (qid) => need(client, 'query')(t.predictions, `Q#${qid}`, 'VERDICT'));
  const out = {};
  ids.forEach((qid, i) => {
    const all = lists[i].map(verdictRow).filter((v) => v.n > 0 && (!opts.asOf || day(v.decidedAt) <= opts.asOf)).sort((a, b) => a.n - b.n);
    if (all.length) out[qid] = { ...all[all.length - 1], all };
  });
  return out;
}

const THREAD_ID = /^thread-/;

function sampled(r) {
  const qid = str(r.qid) || String(r.PK).slice('Q#'.length);
  const clusterKey = str(r.clusterKey);
  const deadline = str(r.deadline);
  return {
    ...prov(S.predictions, { PK: `Q#${qid}`, SK: 'SAMPLED' }, `Q#${qid}|SAMPLED`),
    qid, threadId: clusterKey && THREAD_ID.test(clusterKey) ? clusterKey : null, clusterKey,
    question: str(r.question) || str(r.text), deadline: deadline && isDay(deadline.slice(0, 10)) ? deadline.slice(0, 10) : null,
    issuedAt: str(r.issuedAt), resolutionSource: str(r.resolutionSource), triggerId: str(r.triggerId),
    pred: { PK: str(r.pk), SK: str(r.sk) },
  };
}

async function sampledQuestions(client, by = {}, opts = {}) {
  const t = resolveTables(opts);
  const { from, to, threadId } = by;
  const qids = by.qids === undefined ? null : [...new Set(strs(by.qids))];
  let rows;
  if (qids) {
    rows = qids.length ? await need(client, 'batchGet')(t.predictions, qids.map((q) => ({ PK: `Q#${q}`, SK: 'SAMPLED' }))) : [];
  } else {
    rows = await need(client, 'scan')(t.predictions, { expression: 'begins_with(PK, :p) AND SK = :s', values: { ':p': 'Q#', ':s': 'SAMPLED' } });
  }
  return rows
    .filter((r) => r && r.SK === 'SAMPLED' && String(r.PK).startsWith('Q#'))
    .map(sampled)
    .filter((q) => (!from && !to) || inRange(q.deadline, from, to))
    .filter((q) => !threadId || q.clusterKey === threadId)
    .sort((a, b) => ((a.deadline || '') < (b.deadline || '') ? -1 : (a.deadline || '') > (b.deadline || '') ? 1 : a.qid < b.qid ? -1 : a.qid > b.qid ? 1 : 0));
}

function bundle(b, where) {
  const x = b && typeof b === 'object' ? b : {};
  const links = arr(x.links).map((l, i) => {
    const from = str(l && (l.from || l.a)); const to = str(l && (l.to || l.b));
    if (!from || !to) return null;
    const extra = {};
    for (const k of ['confirmed', 'confirmedBy', 'strength', 'since', 'evidence']) if (l[k] !== undefined) extra[k] = l[k];
    return { ...prov(where.store, where.key, `web|${from}|${to}`, i), from, to, confidence: str(l.confidence), lagDays: num(l.lagDays), mechanism: str(l.mechanism) || '', cited: arr(l.cited), country: str(l.country), generatedAt: str(l.generatedAt), ...extra };
  }).filter(Boolean);
  const shared = arr(x.shared).map((s, i) => [s, i]).filter(([s]) => s && s.a && s.b).map(([s, i]) => ({ ...prov(where.store, where.key, `web-shared|${s.a}|${s.b}`, i), a: s.a, b: s.b, actors: strs(s.actors), weight: num(s.weight), country: str(s.country), generatedAt: str(s.generatedAt) }));
  const threads = {};
  for (const [id, th] of Object.entries(x.threads && typeof x.threads === 'object' ? x.threads : {})) {
    if (!th || typeof th !== 'object') continue;
    threads[id] = {
      state: str(th.state), title: str(th.title), entries: num(th.entries) || 0,
      places: arr(th.places).filter((p) => p && str(p.name)).map((p) => ({ name: p.name, n: num(p.n) || 0 })),
      analysedIn: arr(th.analysedIn),
    };
  }
  return { generatedAt: str(x.generatedAt) || str(x.coverage && x.coverage.asOf), links, shared, threads };
}

async function webIndex(client, opts = {}) {
  const key = { PK: 'WEB#INDEX', SK: 'LATEST' };
  return bundle(await need(client, 'getItem')(resolveTables(opts).world, key), { store: S.world, key });
}

const WEB_VIEW = 'record/views/index/web.json';

function webIndexOfView(view) {
  if (!view || typeof view !== 'object' || view.schemaVersion !== 1) return null;
  return bundle(view, { store: S.s3, key: WEB_VIEW });
}

function webObject(raw, key) {
  if (!raw || typeof raw !== 'object') return null;
  const b = bundle(raw.index || raw, { store: S.s3, key });
  return { runId: str(raw.runId), generatedAt: str(raw.generatedAt) || b.generatedAt, index: b };
}

const WEB_LATEST = 'web/latest.json';

async function webLatest(client) {
  return webObject(await need(client, 'getS3Json')(WEB_LATEST), WEB_LATEST);
}

async function webAt(client, date, { fallback = 'none' } = {}) {
  if (!isDay(date)) throw new Error('webAt needs a YYYY-MM-DD date');
  if (fallback !== 'none' && fallback !== 'latest') throw new Error("webAt fallback must be 'none' or 'latest'");
  const get = need(client, 'getS3Json');
  const key = `web/${date.slice(0, 4)}/${date.slice(5, 7)}/${date.slice(8, 10)}.json`;
  const hit = webObject(await get(key), key);
  if (hit) return { ...hit, key, fellBackTo: null };
  if (fallback !== 'latest') return null;
  const latest = webObject(await get(WEB_LATEST), WEB_LATEST);
  return latest && { ...latest, key: WEB_LATEST, fellBackTo: WEB_LATEST };
}

async function latestTopics(client, opts = {}) {
  return latestTopicsOfItem(await need(client, 'getItem')(resolveTables(opts).cache, { id: 'latest' }));
}

function latestTopicsOfItem(row) {
  return arr(row && row.topics).map((t, i) => [t, i]).filter(([t]) => t && typeof t === 'object').map(([t, i]) => ({
    ...prov(S.cache, { id: 'latest' }, `latest|${str(t.topicId) || str(t.id)}`, i),
    topicId: str(t.topicId) || str(t.id), threadId: str(t.threadId), title: str(t.title) || '', category: str(t.category),
    actors: strs(t.actors), iso3: strs(t.iso3), regions: strs(t.regions),
    sources: arr(t.sources).filter((s) => s && typeof s === 'object').map(source),
  }));
}

module.exports = {
  DEFAULT_TABLES, resolveTables, verdictOrder,
  archiveDay, archiveDayOfEntries, archiveRange, threadAnalysis, threadAnalysisOfRows, latestTopicsOfItem, threadHistory, countryHistory, threadHistoryOfRows, countryHistoryOfRows, driftNotes, scenarios, snapshotsOfRows, verdicts, sampledQuestions,
  webIndex, webIndexOfView, webLatest, webAt, latestTopics,
};
