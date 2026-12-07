import { describe, it, expect } from 'vitest';
import { withLeadLighting } from '@/features/map/lib/leadLighting.js';
import { storiesForShading } from '@/features/map/lib/storyShading.js';
import { withFocusOutline } from '@/features/map/lib/deepLinks.js';
import { crisisHueForCategory } from '@/shared/lib/crisisHue.js';
import { peekData } from '@/shared/lib/peekData.js';

const TOPICS = [
  { title: 'Other story in Pakistan', threadId: 't-other', category: 'politics', iso3: ['PAK'] },
  { title: 'Ukraine drones', threadId: 't-ukr', category: 'conflict', iso3: ['UKR'] },
];
const LEAD = {
  storyId: 't-mine', title: 'Militants attack Reko Diq mine', category: 'conflict',
  primaryIso3: 'PAK', iso3: ['AUS', 'CAN', 'PAK', 'ZAF'],
};
const byIso = (list) => Object.fromEntries(list.map((e) => [e.iso3, e]));

describe('withLeadLighting', () => {
  it('returns the list unchanged for no lead', () => {
    const shading = storiesForShading(TOPICS, []);
    expect(withLeadLighting(shading, null)).toBe(shading);
    expect(withLeadLighting(shading, undefined)).toBe(shading);
  });

  it('lights the primary country strongly and the others faintly, all marked lead', () => {
    const out = byIso(withLeadLighting([], LEAD));
    expect(Object.keys(out).sort()).toEqual(['AUS', 'CAN', 'PAK', 'ZAF']);
    expect(out.PAK.strength).toBe('strong');
    for (const c of ['AUS', 'CAN', 'ZAF']) expect(out[c].strength).toBe('faint');
    for (const e of Object.values(out)) {
      expect(e.lead).toBe(true);
      expect(e.crisisType).toBe('conflict');
      expect(e.hue).toBe(crisisHueForCategory('conflict'));
      expect(e.count).toBe(1);
    }
  });

  it('hue and crisis type follow the category through the shared helpers (neutral for an unmapped one)', () => {
    const out = withLeadLighting([], { ...LEAD, category: 'technology' });
    expect(out.every((e) => e.crisisType === 'neutral' && e.hue === crisisHueForCategory('technology'))).toBe(true);
  });

  it('replaces the entry already there for a lit country and keeps the other entries as they were', () => {
    const shading = storiesForShading(TOPICS, []);
    const ukr = shading.find((e) => e.iso3 === 'UKR');
    const out = withLeadLighting(shading, LEAD);
    expect(out.filter((e) => e.iso3 === 'PAK')).toHaveLength(1);
    const pak = byIso(out).PAK;
    expect(pak.lead).toBe(true);
    expect(pak.crisisType).toBe('conflict'); // the lead's hue, not the politics story's
    expect(pak.top.threadId).toBe('t-mine');
    // the other story shading Pakistan stays reachable in the group and the count
    expect(pak.stories.map((t) => t.threadId)).toEqual(['t-mine', 't-other']);
    expect(pak.count).toBe(2);
    expect(byIso(out).UKR).toBe(ukr);
    expect(ukr.strength).toBeUndefined();
  });

  it('draws the lit countries last, the strong one at the very end', () => {
    const out = withLeadLighting(storiesForShading(TOPICS, []), LEAD);
    expect(out.map((e) => e.iso3)).toEqual(['UKR', 'AUS', 'CAN', 'ZAF', 'PAK']);
  });

  it('uses today\'s topic for the story as `top` when the list holds it, and does not count it twice', () => {
    const topics = [...TOPICS, { title: 'Feed title', threadId: 't-mine', category: 'conflict', iso3: ['PAK'], sources: ['a', 'b'] }];
    const out = byIso(withLeadLighting(storiesForShading(topics, []), LEAD));
    expect(out.PAK.top.title).toBe('Feed title');
    expect(out.AUS.top).toBe(out.PAK.top);
    expect(out.PAK.stories.filter((t) => t.threadId === 't-mine')).toHaveLength(1);
  });

  it('builds a `top` that the hover preview and click-to-select both read', () => {
    const out = byIso(withLeadLighting([], LEAD));
    for (const e of Object.values(out)) {
      // selectStory(entry.top) reads threadId || topicId
      expect(e.top.threadId || e.top.topicId).toBe('t-mine');
      const peek = peekData(e.top);
      expect(peek.headline).toBe('Militants attack Reko Diq mine');
      expect(peek.crisisType).toBe('conflict');
      expect(peek.primaryCountry).toBe('Pakistan');
    }
  });

  it('a lead with no primaryIso3 lights all its countries faintly', () => {
    const out = withLeadLighting([], { ...LEAD, primaryIso3: null });
    expect(out).toHaveLength(4);
    expect(out.every((e) => e.strength === 'faint')).toBe(true);
    expect(out[0].top.primaryCountry).toBeUndefined();
  });

  it('lights a primaryIso3 that is missing from iso3[] too', () => {
    const out = byIso(withLeadLighting([], { ...LEAD, iso3: ['AUS'] }));
    expect(Object.keys(out).sort()).toEqual(['AUS', 'PAK']);
    expect(out.PAK.strength).toBe('strong');
  });

  it('returns the list unchanged for a lead with no countries or no story id', () => {
    const shading = storiesForShading(TOPICS, []);
    expect(withLeadLighting(shading, { ...LEAD, primaryIso3: null, iso3: [] })).toBe(shading);
    expect(withLeadLighting(shading, { ...LEAD, storyId: null })).toBe(shading);
  });

  it('keeps an ISO3 with no polygon in the list (the maps skip what they cannot draw)', () => {
    const out = withLeadLighting([], { ...LEAD, primaryIso3: 'ZZZ', iso3: ['ZZZ'] });
    expect(out).toEqual([expect.objectContaining({ iso3: 'ZZZ', strength: 'strong' })]);
  });

  it('a lit country replaces a focus outline, and a later focus outline leaves the lit entry alone', () => {
    const outlined = withFocusOutline([], 'PAK', 'Pakistan');
    const lit = withLeadLighting(outlined, LEAD);
    expect(byIso(lit).PAK.outlineOnly).toBeUndefined();
    expect(byIso(lit).PAK.strength).toBe('strong');
    expect(withFocusOutline(withLeadLighting([], LEAD), 'PAK', 'Pakistan')).toHaveLength(4);
  });
});
