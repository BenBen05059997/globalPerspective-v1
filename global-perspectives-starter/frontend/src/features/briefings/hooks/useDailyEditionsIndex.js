import { useEffect, useState } from 'react';
import { fetchDailyBrief } from '@/shared/api/restProxy';
import { reportFetchError } from '@/shared/api/errorSink';
import { loadBriefsIndex } from '@/shared/api/briefViews.js';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';
import { lastNDateKeys, todayKey, addDaysKey } from '@/features/briefings/lib/editions.js';
import { loadLatestDailyBrief, MAX_LOOKBACK_DAYS } from '@/shared/hooks/useDailyBrief.js';

export const LOOKBACK_DAYS = 14;
const BATCH_SIZE = 5;
const CACHE_KEY = 'gp_briefings_daily_editions_v1';
const MISS_KEY = 'gp_briefings_daily_misses_v1';
export const MISS_TTL_MS = 10 * 60 * 1000;

function readCache() {
  try { return JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}'); } catch { return {}; }
}
function writeCache(map) {
  try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(map)); } catch { /* ignore */ }
}
function readMisses() {
  try { return JSON.parse(sessionStorage.getItem(MISS_KEY) || '{}'); } catch { return {}; }
}
function writeMisses(map) {
  try { sessionStorage.setItem(MISS_KEY, JSON.stringify(map)); } catch { /* ignore */ }
}

export function useDailyEditionsIndex(anchorDateKey) {
  const [index, setIndex] = useState(() => readCache());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!anchorDateKey) { setLoading(false); return undefined; }
    let cancelled = false;
    const dateKeys = lastNDateKeys(anchorDateKey, LOOKBACK_DAYS);

    (async () => {
      setLoading(true);
      const cache = readCache();
      const recorded = await loadBriefsIndex();
      if (recorded) {
        const known = new Set(recorded.daily.map((d) => d.dateKey));
        const upTo = (await loadViewsFresh()).fresh ? todayKey() : addDaysKey(todayKey(), -1);
        for (const dk of dateKeys) if (dk <= upTo) cache[dk] = known.has(dk);
      }
      try {
        const latest = await loadLatestDailyBrief();
        if (Array.isArray(latest?.editions)) {
          const oldest = addDaysKey(todayKey(), -(MAX_LOOKBACK_DAYS - 1));
          for (const dk of dateKeys) {
            if (dk >= oldest && dk <= todayKey()) cache[dk] = latest.editions.includes(dk);
          }
        }
      } catch { /* fall back to probing */ }
      const now = Date.now();
      const misses = Object.fromEntries(Object.entries(readMisses()).filter(([, ts]) => now - ts < MISS_TTL_MS));
      for (const dk of dateKeys) if (cache[dk] === undefined && misses[dk]) cache[dk] = false;
      const missing = dateKeys.filter((dk) => cache[dk] === undefined);
      for (let i = 0; i < missing.length && !cancelled; i += BATCH_SIZE) {
        const batch = missing.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(batch.map(async (dk) => {
          try {
            const res = await fetchDailyBrief(dk);
            return [dk, !!res?.data];
          } catch (err) {
            reportFetchError('briefings-daily-editions', err);
            return [dk, undefined];
          }
        }));
        for (const [dk, exists] of results) {
          if (exists === undefined) continue;
          cache[dk] = exists;
          if (!exists) misses[dk] = Date.now();
        }
      }
      const persisted = { ...cache };
      for (const dk of Object.keys(misses)) if (persisted[dk] === false) delete persisted[dk];
      writeCache(persisted);
      writeMisses(misses);
      if (!cancelled) { setIndex({ ...cache }); setLoading(false); }
    })();

    return () => { cancelled = true; };
  }, [anchorDateKey]);

  return { index, loading };
}
