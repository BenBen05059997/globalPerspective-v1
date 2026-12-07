// The real 6 Dec 2026 files the first screen is built on (fixtures/: the builder's index/today.json at the 12:35 UTC refresh and
// the live world/latest.json), read through the same mapper the site uses (todayView.topicsPayload), so the console tests see
// exactly what useGeminiTopics hands the page. Each call returns fresh copies a test may change.
import TODAY from '../../../../fixtures/record-views/index/today.json';
import WORLD from '../../../../fixtures/world.json';
import { topicsPayload } from '@/shared/api/todayView.js';

export const NOW = '2026-12-06T13:00:00Z';
export const LEAD = 'thread-iranian-navy-reports-tanker-on-efc81f';
export const HOUTHI = 'thread-houthi-attacks-on-saudi-arabia-ed2d26';

const clone = (x) => JSON.parse(JSON.stringify(x));

/** The view (index/today.json) as a fresh copy; `edit(view)` may change it before it is mapped. */
export function todayView(edit = null) {
  const view = clone(TODAY);
  if (edit) edit(view);
  return view;
}

/** What useGeminiTopics returns for a view: topics, the stamps and the first screen, settled. */
export function topicsHook(view = todayView()) {
  const { data } = topicsPayload(view, Date.parse(NOW));
  return {
    topics: data.topics, stories: data.stories, roles: data.roles, firstScreen: data.firstScreen, viewUpdatedAt: data.viewUpdatedAt,
    threadStories: data.threadStories, updatedAt: data.updatedAt, generatedDate: data.generatedDate,
    settled: true, loading: false, error: null, isStale: false, refetch() {},
  };
}

/** The map file as a fresh copy. */
export function world() {
  return clone(WORLD);
}
