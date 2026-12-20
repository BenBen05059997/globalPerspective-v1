import { withTimeout } from './withTimeout';

const VIEW_TIMEOUT_MS = 15000;
const BASE = '/data/record/views';
const ID = /^[A-Za-z0-9_-]{1,200}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO3 = /^[A-Z]{3}$/;

export function fetchRecordView(path, { signal } = {}) {
  return withTimeout(VIEW_TIMEOUT_MS, async (s) => {
    const res = await fetch(`${BASE}/${path}`, { headers: { Accept: 'application/json' }, signal: s });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`record view ${res.status} for ${path}`);
    return res.json();
  }, signal);
}

export function fetchTrackRecordView() { return fetchRecordView('track-record.json'); }

export function makeRecordViews(getView = fetchRecordView) {
  return {
    async fetchStoryView(id) {
      if (!ID.test(id || '')) return null;
      const view = await getView(`stories/${id}.json`);
      return view?.aliasOf && ID.test(view.aliasOf) ? getView(`stories/${view.aliasOf}.json`) : view;
    },
    fetchManifest() { return getView('manifest.json'); },
    fetchForecastsView(id) { return ID.test(id || '') ? getView(`forecasts/${id}.json`) : Promise.resolve(null); },
    fetchLinksView(id) { return ID.test(id || '') ? getView(`links/${id}.json`) : Promise.resolve(null); },
    fetchCountryView(iso3) { return ISO3.test(iso3 || '') ? getView(`countries/${iso3}.json`) : Promise.resolve(null); },
    fetchCounts(date) { return DAY.test(date || '') ? getView(`counts/${date}.json`) : Promise.resolve(null); },
    fetchAnalysesIndex() { return getView('index/analyses.json'); },
    fetchWebIndexView() { return getView('index/web.json'); },
    fetchThemesIndex() { return getView('index/themes.json'); },
    fetchCountriesIndex() { return getView('index/countries.json'); },
    fetchWeeklyIndex() { return getView('index/weekly.json'); },
    fetchTodayView() { return getView('index/today.json'); },
    fetchBriefsIndex() { return getView('index/briefs.json'); },
    fetchDailyBriefView(dateKey) { return DAY.test(dateKey || '') ? getView(`briefs/daily/${dateKey}.json`) : Promise.resolve(null); },
    fetchWeeklyBriefView(weekOf) { return DAY.test(weekOf || '') ? getView(`briefs/weekly/${weekOf}.json`) : Promise.resolve(null); },
  };
}
