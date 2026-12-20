import { fetchCountryFacts } from '@/shared/api/restProxy.js';
import { reportFetchError } from '@/shared/api/errorSink';
import { useCachedQuery, clearMemoryCache } from '@/shared/api/useCachedQuery.js';

const TTL_MS = 30 * 60 * 1000;

export function useCountryFacts(name) {
  const { data } = useCachedQuery(name ? `country_facts_${name}` : null, async () => {
    try {
      const res = await fetchCountryFacts([name]);
      return (res && res.data && res.data[name]) || null;
    } catch (err) {
      reportFetchError('country-facts', err);
      throw err;
    }
  }, { ttl: TTL_MS });
  return { facts: data ?? null };
}

export const _resetCountryFactsCache = clearMemoryCache;
