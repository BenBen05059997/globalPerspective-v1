import { fetchWeeklyBrief } from '@/shared/api/restProxy';
import { readWeeklyBrief } from '@/shared/api/briefViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';

const CACHE_TTL_MS = 30 * 60 * 1000;

async function loadWeeklyBrief(week) {
  const recorded = await readWeeklyBrief(week);
  if (recorded && (week || (await loadViewsFresh()).fresh)) return recorded;
  let res;
  try {
    res = await fetchWeeklyBrief(week);
  } catch (err) {
    if (!recorded) throw err;
    reportFetchError('weekly-brief', err);
    return recorded;
  }
  const fresh = res?.data || null;
  return fresh && (!recorded || String(fresh.weekOf) >= String(recorded.weekOf)) ? fresh : recorded;
}

export function useWeeklyBrief(week = null) {
  const key = week ? `gp_weekly_brief_v1:${week}` : 'gp_weekly_brief_v1';
  const { data, loading, error, refetch } = useCachedQuery(key, () => loadWeeklyBrief(week), { ttl: CACHE_TTL_MS, storage: 'local' });
  return {
    brief: data ?? null,
    loading,
    error: error ? (error.message || 'Failed to load the weekly brief') : null,
    refetch,
  };
}
