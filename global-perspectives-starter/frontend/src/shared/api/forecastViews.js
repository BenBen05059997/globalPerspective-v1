import { makeRecordViews } from '@/shared/api/recordViews.js';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { viewForecast, forecastOfThread } from '@/shared/lib/forecastFromView.js';

const views = makeRecordViews();

export async function recordForecast(threadId, topicIds = null, { fresh = loadViewsFresh, getViews = views } = {}) {
  if (!threadId) return { answered: false, snapshot: null };
  const { fresh: ok, manifest } = await fresh();
  if (!ok || !Number.isInteger(manifest?.forecastViews)) return { answered: false, snapshot: null };
  try {
    const view = await getViews.fetchForecastsView(threadId);
    if (!view) return { answered: true, snapshot: null };
    return { answered: true, snapshot: topicIds ? viewForecast(view, { topicIds }) : forecastOfThread(view) };
  } catch (err) {
    reportFetchError('forecasts-view', err);
    return { answered: false, snapshot: null };
  }
}
