import { alertStoryId } from '@/features/map/lib/alertStack.js';
import { gdacsLevelBadge } from '@/shared/map/gdacsLevel.js';

export function threadStoryMap(topics = [], viewMap = null) {
  const out = {};
  for (const t of topics || []) if (t?.threadId && t.storyId) out[t.threadId] = t.storyId;
  return { ...out, ...(viewMap || {}) };
}

export function storyIdOfAlert(s, known, threadStories = null) {
  const id = alertStoryId(s);
  if (!id) return null;
  if (known.has(id)) return id;
  const via = threadStories?.[id];
  return via && known.has(via) ? via : null;
}

export function withStoryLevels(situations = [], storyIdOf, stories = null) {
  if (!stories) return situations;
  let changed = false;
  const out = situations.map((s) => {
    const tier = stories[storyIdOf(s)]?.tier;
    if (!tier || tier === s.tier) return s;
    changed = true;
    return { ...s, tier };
  });
  return changed ? out : situations;
}

export function storyRows({ stories = null, firstScreen = null, topics = [] } = {}) {
  const firstTopic = new Map();
  for (const t of topics || []) {
    const id = t?.storyId || t?.threadId || t?.topicId;
    if (id && t.title && !firstTopic.has(id)) firstTopic.set(id, t);
  }
  if (stories && Array.isArray(firstScreen?.order)) {
    return [...new Set(firstScreen.order)].filter((id) => stories[id]).map((id) => ({ id, story: stories[id], topic: firstTopic.get(id) || null }));
  }
  const rows = [...firstTopic.entries()].map(([id, topic]) => ({ id, story: stories?.[id] || null, topic }));
  if (!stories) return rows;
  const listed = new Set(rows.map((r) => r.id));
  return [...rows, ...Object.keys(stories).filter((id) => !listed.has(id)).map((id) => ({ id, story: stories[id], topic: null }))];
}

export function leadIdOf(firstScreen, stories) {
  const id = firstScreen?.leadId;
  return id && stories?.[id] ? id : null;
}

export const isRedAlert = (s) => gdacsLevelBadge(s) === 'RED ALERT';

export function pinGroups(items = [], storyIdOf, listed) {
  const byStory = new Map();
  const red = [];
  const other = [];
  for (const s of items) {
    if (isRedAlert(s)) { red.push(s); continue; }
    const id = storyIdOf(s);
    if (id && listed.has(id)) {
      if (!byStory.has(id)) byStory.set(id, []);
      byStory.get(id).push(s);
    } else other.push(s);
  }
  return { byStory, red, other };
}

export function isoDay(at) {
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
}
