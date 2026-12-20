import { useMemo } from 'react';
import { loadArchive as loadArchiveFromRecord } from '@/shared/api/archiveRange';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';

const CACHE_KEY = 'gp_weekly_archive_v4';
const CACHE_TTL_MS = 30 * 60 * 1000;
const NO_DAYS = {};
const NONE = { dayMap: NO_DAYS, titles: null };

async function loadArchive() {
  window.dispatchEvent(new CustomEvent('gp-loading-start'));
  try {
    return await loadArchiveFromRecord();
  } catch (err) {
    reportFetchError('weekly-archive', err);
    throw err;
  } finally {
    window.dispatchEvent(new CustomEvent('gp-loading-end'));
  }
}

export function useWeeklyArchive() {
  const { data, error, loading, refetch } = useCachedQuery(CACHE_KEY, loadArchive, { storage: 'local', ttl: CACHE_TTL_MS });
  const { dayMap, titles } = data ?? NONE;

  const sortedDates = useMemo(
    () => Object.keys(dayMap).sort((a, b) => b.localeCompare(a)),
    [dayMap]
  );

  const dataUpdatedAt = useMemo(() => {
    let latest = null;
    for (const day of Object.values(dayMap)) {
      const t = Date.parse(day?.updatedAt);
      if (Number.isFinite(t) && (latest === null || t > latest)) latest = t;
    }
    return latest;
  }, [dayMap]);

  return { dayMap, titles, sortedDates, loading, error, dataUpdatedAt, refetch };
}
