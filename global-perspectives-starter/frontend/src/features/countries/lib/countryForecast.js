import { newestSnapshot } from '@/shared/lib/forecastFromView.js';

export async function countryForecast({ topicIds, topicIdToThreadId }, { recordForecast }) {
  const byThread = new Map();
  for (const topic of topicIds) {
    const thread = topicIdToThreadId.get(topic);
    if (thread) (byThread.get(thread) || byThread.set(thread, []).get(thread)).push(topic);
  }
  if (!byThread.size) return null;
  const answers = await Promise.all([...byThread].map(([thread, topics]) => recordForecast(thread, topics)));
  if (answers.some((a) => !a.answered)) return null;
  return newestSnapshot(answers.map((a) => a.snapshot));
}
