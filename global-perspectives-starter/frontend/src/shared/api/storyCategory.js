import { reportFetchError } from '@/shared/api/errorSink';
import { makeRecordViews } from '@/shared/api/recordViews.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';

const views = makeRecordViews();
const TTL_MS = 30 * 60 * 1000;

export function useStoryCategory(id) {
  const q = useCachedQuery(
    id ? `gp_story_category_v1_${id}` : null,
    () => views.fetchStoryView(id).then((v) => v?.category || null).catch((err) => { reportFetchError('story-category', err); throw err; }),
    { ttl: TTL_MS },
  );
  return q.data || null;
}
