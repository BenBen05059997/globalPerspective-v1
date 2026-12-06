'use strict';

const { iso3List } = require('./_shared/resolveIso3');

// Change-driven thread analysis (Batch 2 / D2). Pure: no AWS, no network.
// A thread is re-analysed only when it has a NEW event (a topicId the stored analysis has not seen).
// Entries ageing out of the 30-day archive window never trigger one.

// Short titles asked per run. The answer must not grow with the story: a 44-entry story asked for all 44 was cut off at the
// token limit every day (2026-11-30 to 12-06). Entries beyond this keep their own title on the page until a later run.
const MAX_NEW_TITLES = 20;

function entryIds(thread) {
  return [...new Set((thread.entries || []).map((e) => e.topicId).filter(Boolean))].sort();
}

/** -> { stale: boolean, reason: 'new-thread' | 'new-events' | 'no-new-events', detail? } */
function isStale(existing, thread) {
  if (!existing) return { stale: true, reason: 'new-thread' };
  const ids = entryIds(thread);
  if (Array.isArray(existing.entryTopicIds)) {
    const seen = new Set(existing.entryTopicIds);
    const fresh = ids.filter((id) => !seen.has(id));
    return fresh.length
      ? { stale: true, reason: 'new-events', detail: `${fresh.length} new entr${fresh.length === 1 ? 'y' : 'ies'}` }
      : { stale: false, reason: 'no-new-events' };
  }
  // legacy item (written before this change): count only, and only growth counts
  return thread.entries.length > (existing.entryCount || 0)
    ? { stale: true, reason: 'new-events', detail: `${thread.entries.length} entries vs ${existing.entryCount} analysed (legacy item)` }
    : { stale: false, reason: 'no-new-events', detail: 'legacy item' };
}

const newestDate = (thread) => (thread.entries || []).reduce((m, e) => (e.date > m ? e.date : m), '');

/** Changed threads only, newest activity first, then larger threads; at most maxThreads. */
function selectThreads({ threads, existingByThread, maxThreads = 10 }) {
  const plan = threads.map((t) => ({ thread: t, threadId: t.threadId, entries: t.entries.length, newest: newestDate(t), ...isStale(existingByThread[t.threadId], t) }));
  const changed = plan.filter((p) => p.stale).sort((a, b) => b.newest.localeCompare(a.newest) || b.entries - a.entries);
  const chosen = new Set(changed.slice(0, maxThreads).map((p) => p.threadId));
  const rest = plan.filter((p) => !p.stale);
  return [...changed, ...rest].map((p) => ({
    threadId: p.threadId, entries: p.entries, newest: p.newest,
    run: chosen.has(p.threadId),
    reason: p.stale && !chosen.has(p.threadId) ? 'over-cap' : p.reason,
    detail: p.detail,
  }));
}

/** ISO3 codes of the thread's countries (its entries' regions through the resolver), most-mentioned first. */
function threadIso3(entries) {
  const count = new Map();
  for (const e of entries || []) for (const c of iso3List(e.regions)) count.set(c, (count.get(c) || 0) + 1);
  return [...count.keys()].sort((a, b) => count.get(b) - count.get(a));
}

const titled = (x) => Boolean(x && x.topicId && typeof x.shortTitle === 'string' && x.shortTitle.trim());

/** The entries the model is asked a short title for: those the stored analysis has none for, the newest MAX_NEW_TITLES (entries are oldest first). */
function entriesToTitle(thread, existing) {
  const seen = new Set(((existing && existing.entryShortTitles) || []).filter(titled).map((x) => x.topicId));
  return thread.entries.filter((e) => e.topicId && !seen.has(e.topicId) && seen.add(e.topicId)).slice(-MAX_NEW_TITLES);
}

/**
 * The stored list after a run: [{topicId, shortTitle}] for the thread's entries, oldest first (the order the page description reads),
 * each with the title just written for it, else the stored one. An entry with neither is left out (readers show its own title) and is
 * asked again on a later run. From the answer only the asked ids are taken.
 */
function mergeShortTitles(thread, existing, asked, answered) {
  const title = new Map(((existing && existing.entryShortTitles) || []).filter(titled).map((x) => [x.topicId, x.shortTitle]));
  const askedIds = new Set(asked.map((e) => e.topicId));
  for (const x of Array.isArray(answered) ? answered : []) if (titled(x) && askedIds.has(x.topicId)) title.set(x.topicId, x.shortTitle.trim());
  const inOrder = [...new Set(thread.entries.map((e) => e.topicId))];
  return inOrder.filter((id) => title.has(id)).map((id) => ({ topicId: id, shortTitle: title.get(id) }));
}

module.exports = { MAX_NEW_TITLES, entryIds, isStale, selectThreads, threadIso3, entriesToTitle, mergeShortTitles };
