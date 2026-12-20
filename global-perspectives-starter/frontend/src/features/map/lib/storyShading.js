import { crisisTypeForCategory, crisisHueForCategory } from '@/shared/lib/crisisHue.js';
import { threadKeys } from '@/features/map/lib/threadKeys.js';

function topicIso3(topic) {
  if (Array.isArray(topic?.iso3) && topic.iso3[0]) return topic.iso3[0];
  return null;
}

export function topicsWithoutSituation(topics = [], situations = []) {
  const pinned = new Set((situations || []).flatMap(threadKeys));
  return (topics || []).filter((t) => t && !(t.threadId && pinned.has(t.threadId)));
}

export function storiesForShading(topics = [], situations = []) {
  const byCountry = new Map();

  for (const topic of topicsWithoutSituation(topics, situations)) {
    if (!topic.title) continue;
    const iso3 = topicIso3(topic);
    if (!iso3) continue;

    const entry = byCountry.get(iso3) || { iso3, count: 0, stories: [] };
    entry.count += 1;
    entry.stories.push(topic);
    byCountry.set(iso3, entry);
  }

  return [...byCountry.values()].map((entry) => {
    const withCrisis = entry.stories.find((t) => crisisTypeForCategory(t.category) !== 'neutral');
    const top = withCrisis || entry.stories[0];
    return {
      iso3: entry.iso3,
      count: entry.count,
      stories: entry.stories,
      top,
      crisisType: crisisTypeForCategory(top.category),
      hue: crisisHueForCategory(top.category),
    };
  });
}
