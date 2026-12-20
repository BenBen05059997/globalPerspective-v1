import { loadTodayView } from '@/shared/api/todayView.js';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';

export function viewHasNoForecast(view, topicId) {
  if (!view || view.schemaVersion !== 1 || !Array.isArray(view.entries) || !Array.isArray(view.latest?.topicIds)) return false;
  if (!view.latest.topicIds.includes(topicId)) return false;
  const entry = view.entries.find((e) => e.topicId === topicId);
  if (!entry || entry.generationId !== view.latest.generationId) return false;
  const notes = entry.notes;
  return Boolean(notes && typeof notes === 'object' && Object.keys(notes).length > 0 && !notes.prediction);
}

export async function topicHasNoForecast(topicId, { fresh = loadViewsFresh, load = loadTodayView } = {}) {
  const { fresh: ok } = await fresh();
  return ok ? viewHasNoForecast(await load(), topicId) : false;
}
