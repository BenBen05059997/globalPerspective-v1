'use strict';

const world = require('./_shared/world');
const { resolveIso3 } = require('./_shared/resolveIso3');
const { readMode, readBy, SAME, lazyRecordReads } = require('./_shared/recordReads');
const NR = require('./_shared/noteReads');

const built = new WeakMap();
const once = (env, name, make) => {
  const m = built.get(env) || {};
  built.set(env, m);
  return m[name] || (m[name] = make());
};
const recordsFor = (store, env) => store.recordReads || once(env, 'views', () => lazyRecordReads(env));
const notesFor = (store, env) => store.noteReader || once(env, 'notes', () => NR.s3NoteReader({ ...(env.WORLD_BUCKET ? { bucket: env.WORLD_BUCKET } : {}), prefix: 'record/' }));
const whileFresh = async (store, env, read) => { const records = recordsFor(store, env); return (await records.fresh()) ? read(records) : null; };

const webIndex = (store, env) => readBy({
  mode: readMode(env), label: 'board web_index', same: SAME.webIndex,
  ddb: () => world.webIndex(store, { env }),
  record: async () => world.webIndexOfView(await recordsFor(store, env).webIndexView()),
});
const latestTopics = (store, env) => readBy({
  mode: readMode(env), label: 'board latest', same: SAME.latest,
  ddb: () => world.latestTopics(store, { env }),
  record: async () => { const item = await recordsFor(store, env).latestItem(); return item ? world.latestTopicsOfItem(item) : null; },
});
const threadHistory = (store, env, id) => readBy({
  mode: readMode(env), label: `board thread_history ${id}`, same: SAME.history,
  ddb: () => world.threadHistory(store, id, undefined, undefined, { env }),
  record: () => whileFresh(store, env, async () => {
    const notes = notesFor(store, env);
    const [analysisNotes, historyNotes] = await Promise.all([notes.all('story_analysis'), notes.all('story_history')]);
    return world.threadHistoryOfRows(NR.threadHistory(analysisNotes, historyNotes, id));
  }),
});
const countryHistory = (store, env, name) => readBy({
  mode: readMode(env), label: `board country_history ${name}`, same: SAME.history,
  ddb: () => world.countryHistory(store, name, undefined, undefined, { env }),
  record: () => whileFresh(store, env, async () => {
    const r = resolveIso3(name);
    return r ? world.countryHistoryOfRows(NR.countryHistory(await notesFor(store, env).all('country'), r.iso3, Infinity)) : [];
  }),
});

async function analyses(store, env, threadIds, nowMs) {
  const ids = [...new Set((threadIds || []).filter((id) => typeof id === 'string' && id))];
  const found = await readBy({
    mode: readMode(env), label: 'board thread_analysis',
    same: SAME.threadAnalysis,
    ddb: () => world.threadAnalysis(store, ids, { env, nowMs }),
    record: async () => {
      if (!ids.length) return null;
      return whileFresh(store, env, async (records) => {
        const rows = (await Promise.all(ids.map((id) => records.threadAnalysisRow(id)))).filter(Boolean);
        return world.threadAnalysisOfRows(rows, { nowMs });
      });
    },
  });
  return new Map(Object.entries(found));
}

function threadIso3(analysis, indexThread, topic) {
  const out = [];
  const add = (c) => { if (c && !out.includes(c)) out.push(c); };
  for (const c of (analysis && analysis.iso3) || []) add(c);
  for (const p of (indexThread && indexThread.places) || []) { const r = resolveIso3(p.name); if (r) add(r.iso3); }
  for (const c of (topic && topic.iso3) || []) add(c);
  return out;
}

function threadActors(id, analysis, topic, index) {
  const names = [];
  for (const a of (analysis && analysis.keyActors) || []) names.push(a.name);
  for (const a of (topic && topic.actors) || []) names.push(a);
  for (const s of index.shared) if (s.a === id || s.b === id) names.push(...s.actors);
  return names.filter((n) => typeof n === 'string' && n.trim());
}

const threadOutlets = (topic) => (topic ? world.outletsOf([topic]) : []);

module.exports = { webIndex, latestTopics, analyses, threadHistory, countryHistory, threadIso3, threadActors, threadOutlets };
