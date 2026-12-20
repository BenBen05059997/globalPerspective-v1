import { useEffect, useMemo, useState } from 'react';
import { recordForecast } from '@/shared/api/forecastViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useArchiveDayMap } from '@/shared/hooks/useArchiveDayMap.js';
import { buildDeadlines } from '@/shared/lib/deadlines.js';
import { countryMatcher } from '@/features/countries/lib/countryMatch.js';
import { countryForecast } from '@/features/countries/lib/countryForecast.js';
import { once } from '@/features/countries/lib/countryViews.js';

const forecastReads = new Map();

export function useCountryStories(countryName, archive = null) {
  const shared = useArchiveDayMap(!archive);
  const { dayMap, loading } = archive || shared;
  const [snapshot, setSnapshot] = useState(null);

  const { stories, topicIds, topicIdToThreadId } = useMemo(() => {
    if (!countryName || !dayMap) return { stories: [], topicIds: [], topicIdToThreadId: new Map() };
    const inCountry = countryMatcher(countryName);
    const threadMap = new Map();
    const topicIdToThreadIdMap = new Map();
    for (const day of Object.values(dayMap)) {
      for (const entry of (day?.entries || [])) {
        if (!inCountry(entry.regions)) continue;
        if (entry.topicId && entry.threadId) topicIdToThreadIdMap.set(entry.topicId, entry.threadId);
        const key = entry.threadId || entry.topicId;
        if (!key) continue;
        const existing = threadMap.get(key);
        if (!existing || String(entry.date) > String(existing.date)) {
          threadMap.set(key, {
            threadId: entry.threadId || null,
            topicId: entry.topicId || null,
            title: entry.title,
            date: entry.date,
            category: entry.category || 'other',
          });
        }
      }
    }
    const sorted = [...threadMap.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return {
      stories: sorted.slice(0, 3),
      topicIds: sorted.map((s) => s.topicId).filter(Boolean).slice(0, 20),
      topicIdToThreadId: topicIdToThreadIdMap,
    };
  }, [countryName, dayMap]);

  const topicKey = topicIds.join(',');
  useEffect(() => {
    let cancelled = false;
    if (!topicKey) { setSnapshot(null); return undefined; }
    once(forecastReads, topicKey, () => countryForecast({ topicIds, topicIdToThreadId }, { recordForecast }))
      .then((snap) => { if (!cancelled) setSnapshot(snap); })
      .catch((err) => { if (!cancelled) { reportFetchError('country-card-forecast', err); setSnapshot(null); } });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicKey]);

  const deadlines = useMemo(() => buildDeadlines(snapshot), [snapshot]);

  return { stories, deadlines, topicIdToThreadId, loading };
}
