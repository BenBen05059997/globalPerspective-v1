import { fetchNarrativeThread } from '@/shared/api/restProxy';
import { makeRecordViews } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';
import { dropRedatedRepeats } from '@/shared/lib/dropRedatedRepeats.js';
import { viewEntriesToThread } from '@/features/threads/lib/viewEntries.js';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';

const CACHE_TTL_MS = 30 * 60 * 1000;
const views = makeRecordViews();

export function combineTimeline(view, archive) {
  const recorded = viewEntriesToThread(view);
  const through = [view?.builtFrom?.factsThrough, view?.builtFrom?.provisionalThrough].filter(Boolean).sort().at(-1);
  if (!recorded.length || !through) return archive;
  return [...recorded, ...archive.filter((e) => (e.date || '') > through)];
}

export function storyStamp(view) {
  if (!view) return null;
  const num = (v) => (Number.isFinite(v) ? v : null);
  return {
    id: typeof view.threadId === 'string' ? view.threadId : null,
    name: typeof view.name === 'string' ? view.name : null,
    born: view.born || null,
    stepCount: num(view.stepCount),
    stepDays: num(view.stepDays),
    firstStep: view.firstStep || null,
    newestStep: view.newestStep || null,
    mergedFrom: [...new Set((Array.isArray(view.merges) ? view.merges : []).filter((m) => m?.into === view.threadId && typeof m.from === 'string').map((m) => m.from))],
    outletCount: Array.isArray(view.sourceIds) ? view.sourceIds.length : null,
  };
}

export function useNarrativeThread(threadId) {
  const key = threadId ? `gp_narrative_thread_v4_${threadId}` : null;
  const { data, loading, error, refetch } = useCachedQuery(key, async () => {
    const [view, { fresh }] = await Promise.all([
      views.fetchStoryView(threadId).catch((e) => { reportFetchError('story-view', e); return null; }),
      loadViewsFresh(),
    ]);
    const recorded = viewEntriesToThread(view);
    const title = view?.title || null;
    const stamp = storyStamp(view);
    if (fresh && recorded.length) return { entries: dropRedatedRepeats(recorded), title, stamp };
    const result = await fetchNarrativeThread(threadId).catch((e) => { reportFetchError('narrative-thread', e); throw e; });
    const entries = dropRedatedRepeats(combineTimeline(view, Array.isArray(result?.data) ? result.data : []));
    return entries.length ? { entries, title, stamp } : undefined;
  }, { ttl: CACHE_TTL_MS, storage: 'session' });
  return {
    entries: data?.entries ?? null,
    title: data?.title ?? null,
    stamp: data?.stamp ?? null,
    loading,
    error: error ? (error.message || 'Failed to load thread') : null,
    refetch,
  };
}
