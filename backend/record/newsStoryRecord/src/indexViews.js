'use strict';

const {iso3List} = require('./_shared/resolveIso3');
const {addDays} = require('./_shared/world');
const {byKey} = require('./_shared/placement');
const {themesIndex, regionsIndex} = require('./themes');

const SCHEMA_VERSION = 1;
const INDEX_MAX_BYTES = 2 * 1024 * 1024;
const WEB_MAX_AGE_DAYS = 30;
const WEEKLY_DAYS = 30;

const ANALYSIS_FIELDS = ['threadTitle', 'storyArc', 'watchQuestions', 'dimensions', 'riskScore', 'riskLevel', 'generatedAt'];
const COUNTRY_FIELDS = ['countryName', 'riskScore', 'riskLevel', 'dimensions', 'headline', 'trajectory', 'generatedAt'];

const pick = (obj, fields) => Object.fromEntries(fields.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
const bytesOf = (obj) => Buffer.byteLength(`${JSON.stringify(obj)}\n`);
const maxOf = (xs) => xs.reduce((m, x) => (m === null || x > m ? x : m), null);

function analysesIndex(stories, stamps, builtFrom) {
  const out = {};
  for (const [id, s] of [...stories].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (s.analysis) out[id] = {...pick(s.analysis, ANALYSIS_FIELDS), ...stamps.get(id)};
  return {schemaVersion: SCHEMA_VERSION, builtFrom, analyses: out};
}

function countriesIndex(countries, builtFrom) {
  const out = {};
  for (const [iso3, c] of [...countries].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const i = c.intelligence;
    if (!i || !i.generatedAt) continue;
    out[iso3] = {...pick(i, COUNTRY_FIELDS), ...(Array.isArray(i.riskSignals) ? {riskSignals: i.riskSignals.slice(0, 1)} : {})};
  }
  return {schemaVersion: SCHEMA_VERSION, builtFrom, countries: out};
}

function webLinks(judged) {
  const links = [];
  for (const [id, rows] of [...judged].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    for (const r of rows) {
      if (r.from !== id) continue;
      links.push({from: r.from, to: r.to, confidence: r.confidence || null, lagDays: r.lagDays ?? null, mechanism: r.mechanism || null, cited: r.cited || [], country: r.country, generatedAt: r.generatedAt, iso3: iso3List([r.country])});
    }
  }
  return links;
}

function webIndex({judged, coverage, webs, stampOf}, builtFrom) {
  const iso3Of = (country) => iso3List([country]);
  const websUsed = [...webs].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, w]) => ({country: w.payload.country, generatedAt: w.at, nodes: new Set(w.payload.nodes.map((x) => x.threadId)).size}));
  const links = webLinks(judged);
  const shared = [];
  const threads = {};
  for (const [id, c] of [...coverage].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (c.state === null) continue;
    for (const b of c.backbone) if (id < b.otherThreadId) shared.push({a: id, b: b.otherThreadId, actors: b.actors, weight: b.weight, country: b.country, generatedAt: b.generatedAt, iso3: iso3Of(b.country)});
    const places = c.places.map(({name, n}) => ({name, n}));
    const {iso3: storyIso3, ...stamp} = stampOf(id);
    threads[id] = {state: c.state, ...stamp, entries: c.entries, places, analysedIn: c.analysedIn.map(({country, generatedAt}) => ({country, generatedAt})), iso3: iso3List(places.map((p) => p.name))};
  }
  return {schemaVersion: SCHEMA_VERSION, builtFrom, generatedAt: maxOf(websUsed.map((w) => w.generatedAt)), maxAgeDays: WEB_MAX_AGE_DAYS, websUsed, links, shared, threads};
}

function archiveRefOf(f) {
  const m = /^archive#(\d{4}-\d{2}-\d{2})\|/.exec(f.sourceKey || '');
  return m ? {day: m[1], index: Number.isInteger(f.sourceRow && f.sourceRow.index) ? f.sourceRow.index : 0} : null;
}

function entryOrder(refs) {
  const ref = (e) => refs.get(e.eventId) || {day: e.date, index: 0};
  return byKey((e) => e.date, (e) => ref(e).day, (e) => ref(e).index, (e) => e.at, (e) => e.eventId);
}

function recordOrder(refs) {
  const ref = (e) => refs.get(e.eventId) || {day: e.date, index: 0};
  return byKey((e) => ref(e).day, (e) => ref(e).index, (e) => e.date, (e) => e.at, (e) => e.eventId);
}

function weeklyIndex(stories, refs, today, builtFrom) {
  const from = addDays(today, 1 - WEEKLY_DAYS);
  const days = {};
  const titles = {};
  for (const [id, s] of [...stories].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    for (const e of s.entries || []) {
      if (e.kind === 'article') continue;
      if (e.date < from || e.date > today) continue;
      if (s.title != null) titles[id] = s.title;
      (days[e.date] ||= []).push({e, row: {topicId: e.topicId ?? null, threadId: id, title: e.title, role: e.role ?? null, category: e.category ?? null, iso3: e.iso3 || [], sources: (e.sources || []).map((x) => ({outlet: x.outlet ?? null, url: x.url ?? null}))}});
    }
  }
  const out = {};
  const order = entryOrder(refs);
  for (const day of Object.keys(days).sort()) {
    const list = days[day].sort((a, b) => order(a.e, b.e));
    out[day] = {updatedAt: maxOf(list.map((x) => x.e.at)), entries: list.map((x) => x.row)};
  }
  return {schemaVersion: SCHEMA_VERSION, builtFrom, from, to: today, titles, days: out};
}

function buildIndexViews({builtFrom, weeklyFrom = builtFrom, stories, stamps, countries, web, themes, liveOf, weekly, briefs, today = null}) {
  const storyIds = [...web.coverage].filter(([id, c]) => c.state !== null && !web.aliases.has(id)).map(([id]) => id).sort();
  const webOut = webIndex(web, builtFrom);
  const webShared = webOut.shared.map((x) => ({...x, a: (web.aliases && web.aliases.get(x.a)) || x.a, b: (web.aliases && web.aliases.get(x.b)) || x.b}));
  const out = {'analyses.json': analysesIndex(stories, stamps, builtFrom), 'web.json': webOut, 'countries.json': countriesIndex(countries, builtFrom), 'weekly.json': weeklyIndex(stories, weekly.refs, weekly.today, weeklyFrom), 'briefs.json': briefs, 'themes.json': themesIndex(themes, web.stampOf, liveOf, builtFrom, (id) => stories.get(id), webShared), 'regions.json': regionsIndex(themes, storyIds, web.stampOf, builtFrom), ...(today ? {'today.json': today} : {})};
  for (const [name, obj] of Object.entries(out)) {
    const size = bytesOf(obj);
    if (size > INDEX_MAX_BYTES) throw new Error(`views: index/${name} is ${size} bytes, over the ${INDEX_MAX_BYTES} cap`);
  }
  return out;
}

module.exports = {buildIndexViews, webLinks, archiveRefOf, entryOrder, recordOrder, INDEX_MAX_BYTES, ANALYSIS_FIELDS, WEB_MAX_AGE_DAYS, bytesOf, maxOf};
