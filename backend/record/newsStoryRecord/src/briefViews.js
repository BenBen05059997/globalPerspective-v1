'use strict';

const {briefWithIso3, weeklyWithIso3} = require('./_shared/briefs');

const SCHEMA_VERSION = 1;

function latestBySubject(noteLines, subtype) {
  const newest = new Map();
  for (const n of noteLines) {
    if (n.subtype !== subtype) continue;
    const have = newest.get(n.subject.id);
    if (!have || n.at > have.at || (n.at === have.at && n.noteId > have.noteId)) newest.set(n.subject.id, n);
  }
  return newest;
}

const rowOf = (n) => ({...n.payload, generatedAt: n.at, model: n.model});

function buildBriefViews(noteLines, builtFrom) {
  const daily = new Map();
  for (const n of latestBySubject(noteLines, 'daily_brief').values()) {
    const brief = briefWithIso3(rowOf(n));
    daily.set(brief.dateKey, {schemaVersion: SCHEMA_VERSION, builtFrom, dateKey: brief.dateKey, brief});
  }
  const weekly = new Map();
  const held = new Map();
  for (const n of latestBySubject(noteLines, 'weekly_brief').values()) {
    if (n.payload.status !== 'published') { held.set(n.payload.weekOf, {schemaVersion: SCHEMA_VERSION, builtFrom, weekOf: n.payload.weekOf, held: true, brief: null}); continue; }
    const brief = weeklyWithIso3(rowOf(n));
    weekly.set(brief.weekOf, {schemaVersion: SCHEMA_VERSION, builtFrom, weekOf: brief.weekOf, brief});
  }
  const newestFirst = (key) => (a, b) => (a[key] < b[key] ? 1 : a[key] > b[key] ? -1 : 0);
  const index = {
    schemaVersion: SCHEMA_VERSION, builtFrom,
    daily: [...daily.values()].map(({brief: b}) => ({dateKey: b.dateKey, headline: b.headline, generatedAt: b.generatedAt})).sort(newestFirst('dateKey')),
    weekly: [...weekly.values()].map(({brief: b}) => ({weekOf: b.weekOf, asOf: b.asOf, lede: (b.signals[0] || {}).lede ?? null, signals: b.signals.length, generatedAt: b.generatedAt})).sort(newestFirst('weekOf')),
  };
  return {daily, weekly, held, index};
}

module.exports = {buildBriefViews, SCHEMA_VERSION};
