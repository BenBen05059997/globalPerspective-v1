import { reportFetchError } from '@/shared/api/errorSink';
import { makeRecordViews } from '@/shared/api/recordViews.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';

const views = makeRecordViews();
const VIEW_TTL_MS = 30 * 60 * 1000;

export function useLinksViews(ids) {
  const list = [...new Set((ids || []).filter(Boolean))];
  return useCachedQuery(
    list.length ? `gp_links_views_v1_${list.join(',')}` : null,
    () => Promise.all(list.map((id) => views.fetchLinksView(id))).catch((err) => { reportFetchError('links-view', err); throw err; }),
    { ttl: VIEW_TTL_MS },
  );
}

export function useLinksView(id) {
  return useCachedQuery(
    id ? `gp_links_view_v1_${id}` : null,
    () => views.fetchLinksView(id).catch((err) => { reportFetchError('links-view', err); throw err; }),
    { ttl: VIEW_TTL_MS },
  );
}
