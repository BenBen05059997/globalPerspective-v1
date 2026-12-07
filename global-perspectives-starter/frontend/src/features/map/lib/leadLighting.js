// leadLighting — the map lights the home page's lead story (first-screen decision 6): the country of
// its newest step strongly, its other countries faintly. Pure: it only adds to the country-wash list
// that storyShading.js builds, in the same entry shape, plus `strength` and `lead`. Both map modes
// draw `strength` as intensity of the crisis-type hue (shared/map/legend.js shadeStrength); level is
// never a colour (decision 0013).
import { crisisTypeForCategory, crisisHueForCategory } from '@/shared/lib/crisisHue.js';
import { iso3Name } from '@/shared/lib/situationLabels.js';

const storyKey = (t) => t?.threadId || t?.topicId || null;

/**
 * withLeadLighting(shading, lead) -> shading with the lead story's countries added, or replacing the
 * entry already there for the same country.
 *   lead = { storyId, title, category, primaryIso3, iso3[] } or null (null: the list unchanged).
 * The `primaryIso3` entry gets `strength: 'strong'`, the others `'faint'`; all get `lead: true`. A lead
 * with no `primaryIso3` lights all its countries faintly. Hue and crisis type come from the lead's
 * category. `top` is today's topic for the story when the list already holds it (richer hover
 * preview), else `{ threadId: storyId, title, category, primaryCountry }`; either way the hover
 * preview (peekData) and click-to-select (selectStory reads `threadId`) open the lead story. Other
 * stories already shading a lit country stay in its `stories` and `count`. Lit entries come last,
 * the strong one at the very end, so their brighter outline is drawn over neighbouring washes. An
 * ISO3 with no polygon is kept: both maps skip an entry they cannot draw.
 */
export function withLeadLighting(shading, lead) {
  const list = Array.isArray(shading) ? shading : [];
  if (!lead || !lead.storyId) return shading;
  const primary = typeof lead.primaryIso3 === 'string' && lead.primaryIso3 ? lead.primaryIso3 : null;
  const countries = [...new Set([...(Array.isArray(lead.iso3) ? lead.iso3 : []), primary])]
    .filter((c) => typeof c === 'string' && c)
    .sort((a, b) => (a === primary) - (b === primary)); // strong last
  if (!countries.length) return shading;

  const top = list.flatMap((e) => e.stories || []).find((t) => storyKey(t) === lead.storyId)
    || { threadId: lead.storyId, title: lead.title, category: lead.category, ...(primary ? { primaryCountry: iso3Name(primary) } : {}) };
  const crisisType = crisisTypeForCategory(lead.category);
  const hue = crisisHueForCategory(lead.category);

  const lit = countries.map((iso3) => {
    const prev = list.find((e) => e.iso3 === iso3 && !e.outlineOnly);
    const stories = [top, ...(prev?.stories || []).filter((t) => storyKey(t) !== lead.storyId)];
    return {
      iso3, count: stories.length, stories, top, crisisType, hue,
      strength: iso3 === primary ? 'strong' : 'faint', lead: true,
    };
  });
  return [...list.filter((e) => !countries.includes(e.iso3)), ...lit];
}
