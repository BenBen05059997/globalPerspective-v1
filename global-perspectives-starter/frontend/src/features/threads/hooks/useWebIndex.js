import { fetchWebIndex } from '@/shared/api/restProxy.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';
import { makeRecordViews } from '@/shared/api/recordViews.js';
import { webIndexFromView } from '@/features/threads/lib/webIndexFromView.js';

const TTL_MS = 30 * 60 * 1000;
const views = makeRecordViews();

async function loadFromAction() {
  try {
    const res = await fetchWebIndex();
    if (!res || res.success === false) throw new Error(res?.error || 'web_index failed');
    return res.data || null;
  } catch (err) {
    reportFetchError('web-index', err);
    throw err;
  }
}

async function loadWebIndex() {
  try {
    const index = webIndexFromView(await views.fetchWebIndexView());
    if (index) return index;
  } catch (err) {
    reportFetchError('web-index-view', err);
  }
  return loadFromAction();
}

export function useWebIndex(enabled = true, { source = 'view' } = {}) {
  const action = source === 'action';
  const { data, loading, error } = useCachedQuery(enabled ? (action ? 'web_index' : 'web_index_view') : null, action ? loadFromAction : loadWebIndex, { ttl: TTL_MS });
  return { index: data ?? null, loading, failed: Boolean(error) };
}
