import { fetchCorrectionsFeed } from '@/shared/api/restProxy.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useAuth } from '@/shared/contexts/AuthContext';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';

const CACHE_TTL = 30 * 60 * 1000;

async function loadFeed(limit) {
  try {
    const res = await fetchCorrectionsFeed(limit);
    if (!res?.success || !Array.isArray(res.notes)) throw new Error('corrections feed returned no notes');
    return { notes: res.notes, total: Number(res.total) || res.notes.length, gated: !!res.gated };
  } catch (err) {
    reportFetchError('corrections-feed', err);
    throw err;
  }
}

export function useCorrectionsFeed(limit = 40) {
  const { user } = useAuth();
  const key = `gp_corrections_feed:${limit}:${user?.uid || 'anon'}`;
  const { data, loading, error, refetch } = useCachedQuery(key, () => loadFeed(limit), { ttl: CACHE_TTL, storage: 'local' });
  return {
    notes: data ? data.notes : (error ? [] : null),
    total: data?.total ?? 0,
    gated: data?.gated ?? false,
    loading,
    error: error?.message ?? null,
    refetch,
  };
}
