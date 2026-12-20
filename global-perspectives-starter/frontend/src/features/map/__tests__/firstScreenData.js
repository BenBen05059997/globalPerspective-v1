import TODAY from '../../../../fixtures/record-views/index/today.json';
import WORLD from '../../../../fixtures/world.json';
import { topicsPayload } from '@/shared/api/todayView.js';

export const NOW = '2026-12-06T13:00:00Z';
export const LEAD = 'thread-iranian-navy-reports-tanker-on-efc81f';
export const HOUTHI = 'thread-houthi-attacks-on-saudi-arabia-ed2d26';

const clone = (x) => JSON.parse(JSON.stringify(x));

export function todayView(edit = null) {
  const view = clone(TODAY);
  if (edit) edit(view);
  return view;
}

export function topicsHook(view = todayView()) {
  const { data } = topicsPayload(view, Date.parse(NOW));
  return {
    topics: data.topics, stories: data.stories, roles: data.roles, firstScreen: data.firstScreen, viewUpdatedAt: data.viewUpdatedAt,
    threadStories: data.threadStories, updatedAt: data.updatedAt, generatedDate: data.generatedDate,
    settled: true, loading: false, error: null, isStale: false, refetch() {},
  };
}

export function world() {
  return clone(WORLD);
}
