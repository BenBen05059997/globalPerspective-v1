'use strict';

const {noteId, entryIdentity, pairKey} = require('./record');
const {makeManifest} = require('./manifest');
const {briefWithIso3, weeklyWithIso3, briefCountries} = require('./briefs');

const SCHEMA_VERSION = 1;
const SUBJECT_KIND = {entry: 'entry', story_analysis: 'story', drift: 'country', country: 'country', link: 'pair', web: 'country', daily_brief: 'brief', weekly_brief: 'brief', country_facts: 'country', story_history: 'story'};
const NO_MODEL = new Set(['country_facts']);
const ENTRY_PARTS = {SUMMARY: 'summary', PREDICTION: 'prediction', TRACE_CAUSE: 'cause'};
const ISO3 = /^[A-Z]{3}$/;
const BRIEF_ID = {daily_brief: /^daily:\d{4}-\d{2}-\d{2}$/, weekly_brief: /^weekly:\d{4}-\d{2}-\d{2}$/};

const text = (v) => typeof v === 'string' && v.length > 0;

function buildNote({subtype, subjectId, kind: subjectKind, part = '', threadId = null, iso3 = [], at, payload, cites = [], model, promptVersion = null, producer}) {
  const kind = subjectKind || SUBJECT_KIND[subtype];
  if (!SUBJECT_KIND[subtype]) throw new Error(`notes: unknown subtype ${subtype}`);
  if (subjectKind && subjectKind !== SUBJECT_KIND[subtype] && !(subtype === 'drift' && subjectKind === 'story')) throw new Error(`notes: a ${subtype} note's subject is not a ${subjectKind}`);
  if (!text(subjectId)) throw new Error(`notes: ${subtype} needs a subject id`);
  if (BRIEF_ID[subtype] && !BRIEF_ID[subtype].test(subjectId)) throw new Error(`notes: ${subtype} subject ${subjectId} is not ${subtype === 'daily_brief' ? 'daily:DATE' : 'weekly:DATE'}`);
  if (subtype === 'entry' && !Object.values(ENTRY_PARTS).includes(part)) throw new Error(`notes: entry part ${part}`);
  if (subtype === 'link' && !ISO3.test(part)) throw new Error(`notes: a link note's part is its country ISO3 (${part})`);
  if (['country', 'web', 'country_facts', 'story_history'].includes(subtype) && part !== '') throw new Error(`notes: a country or web note has no part (${part})`);
  if (subtype === 'entry' && !cites.length) throw new Error('notes: an entry note cites its entry');
  const when = Date.parse(at);
  if (!Number.isFinite(when)) throw new Error(`notes: ${subtype} needs a valid at`);
  if (!Array.isArray(iso3) || !iso3.every((c) => ISO3.test(c))) throw new Error(`notes: iso3 must be ISO3 codes (${iso3})`);
  if (!payload || typeof payload !== 'object') throw new Error('notes: payload must be an object');
  if (subtype === 'story_history' && !(payload && payload.from === 'history')) throw new Error('notes: a story_history note is a history copy (payload.from history)');
  const copy = payload && (payload.from === 'archive' || payload.from === 'history' || payload.source === 'web-history' || NO_MODEL.has(subtype));
  if (!text(model) && !(copy && model === null)) throw new Error('notes: model is required (null only on an archive, history or web-history copy)');
  if (!producer || !text(producer.lambda) || !text(producer.runId)) throw new Error('notes: producer {lambda, runId} is required');
  const iso = new Date(when).toISOString();
  return {
    schemaVersion: SCHEMA_VERSION, noteId: noteId(subtype, subjectId, part, iso), subtype, subject: {kind, id: subjectId}, part,
    threadId: threadId || null, iso3: [...new Set(iso3)].sort(), at: iso, date: iso.slice(0, 10), payload, cites: [...new Set(cites)],
    model, promptVersion: promptVersion == null ? null : String(promptVersion), producer: {lambda: producer.lambda, runId: producer.runId},
  };
}

function entryNote({item, topic, archiveDate, producer}) {
  const part = ENTRY_PARTS[item && item.SK];
  if (!part || !text(item.content) || !topic) return null;
  const format = item.contentFormat === 'json' ? 'json' : 'markdown';
  const content = format === 'json' ? JSON.parse(item.content) : item.content;
  const {eventId} = entryIdentity({sources: topic.sources, date: archiveDate, title: topic.title});
  return buildNote({
    subtype: 'entry', subjectId: eventId, part, threadId: item.threadId || topic.threadId || null, iso3: (topic.iso3 || []).filter((c) => ISO3.test(c)),
    at: item.generatedAt, payload: {format, content, topicId: item.topicId}, cites: [eventId], model: item.model,
    promptVersion: item.promptVersion ?? null, producer,
  });
}

const omit = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k, v]) => !keys.includes(k) && v !== undefined));

function storyAnalysisNote({item, entries = [], producer}) {
  if (!item || !text(item.threadId)) return null;
  const built = new Set(item.entryTopicIds || []);
  const cites = entries.filter((e) => built.has(e.topicId))
    .map((e) => entryIdentity({sources: e.sources, date: e.date, title: e.title}).eventId);
  return buildNote({
    subtype: 'story_analysis', subjectId: item.threadId, threadId: item.threadId, iso3: (item.iso3 || []).filter((c) => ISO3.test(c)),
    at: item.generatedAt, payload: omit(item, ['PK', 'SK', 'ttl', 'threadId', 'iso3', 'generatedAt', 'model']), cites, model: item.model, producer,
  });
}

function driftNote({item, iso3, model, producer}) {
  return buildNote({
    subtype: 'drift', subjectId: iso3, threadId: item.triggerEvent && item.triggerEvent.threadId, iso3: [iso3], at: item.generatedAt,
    payload: omit(item, ['PK', 'SK', 'ttl', 'generatedAt']), model, producer,
  });
}

function storyDriftNote({item, threadId, iso3, model, producer}) {
  return buildNote({
    subtype: 'drift', kind: 'story', subjectId: threadId, threadId, iso3: (item.iso3 || iso3 || []).filter((c) => ISO3.test(c)), at: item.generatedAt,
    payload: omit(item, ['PK', 'SK', 'ttl', 'generatedAt']), model, producer,
  });
}

function countryNote({item, iso3, producer}) {
  if (!item || !text(item.countryName)) return null;
  return buildNote({
    subtype: 'country', subjectId: iso3, iso3: [iso3], at: item.generatedAt,
    payload: omit(item, ['PK', 'SK', 'ttl', 'generatedAt', 'model']), model: item.model, producer,
  });
}

function countryHistoryNote({item, iso3, producer}) {
  if (!item || !text(item.countryName)) return null;
  return buildNote({
    subtype: 'country', subjectId: iso3, iso3: [iso3], at: item.generatedAt,
    payload: {...omit(item, ['PK', 'SK', 'ttl', 'generatedAt', 'model', 'dateKey']), from: 'history'}, model: null, producer,
  });
}

function countryFactsNote({item, iso3, producer}) {
  if (!item || !text(item.countryName) || !text(item.lastUpdatedAt)) return null;
  return buildNote({
    subtype: 'country_facts', subjectId: iso3, iso3: [iso3], at: item.lastUpdatedAt,
    payload: omit(item, ['PK', 'SK', 'ttl', 'lastUpdatedAt']), model: null, producer,
  });
}

function storyHistoryNote({item, producer}) {
  if (!item || !text(item.threadId) || !text(item.generatedAt)) return null;
  return buildNote({
    subtype: 'story_history', subjectId: item.threadId, threadId: item.threadId, at: item.generatedAt,
    payload: {...omit(item, ['PK', 'SK', 'ttl', 'generatedAt', 'threadId']), from: 'history'}, model: null, producer,
  });
}

function citedOf(edge) {
  if (Array.isArray(edge.cited) && edge.cited.length) return edge.cited.map(({topicId, date, title}) => omit({topicId, date, title}, []));
  return (edge.citedEntries || []).map((topicId) => ({topicId}));
}

const citeKey = (date, topicId) => `${date}|${topicId}`;

function entryEventIdIndex(entries) {
  const index = new Map();
  for (const e of entries || []) {
    if (e && e.topicId && e.date) index.set(citeKey(e.date, e.topicId), entryIdentity({sources: e.sources, date: e.date, title: e.title}).eventId);
  }
  return index;
}

function linkNote({edge, countryName, iso3, at, model, eventIds = new Map(), producer}) {
  if (!edge || !text(edge.from) || !text(edge.to) || edge.from === edge.to) return null;
  const cited = citedOf(edge);
  const back = edge.reverse && edge.reverse.from === edge.to && edge.reverse.to === edge.from ? edge.reverse : null;
  const reverse = back ? {confidence: back.confidence, lagDays: back.lagDays ?? 0, mechanism: back.mechanism, cited: citedOf(back)} : null;
  const cites = [...cited, ...(reverse ? reverse.cited : [])].map((c) => eventIds.get(citeKey(c.date, c.topicId))).filter(Boolean);
  return buildNote({
    subtype: 'link', subjectId: pairKey(edge.from, edge.to), part: iso3, iso3: [iso3], at,
    payload: {from: edge.from, to: edge.to, country: countryName, confidence: edge.confidence, lagDays: edge.lagDays ?? 0, mechanism: edge.mechanism, cited,
      ...(reverse ? {reverse} : {}), ...(model === null ?{source: 'web-history'} : {})},
    cites, model, producer,
  });
}

function webNote({row, iso3, at, model, producer}) {
  if (!row || !text(row.countryName)) return null;
  const nodes = [];
  for (const n of row.nodes || []) {
    if (n && text(n.threadId) && !nodes.some((x) => x.threadId === n.threadId)) nodes.push({threadId: n.threadId, ...(text(n.summary) ? {summary: n.summary} : {})});
  }
  const backbone = (row.backbone || []).filter((b) => b && text(b.from) && text(b.to))
    .map((b) => ({from: b.from, to: b.to, sharedActors: (b.sharedActors || []).filter(text), weight: b.weight || (b.sharedActors || []).length}));
  return buildNote({
    subtype: 'web', subjectId: iso3, iso3: [iso3], at: at || row.generatedAt,
    payload: {country: row.countryName, nodes, backbone, ...(model === null ? {source: 'web-history'} : {})}, model, producer,
  });
}

function dailyBriefNote({item, producer}) {
  if (!item || !text(item.dateKey) || !text(item.headline)) return null;
  return buildNote({
    subtype: 'daily_brief', subjectId: `daily:${item.dateKey}`, iso3: briefCountries(briefWithIso3(item)), at: item.generatedAt,
    payload: omit(item, ['PK', 'SK', 'ttl', 'generatedAt', 'model']), model: item.model, producer,
  });
}

function weeklyBriefNote({item, producer}) {
  if (!item || !text(item.weekOf) || !Array.isArray(item.signals)) return null;
  return buildNote({
    subtype: 'weekly_brief', subjectId: `weekly:${item.weekOf}`, iso3: briefCountries(weeklyWithIso3(item)), at: item.generatedAt,
    payload: omit(item, ['PK', 'SK', 'ttl', 'generatedAt', 'model']), model: item.model, producer,
  });
}

const ARCHIVE_PARTS = {summary: 'summary', prediction: 'prediction', trace_cause: 'cause'};

function archiveEntryNotes({entry, archiveDate, producer}) {
  if (!entry || !entry.ai) return [];
  const {eventId} = entryIdentity({sources: entry.sources, date: archiveDate, title: entry.title});
  const at = entry.archivedAt || `${archiveDate}T00:00:00.000Z`;
  return Object.entries(ARCHIVE_PARTS).filter(([field]) => text(entry.ai[field])).map(([field, part]) => buildNote({
    subtype: 'entry', subjectId: eventId, part, threadId: entry.threadId || null, iso3: (entry.iso3 || []).filter((c) => ISO3.test(c)),
    at, payload: {format: 'text', content: entry.ai[field], topicId: entry.topicId, from: 'archive'}, cites: [eventId], model: null, producer,
  }));
}

const notesKey = (prefix, subtype, date) => `${prefix}notes/${subtype}/${date}.jsonl`;

function makeNoteWriter({s3json, prefix = 'record/'}) {
  const manifest = makeManifest(s3json);
  async function write(subtype, notes) {
    if (!SUBJECT_KIND[subtype]) throw new Error(`notes: unknown subtype ${subtype}`);
    const byDate = {};
    for (const n of notes) {
      if (n.subtype !== subtype) throw new Error(`notes: a ${n.subtype} note in a ${subtype} write`);
      (byDate[n.date] ||= []).push(n);
    }
    const days = Object.keys(byDate).sort();
    if (!days.length) return {appended: 0, skipped: 0, days};
    await manifest.addDays(`${prefix}notes/${subtype}/manifest.json`, days);
    let appended = 0;
    let skipped = 0;
    for (const d of days) {
      const r = await s3json.appendLines(notesKey(prefix, subtype, d), byDate[d], {idKey: 'noteId'});
      appended += r.appended;
      skipped += r.skipped;
    }
    return {appended, skipped, days};
  }
  return {write};
}

module.exports = {SCHEMA_VERSION, buildNote, entryNote, archiveEntryNotes, storyAnalysisNote, driftNote, storyDriftNote, countryNote, countryHistoryNote, countryFactsNote, storyHistoryNote, linkNote, webNote, dailyBriefNote, weeklyBriefNote, entryEventIdIndex, makeNoteWriter};
