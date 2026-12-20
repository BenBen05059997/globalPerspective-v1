import { recordForecast } from '@/shared/api/forecastViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { useCachedQuery } from '@/shared/api/useCachedQuery.js';
import { hasOwnProbability } from '@/shared/lib/questionChips.js';

export function pickNextQuestion(snapshot, today = new Date().toISOString().slice(0, 10)) {
  const all = (snapshot?.scenarios || []).flatMap((s) => s.triggers || []);
  const open = all
    .filter((t) => hasOwnProbability(t) && t.deadline && t.deadline >= today && !['yes', 'no', 'void'].includes(t.state))
    .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
  return open[0] || null;
}

export function useStoryQuestion(threadId) {
  const { data } = useCachedQuery(threadId ? `story_question_${threadId}` : null, async () => {
    try {
      const fromRecord = await recordForecast(threadId);
      return pickNextQuestion(fromRecord.snapshot);
    } catch (err) {
      reportFetchError('briefing-story-question', err);
      throw err;
    }
  });
  return data ?? null;
}
