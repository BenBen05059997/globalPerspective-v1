import { fetchCountryHistory } from '@/shared/api/restProxy.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';
import { resolveCountry } from '@/shared/lib/countries.js';
import { countryViews as views } from '@/features/countries/lib/countryViews.js';
import { combineDrift } from '@/features/countries/lib/viewDrift.js';

const CACHE_TTL = 60 * 60 * 1000;

export function useCountryHistory(countryName) {
  const key = countryName ? `gp_country_history_${countryName}` : null;
  const { data, loading, error } = useCachedQuery(key, async () => {
    const iso3 = resolveCountry(countryName)?.iso3;
    const [res, view] = await Promise.all([
      fetchCountryHistory(countryName),
      views.fetchCountryView(iso3).catch((e) => { reportFetchError('country-view', e); return null; }),
    ]);
    if (!res?.success || !Array.isArray(res.snapshots)) return undefined;
    const { driftNotes, total, gated } = combineDrift(view, res);
    return {
      snapshots: [...res.snapshots].sort((a, b) => a.dateKey?.localeCompare(b.dateKey)),
      driftNotes,
      total,
      gated,
    };
  }, { ttl: CACHE_TTL, storage: 'local' });

  return {
    snapshots: data?.snapshots ?? [],
    driftNotes: data?.driftNotes ?? [],
    driftNotesTotal: data?.total ?? 0,
    driftNotesGated: data?.gated ?? false,
    loading,
    error: error?.message ?? null,
  };
}
