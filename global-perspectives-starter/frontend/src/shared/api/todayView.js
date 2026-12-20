import { makeRecordViews } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';

const TOPICS_MAX_AGE_MS = 32400 * 1000;
const DAY_MS = 86400000;
const TODAY_SOURCES = 3;
const KIND = { summary: 'SUMMARY', prediction: 'PREDICTION', trace_cause: 'TRACE_CAUSE' };
const LATEST_ONLY = ['urgency', 'urgencyReason', 'significance', 'x_trending', 'primaryCountry', 'mentionedCountries'];
const VIEW_ONLY = ['eventId', 'latest', 'notes'];
const TTL_MS = 5 * 60 * 1000;
let memo = null;

const usable = (view) => Boolean(view && view.schemaVersion === 1 && Array.isArray(view.entries));
const without = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

export function topicsPayload(view, now = Date.now()) {
  if (!usable(view) || !view.latest || !Array.isArray(view.latest.topicIds)) return null;
  const byId = new Map(view.entries.map((e) => [e.topicId, e]));
  const entries = view.latest.topicIds.map((id) => byId.get(id));
  if (!entries.length || entries.some((e) => !e)) return null;
  const topics = entries.map((e) => ({
    ...without(e, [...VIEW_ONLY, 'archivedAt', 'generationId', 'ai']),
    id: e.topicId,
    ...Object.fromEntries(Object.entries(e.latest || {}).filter(([k]) => LATEST_ONLY.includes(k))),
  }));
  const { latest } = view;
  const updated = Date.parse(latest.updatedAt);
  return {
    success: true, cached: true, stale: !(now - updated <= TOPICS_MAX_AGE_MS), asOf: latest.updatedAt,
    data: {
      model: latest.model, limit: latest.limit, id: 'latest', topics, updatedAt: latest.updatedAt, generationId: latest.generationId, status: 'active',
      generatedYear: latest.generatedYear, generatedDate: latest.generatedDate,
      stories: view.stories && typeof view.stories === 'object' ? view.stories : null,
      roles: latest.roles && typeof latest.roles === 'object' ? latest.roles : null,
      firstScreen: view.firstScreen && typeof view.firstScreen === 'object' ? view.firstScreen : null,
      viewUpdatedAt: view.updatedAt || null,
      threadStories: Object.fromEntries(view.entries.filter((e) => e.threadId && e.storyId).map((e) => [e.threadId, e.storyId])),
    },
  };
}

export function todayPayload(view, now = Date.now()) {
  if (!usable(view)) return null;
  const entries = view.entries
    .filter((e) => Date.parse(e.archivedAt) > now - DAY_MS)
    .map((e) => ({ ...without(e, VIEW_ONLY), sources: (e.sources || []).slice(0, TODAY_SOURCES) }));
  return { success: true, data: { entries, updatedAt: entries.length ? view.updatedAt : null } };
}

export function notePayload(view, topicId, kind) {
  if (!usable(view) || !KIND[kind] || !view.latest) return null;
  const entry = view.entries.find((e) => e.topicId === topicId);
  const note = entry && entry.notes && entry.notes[kind];
  if (!note) return null;
  const json = note.format === 'json';
  return {
    success: true, cached: true, stale: false,
    data: {
      model: note.model, content: json ? JSON.stringify(note.content) : String(note.content ?? '').trim(), generationId: entry.generationId, action: kind,
      generatedAt: note.at, topicId, threadId: entry.threadId ?? null, title: entry.title, contentFormat: json ? 'json' : 'markdown', kind: KIND[kind],
    },
  };
}

export function loadTodayView(views = makeRecordViews()) {
  if (memo && Date.now() - memo.ts < TTL_MS) return memo.promise;
  const promise = Promise.resolve().then(() => views.fetchTodayView()).then((v) => (usable(v) ? v : null)).catch((err) => { reportFetchError('today-view', err); return null; });
  memo = { ts: Date.now(), promise };
  promise.then((v) => { if (!v && memo && memo.promise === promise) memo = null; });
  return promise;
}

export function clearTodayViewCache() { memo = null; }

export async function viewFirst(fromView, fromAction, { fresh = loadViewsFresh, load = loadTodayView } = {}) {
  const { fresh: ok } = await fresh();
  if (ok) {
    const view = await load();
    const payload = view ? fromView(view) : null;
    if (payload) return payload;
  }
  return fromAction();
}
