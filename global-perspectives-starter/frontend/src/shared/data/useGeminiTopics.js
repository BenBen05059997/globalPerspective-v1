import { useEffect, useState, useCallback } from 'react';
import { contentService } from '@/shared/data/contentService';
import { reportAnalysisAt } from '@/shared/lib/analysisFreshness';

const CACHE_KEY = 'gemini_topics_cache_v2';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const NO_EDITION = { stories: null, roles: null, firstScreen: null, viewUpdatedAt: null, threadStories: null };
const editionOf = (d) => ({
  stories: d?.stories || null, roles: d?.roles || null, firstScreen: d?.firstScreen || null,
  viewUpdatedAt: d?.viewUpdatedAt || null, threadStories: d?.threadStories || null,
});

export function useGeminiTopics() {
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isStale, setIsStale] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [generatedDate, setGeneratedDate] = useState(null);
  // The edition's story stamps (`stories` by storyId, `roles` counts by kind), the home page's `firstScreen` (lead and order),
  // the view's own build time and the story of each entry's thread; null until the builder stamps them (or on the fallback path).
  const [edition, setEdition] = useState(NO_EDITION);
  const [hasNewData, setHasNewData] = useState(false);
  // true once a load attempt has finished (success or failure) — lets a caller tell "still
  // fetching" from "fetched, nothing came back" (the map's boot sensors need that).
  const [settled, setSettled] = useState(false);

  const loadTopics = useCallback(async () => {
    setError(null);
    setSettled(false);
    let hadCachedTopics = false;

    // Try cache first
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        const isFresh = cached?.timestamp && (Date.now() - cached.timestamp) < CACHE_TTL_MS;
        const list = Array.isArray(cached?.topics) ? cached.topics : [];
        if (list.length > 0) {
          setTopics(list);
          setUpdatedAt(cached?.updatedAt || null);
          setGeneratedDate(cached?.generatedDate || null);
          setEdition(editionOf(cached));
          reportAnalysisAt('topics', cached?.updatedAt);
          setIsStale(!isFresh);
          hadCachedTopics = true;
        }
      }
    } catch {
      // Ignore cache read errors
    }

    // Fallback to network fetch
    setLoading(true);
    window.dispatchEvent(new CustomEvent('gp-loading-start'));
    try {
      // Explicitly request 10 topics from the service
      const data = await contentService.getGeminiTopics(13);
      const list = Array.isArray(data?.topics) ? data.topics : [];
      setTopics(list);
      setIsStale(Boolean(data?.stale));
      setUpdatedAt(data?.updatedAt || null);
      setGeneratedDate(data?.generatedDate || null);
      setEdition(editionOf(data));
      reportAnalysisAt('topics', data?.updatedAt);
      setHasNewData(false);
      try {
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            topics: list,
            timestamp: Date.now(),
            updatedAt: data?.updatedAt || null,
            generatedDate: data?.generatedDate || null,
            ...editionOf(data),
          })
        );
      } catch {
        // Ignore cache write errors
      }
    } catch (err) {
      if (!hadCachedTopics) {
        setError(err?.message || 'Failed to fetch Gemini topics');
      }
    } finally {
      setLoading(false);
      setSettled(true);
      window.dispatchEvent(new CustomEvent('gp-loading-end'));
    }
  }, []);

  useEffect(() => {
    loadTopics();
  }, [loadTopics]);

  useEffect(() => {
    if (!updatedAt) return;

    const POLL_INTERVAL = 10 * 60 * 1000;
    const intervalId = setInterval(async () => {
      try {
        const data = await contentService.getGeminiTopics(13);
        const newUpdatedAt = data?.updatedAt;
        if (newUpdatedAt && newUpdatedAt !== updatedAt) {
          setHasNewData(true);
        }
      } catch (err) {
        console.warn('Background poll failed:', err);
      }
    }, POLL_INTERVAL);

    return () => clearInterval(intervalId);
  }, [updatedAt]);

  return { topics, loading, error, settled, refetch: loadTopics, isStale, updatedAt, generatedDate, hasNewData, ...edition };
}
