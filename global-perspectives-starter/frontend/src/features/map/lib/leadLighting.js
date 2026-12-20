import { crisisTypeForCategory, crisisHueForCategory } from '@/shared/lib/crisisHue.js';
import { iso3Name } from '@/shared/lib/situationLabels.js';

const storyKey = (t) => t?.threadId || t?.topicId || null;

export function withLeadLighting(shading, lead) {
  const list = Array.isArray(shading) ? shading : [];
  if (!lead || !lead.storyId) return shading;
  const primary = typeof lead.primaryIso3 === 'string' && lead.primaryIso3 ? lead.primaryIso3 : null;
  const countries = [...new Set([...(Array.isArray(lead.iso3) ? lead.iso3 : []), primary])]
    .filter((c) => typeof c === 'string' && c)
    .sort((a, b) => (a === primary) - (b === primary));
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
