import { fetchTrackRecordView } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';
import { trackRecordFromView, isTrackRecordView } from '@/features/track-record/lib/trackRecordFromView.js';

const CACHE_TTL = 30 * 60 * 1000;

async function loadTrackRecord() {
  try {
    const view = await fetchTrackRecordView();
    if (isTrackRecordView(view)) return trackRecordFromView(view);
    reportFetchError('track-record-view', new Error(view ? 'track-record view has an unexpected shape' : 'track-record view not generated'));
  } catch (err) { reportFetchError('track-record-view', err); }
  return undefined;
}

export function useTrackRecord() {
  const { data, loading, error, refetch } = useCachedQuery('gp_track_record', loadTrackRecord, { ttl: CACHE_TTL, storage: 'local' });
  return { data: data ?? null, loading, error: error?.message ?? null, refetch };
}
