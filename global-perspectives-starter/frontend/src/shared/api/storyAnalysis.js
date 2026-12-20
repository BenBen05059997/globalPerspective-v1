import { fetchThreadAnalyses } from '@/shared/api/restProxy.js';
import { makeRecordViews } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { analysisFromView } from '@/shared/lib/viewAnalysis.js';

const defaultViews = makeRecordViews();

export async function fetchStoryAnalysis(threadId, { views = defaultViews, fetchAction = fetchThreadAnalyses } = {}) {
  const view = await views.fetchStoryView(threadId).catch((e) => { reportFetchError('story-view-analysis', e); return null; });
  const fromView = analysisFromView(view);
  if (fromView) return fromView;
  const result = await fetchAction([threadId]);
  return result?.data?.[threadId] ?? null;
}
