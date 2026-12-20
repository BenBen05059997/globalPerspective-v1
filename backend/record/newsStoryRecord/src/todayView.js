'use strict';

const R = require('./_shared/record');
const inbox = require('./_shared/entriesInbox');

const SCHEMA_VERSION = 1;
const PARTS = {summary: 'summary', prediction: 'prediction', cause: 'trace_cause'};

const noteOf = (n) => ({format: n.format, content: n.content, at: n.at, model: n.model});
const stripSourceSnippets = (sources) => (Array.isArray(sources) ? sources.map((s) => (s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'snippet')) : s)) : sources);
const stripLatestSnippets = (lat) => (lat && Array.isArray(lat.sources) ? {...lat, sources: stripSourceSnippets(lat.sources)} : lat);

function todayIndex(days, notesBy, builtFrom) {
  if (!days.some((d) => d.lines.length)) return null;

  let list = [];
  let updatedAt = null;
  for (const {day, lines} of days) {
    for (const b of inbox.batchesOf(lines)) {
      const cutoff = Date.parse(b.batch) - inbox.TODAY_WINDOW_MS;
      const fresh = b.lines.map(inbox.entryOfLine).map((e) => ({...e, eventId: R.entryIdentity({sources: e.sources, date: day, title: e.title}).eventId}));
      list = inbox.mergeArchiveDay(list, fresh, {keep: (e) => Date.parse(e.archivedAt) > cutoff});
      updatedAt = b.batch;
    }
  }
  const floor = Date.parse(updatedAt) - inbox.TODAY_WINDOW_MS;
  list = list.filter((e) => Date.parse(e.archivedAt) > floor);

  const newest = [...days].reverse().find((d) => d.lines.length);
  const sel = inbox.latestSelection(newest.lines);
  const selected = new Map();
  if (sel) for (const l of sel.lines) selected.set(l.topicId, l);
  const latest = sel ? {
    batch: sel.batch, generationId: sel.run.generationId ?? null, model: sel.run.model ?? null, limit: sel.run.limit ?? null, updatedAt: sel.run.updatedAt ?? null,
    generatedDate: sel.run.generatedDate ?? null, generatedYear: sel.run.generatedYear ?? null, topicIds: sel.topicIds,
  } : null;

  const entries = list.map((e) => {
    const line = selected.get(e.topicId);
    const isLatest = Boolean(line) && e.archivedAt === line.archivedAt;
    const parts = isLatest ? notesBy.get(e.eventId) : null;
    const notes = parts ? Object.fromEntries(Object.entries(parts).filter(([p]) => PARTS[p]).map(([p, n]) => [PARTS[p], noteOf(n)])) : null;
    return {...e, sources: stripSourceSnippets(e.sources), ...(isLatest && line.latest ? {latest: stripLatestSnippets(line.latest)} : {}), ...(notes && Object.keys(notes).length ? {notes} : {})};
  });
  return {schemaVersion: SCHEMA_VERSION, builtFrom, updatedAt, latest, entries};
}

function primaryCountryBy(days) {
  const out = new Map();
  for (const {day, lines} of days || []) {
    for (const b of inbox.batchesOf(lines)) {
      for (const l of b.lines) {
        const e = inbox.entryOfLine(l);
        const name = l.latest && typeof l.latest.primaryCountry === 'string' ? l.latest.primaryCountry.trim() : '';
        if (name) out.set(R.entryIdentity({sources: e.sources, date: day, title: e.title}).eventId, name);
      }
    }
  }
  return out;
}

const ROLES = ['start', 'move', 'measure'];

function storyCard(s) {
  const a = s.analysis || null;
  return {
    title: s.title, name: s.name ?? null, born: s.born, category: s.category, iso3: s.iso3, regions: s.regions, tier: s.tier, riskScore: s.riskScore,
    stepCount: s.stepCount, stepDays: s.stepDays, firstStep: s.firstStep, newestStep: s.newestStep,
    watch: a && Array.isArray(a.watchQuestions) ? a.watchQuestions.filter((q) => typeof q === 'string' && q.trim()) : [], watchAt: a ? a.generatedAt ?? null : null,
  };
}

const editionRoleOf = (roles) => ROLES.find((r) => roles.includes(r)) ?? null;

function withStories(view, stories) {
  if (!view) return null;
  const at = new Map();
  for (const [id, s] of stories) if (!s.aliasOf) for (const e of s.entries || []) if (e.kind !== 'article') at.set(e.eventId, {storyId: id, role: e.role ?? null});
  const entries = view.entries.map((e) => ({...e, ...(at.get(e.eventId) || {storyId: null, role: null})}));
  const ids = [...new Set(entries.map((e) => e.storyId).filter(Boolean))].sort();
  let latest = view.latest;
  const edition = new Map();
  let unplaced = 0;
  if (latest) {
    const byTopic = new Map();
    for (const e of entries) if (!byTopic.has(e.topicId) || e.latest) byTopic.set(e.topicId, e);
    for (const id of latest.topicIds) {
      const e = byTopic.get(id);
      if (e && e.storyId) (edition.get(e.storyId) || edition.set(e.storyId, []).get(e.storyId)).push(e);
      else unplaced += 1;
    }
  }
  const cards = Object.fromEntries(ids.map((id) => {
    const s = stories.get(id);
    const mine = edition.get(id) || [];
    const shown = new Set([s.newestStep && s.newestStep.eventId, s.firstStep && s.firstStep.eventId]);
    const rows = new Map((s.entries || []).map((e, i) => [e.eventId, {...e, i}]));
    const also = [...new Set(mine.map((e) => e.eventId))].filter((e) => !shown.has(e)).map((e) => rows.get(e)).filter(Boolean).sort((a, b) => a.i - b.i)
      .map((e) => ({eventId: e.eventId, date: e.date, title: e.title ?? null, role: e.role ?? null}));
    return [id, {...storyCard(s), editionRole: editionRoleOf(mine.map((e) => e.role)), alsoToday: also}];
  }));
  if (latest) {
    const roles = {start: 0, move: 0, measure: 0, none: unplaced};
    for (const [id, mine] of edition) { const r = cards[id].editionRole; if (r) roles[r] += 1; else roles.none += mine.length; }
    latest = {...latest, roles};
  }
  return {...view, latest, entries, stories: cards};
}

module.exports = {todayIndex, withStories, primaryCountryBy, SCHEMA_VERSION};
