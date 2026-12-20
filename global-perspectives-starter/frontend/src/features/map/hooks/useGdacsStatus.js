import { fetchWorld } from '@/features/map/api/worldData.js';
import { gdacsStatus } from '@/features/map/lib/gdacsStatus.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';

const TTL_MS = 5 * 60 * 1000;

export function useGdacsStatus(enabled) {
  const { data } = useCachedQuery(enabled ? 'gdacs_world' : null, () => fetchWorld(), { ttl: TTL_MS });
  return gdacsStatus(data ?? null);
}
