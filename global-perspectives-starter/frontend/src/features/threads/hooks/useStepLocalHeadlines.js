import { useEffect, useState } from 'react';
import { fetchRecordView } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';

const STORY_ID = /^[A-Za-z0-9_-]{1,200}$/;
const EVENT_ID = /^[A-Za-z0-9_-]{1,120}$/;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE = new Map();

export function localStepViewPath(storyId, eventId) {
  if (typeof storyId !== 'string' || !STORY_ID.test(storyId)
    || typeof eventId !== 'string' || !EVENT_ID.test(eventId)) return null;
  return `local/${storyId}/${eventId}.json`;
}

export function clearLocalStepCache() {
  CACHE.clear();
}

function readCache(relPath) {
  if (!relPath || !CACHE.has(relPath)) return undefined;
  const hit = CACHE.get(relPath);
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    CACHE.delete(relPath);
    return undefined;
  }
  return hit.value;
}

export function useStepLocalHeadlines(storyId, eventId) {
  const relPath = localStepViewPath(storyId, eventId);
  const cached = readCache(relPath);
  const [state, setState] = useState(() => ({
    path: relPath,
    data: cached !== undefined ? cached : null,
    loading: Boolean(relPath) && cached === undefined,
    error: false,
  }));

  useEffect(() => {
    if (!relPath) {
      setState({ path: null, data: null, loading: false, error: false });
      return undefined;
    }
    const fresh = readCache(relPath);
    if (fresh !== undefined) {
      setState({ path: relPath, data: fresh, loading: false, error: false });
      return undefined;
    }

    const ac = new AbortController();
    let live = true;
    setState({ path: relPath, data: null, loading: true, error: false });

    fetchRecordView(relPath, { signal: ac.signal })
      .then((res) => {
        if (!live) return;
        if (res !== null) {
          const path = localStepViewPath(res?.story?.storyId, res?.story?.eventId);
          if (path !== relPath || res.schemaVersion !== 1 || !Array.isArray(res.items)
            || !Array.isArray(res.outlets) || !Array.isArray(res.internationalSources)) {
            throw new Error('Invalid local view for ' + relPath);
          }
          CACHE.set(relPath, { value: res, at: Date.now() });
        }
        setState({ path: relPath, data: res, loading: false, error: false });
      })
      .catch((err) => {
        if (!live || ac.signal.aborted) return;
        reportFetchError('local-step-view', err);
        setState({ path: relPath, data: null, loading: false, error: true });
      });

    return () => {
      live = false;
      ac.abort();
    };
  }, [relPath]);

  if (state.path !== relPath) {
    return {
      data: cached !== undefined ? cached : null,
      loading: Boolean(relPath) && cached === undefined,
      error: false,
    };
  }
  return { data: state.data, loading: state.loading, error: state.error };
}
