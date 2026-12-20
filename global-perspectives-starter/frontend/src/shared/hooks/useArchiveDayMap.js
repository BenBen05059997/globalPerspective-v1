import { loadArchiveDayMap } from '@/shared/api/archiveRange.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';

async function loadArchive() {
  try {
    return await loadArchiveDayMap();
  } catch (err) {
    reportFetchError('archive-range', err);
    return {};
  }
}

export function useArchiveDayMap(enabled = true) {
  const { data, loading } = useCachedQuery(enabled ? 'archive_range_30' : null, loadArchive);
  return { dayMap: data ?? null, loading };
}
