// The first screen's pure lookups on the real 6 Dec files: the stamped order, the lead, each pin's story (also through a thread
// merged into a story), the story's level on its pins, and the ?story= resolution by story id.
import { describe, it, expect } from 'vitest';
import {
  threadStoryMap, storyIdOfAlert, withStoryLevels, storyRows, leadIdOf, pinGroups, isoDay, isRedAlert,
} from '@/features/map/lib/firstScreen.js';
import { topicForStory, stampTopic } from '@/features/map/lib/deepLinks.js';
import { alertStackItems } from '@/features/map/lib/alertStack.js';
import { topicsHook, todayView, world, NOW, LEAD, HOUTHI } from '@/features/map/__tests__/firstScreenData.js';

const setup = () => {
  const t = topicsHook();
  const rows = storyRows(t);
  const known = new Set(Object.keys(t.stories));
  const map = threadStoryMap(t.topics, t.threadStories);
  const idOf = (s) => storyIdOfAlert(s, known, map);
  return { t, rows, idOf };
};

describe('first screen lookups (real 6 Dec files)', () => {
  it('rows follow the stamped order; the lead is the stamped leadId', () => {
    const { t, rows } = setup();
    expect(rows.map((r) => r.id)).toEqual(t.firstScreen.order);
    expect(rows).toHaveLength(21);
    expect(leadIdOf(t.firstScreen, t.stories)).toBe(LEAD);
    expect(leadIdOf({ leadId: null, order: [] }, t.stories)).toBeNull();
    expect(leadIdOf({ leadId: 'thread-not-stamped' }, t.stories)).toBeNull();
  });

  it('with no firstScreen, the latest run\'s stories first in their order, then every other stamped story (none dropped)', () => {
    const t = topicsHook();
    const fromEdition = storyRows({ ...t, firstScreen: null });
    const latest = [...new Set(t.topics.map((x) => x.storyId))];
    expect(latest).toHaveLength(11);
    expect(fromEdition).toHaveLength(21);
    expect(fromEdition.slice(0, 11).map((r) => r.id)).toEqual(latest);
    expect(new Set(fromEdition.map((r) => r.id))).toEqual(new Set(Object.keys(t.stories)));
    expect(fromEdition.every((r) => r.story)).toBe(true);
    expect(fromEdition.slice(11).every((r) => r.topic === null)).toBe(true);
  });

  it('with no stamps (the fallback path), one row per story of the edition', () => {
    const t = topicsHook();
    const bare = storyRows({ topics: t.topics, stories: null, firstScreen: null });
    expect(bare.every((r) => r.story === null && r.topic.title)).toBe(true);
    expect(bare).toHaveLength(11);
  });

  it('a pin belongs to its story, also through a thread merged into it (the Yemen pin is Houthi–Saudi)', () => {
    const { idOf } = setup();
    const pins = alertStackItems(world().situations, Date.parse(NOW)).items;
    expect(pins).toHaveLength(27);
    const yem = pins.find((s) => s.id.startsWith('news#YEM#'));
    expect(idOf(yem)).toBe(HOUTHI);
    expect(pins.filter((s) => idOf(s))).toHaveLength(10);
  });

  it('pins go to one place each: a listed story\'s fold, or the other alerts; a Red official alert gets its own line', () => {
    const { rows, idOf } = setup();
    const pins = alertStackItems(world().situations, Date.parse(NOW)).items;
    const g = pinGroups(pins, idOf, new Set(rows.map((r) => r.id)));
    expect([...g.byStory.values()].flat()).toHaveLength(10);
    expect(g.other).toHaveLength(17);
    expect(g.red).toHaveLength(0);
    expect(g.byStory.get(LEAD).map((s) => s.verb_label)).toEqual(['Iran claims seizure of US sea drone used in pilot rescue']);
    const red = { id: 'gdacs#EQ#1', source: 'gdacs', what_changed: 'GDACS Red alert opened · earthquake', centroid: { lat: 0, lon: 0 } };
    expect(isRedAlert(red)).toBe(true);
    expect(pinGroups([red, ...pins], idOf, new Set()).red).toEqual([red]);
  });

  it('a pin shows its story\'s level; a story with no level leaves the tracker\'s', () => {
    const { t, idOf } = setup();
    const sits = world().situations;
    const leveled = withStoryLevels(sits, idOf, t.stories);
    const byId = (list, prefix) => list.find((s) => s.id.startsWith(prefix));
    expect(byId(sits, 'news#conflict#UKR#mark-rutte').tier).toBe('moderate');
    expect(byId(leveled, 'news#conflict#UKR#mark-rutte').tier).toBe('high'); // Russia-Ukraine story read: High
    expect(byId(leveled, 'news#RUS#thread-russia-seeks').tier).toBe('elevated'); // no read: the tracker's Elevated
    expect(byId(leveled, 'news#conflict#ISR#netanyahu')).toBe(byId(sits, 'news#conflict#ISR#netanyahu')); // no story: untouched
    expect(withStoryLevels(sits, idOf, null)).toBe(sits);
  });

  it('?story= resolves by story id: the story\'s stamp when no item of the latest run carries it', () => {
    const { t } = setup();
    expect(t.topics.some((x) => x.threadId === HOUTHI || x.storyId === HOUTHI)).toBe(false);
    const topic = topicForStory(t.topics, HOUTHI, t.stories);
    expect(topic).toMatchObject({ threadId: HOUTHI, name: 'Houthi–Saudi war over Riyadh and Red Sea', category: 'conflict' });
    expect(topic.iso3[0]).toBe(t.stories[HOUTHI].newestStep.primaryIso3);
    expect(topicForStory(t.topics, HOUTHI)).toBeNull(); // without the stamps nothing resolves (the old trap)
    const item = t.topics.find((x) => x.storyId && x.threadId !== x.storyId);
    if (item) expect(topicForStory(t.topics, item.storyId, t.stories).threadId).toBe(item.storyId);
    expect(stampTopic('x', null)).toBeNull();
  });

  it('the edition day is the UTC day of the view\'s build time', () => {
    expect(isoDay(todayView().updatedAt)).toBe('2026-12-06');
    expect(isoDay('not a date')).toBe('');
  });
});
