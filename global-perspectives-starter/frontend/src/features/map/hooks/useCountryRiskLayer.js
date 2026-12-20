import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchCountryIntelligence } from '@/shared/api/restProxy.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useArchiveDayMap } from '@/shared/hooks/useArchiveDayMap.js';
import { chunkNames, runPooled, MAX_NAMES_PER_CALL, MAX_CONCURRENT_BATCHES, buildCountryRiskLayer } from '@/shared/map/countryRiskLayer.js';
import { isCountry } from '@/shared/lib/countries.js';
import { loadCountriesIndex, briefingsFromIndex } from '@/shared/api/countryBriefingsIndex.js';

const MAX_CANDIDATES = 60;

let intelCache = new Map();
let intelFetchedKey = null;
let intelPartialKey = null;

function namesFromArchive(dayMap) {
  const counts = new Map();
  for (const day of Object.values(dayMap || {})) {
    for (const entry of (day?.entries || [])) {
      for (const region of (entry.regions || [])) {
        counts.set(region, (counts.get(region) || 0) + 1);
      }
    }
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .filter(isCountry)
    .slice(0, MAX_CANDIDATES);
}

export function useCountryRiskLayer(active) {
  const { dayMap, loading: archiveLoading } = useArchiveDayMap(Boolean(active));
  const names = useMemo(() => (dayMap ? namesFromArchive(dayMap) : []), [dayMap]);
  const [intelByName, setIntelByName] = useState(() => Object.fromEntries(intelCache));
  const [intelLoading, setLoading] = useState(false);
  const loading = archiveLoading || intelLoading;
  const [callCount, setCallCount] = useState(0);
  const startedRef = useRef(null);

  const namesKey = useMemo(() => names.join(','), [names]);

  useEffect(() => {
    if (!active || !names.length) return undefined;
    if (intelFetchedKey === namesKey) { setIntelByName(Object.fromEntries(intelCache)); return undefined; }
    if (startedRef.current === namesKey) return undefined;
    startedRef.current = namesKey;

    let cancelled = false;
    const retrying = intelPartialKey === namesKey;
    const chunks = chunkNames(retrying ? names.filter((n) => !intelCache.has(n)) : names, MAX_NAMES_PER_CALL);
    setLoading(true);
    setCallCount(0);
    (async () => {
      const index = await loadCountriesIndex();
      if (cancelled) return;
      if (index) {
        const data = briefingsFromIndex(index, names);
        for (const name of names) intelCache.set(name, data[name] || null);
        setCallCount(1);
        intelFetchedKey = namesKey;
        setIntelByName(Object.fromEntries(intelCache));
        setLoading(false);
        return;
      }
      let failed = false;
      await runPooled(chunks, MAX_CONCURRENT_BATCHES, async (chunk) => {
        try {
          const result = await fetchCountryIntelligence(chunk);
          if (cancelled) return;
          const data = result?.data || {};
          for (const name of chunk) intelCache.set(name, data[name] || null);
        } catch (err) {
          if (cancelled) return;
          failed = true;
          reportFetchError('map-country-risk-layer', err);
        } finally {
          if (!cancelled) setCallCount((n) => n + 1);
        }
      });
      if (cancelled) return;
      if (failed) { startedRef.current = null; intelPartialKey = namesKey; } else { intelFetchedKey = namesKey; intelPartialKey = null; }
      setIntelByName(Object.fromEntries(intelCache));
      setLoading(false);
    })();

    return () => { cancelled = true; };
  }, [active, names, namesKey]);

  const layer = useMemo(() => buildCountryRiskLayer(intelByName, Date.now()), [intelByName]);

  return { ...layer, loading, callCount, candidateCount: names.length };
}
