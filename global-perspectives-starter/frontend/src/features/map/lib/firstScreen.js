// firstScreen — the home page's first screen as pure lookups over what the builder stamped in index/today.json (decision 0058:
// the builder stamps, the page draws). Nothing here ranks, scores or dates a story: the order and the lead are `firstScreen`, the
// level is the story stamp's `tier`. Used by SituationHome for the card, the list, the pins and the map.
import { alertStoryId } from '@/features/map/lib/alertStack.js';
import { gdacsLevelBadge } from '@/shared/map/gdacsLevel.js';

/** thread id -> story id: the edition items the page holds (`topics`), then every entry of the view (`viewMap`, wins). */
export function threadStoryMap(topics = [], viewMap = null) {
  const out = {};
  for (const t of topics || []) if (t?.threadId && t.storyId) out[t.threadId] = t.storyId;
  return { ...out, ...(viewMap || {}) };
}

/** The story a map pin belongs to (CONTRACT "per map alert"): its story id when known, else the story of the edition item that
 *  carries its thread. `known`: the story ids the page knows (a Set). None: null. */
export function storyIdOfAlert(s, known, threadStories = null) {
  const id = alertStoryId(s);
  if (!id) return null;
  if (known.has(id)) return id;
  const via = threadStories?.[id];
  return via && known.has(via) ? via : null;
}

/** Pins with their story's level (first-screen decision 5): a pin whose story has a stamped `tier` shows that tier; any other pin
 *  keeps the tracker's. Unchanged pins keep their object, so an unchanged list stays the same array. */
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

/**
 * The list's rows, in the order the page can honestly give: [{ id, story, topic }].
 *  - `firstScreen.order` with the stamps: that order (an id with no stamp is left out);
 *  - stamps with no `firstScreen` (an older today.json): each story once, in its first appearance in the latest run's items,
 *    then every other stamped story in the file's order (the latest run holds only some of the view's stories: none dropped);
 *  - no stamps (the fallback path): one row per story or thread of the edition, `story: null`.
 * `topic` is the story's first item in the edition, or null.
 */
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

/** The lead story's id: `firstScreen.leadId` when its stamp is there; else null (no card). */
export function leadIdOf(firstScreen, stories) {
  const id = firstScreen?.leadId;
  return id && stories?.[id] ? id : null;
}

/** True for an official alert at GDACS level Red (its own line above the list). */
export const isRedAlert = (s) => gdacsLevelBadge(s) === 'RED ALERT';

/**
 * Every open pin gets one place (SPEC §3f): Red official alerts on their line; pins of a listed story in that story's fold
 * (`byStory`, a Map id -> pins in rank order); the rest under "Other alerts on the map". `items` come ranked (alertStackItems).
 */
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

/** 'YYYY-MM-DD' of an ISO time (the edition day), or '' when it does not parse. */
export function isoDay(at) {
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
}
