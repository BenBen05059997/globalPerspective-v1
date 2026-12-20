import { crisisTypeForCategory, crisisHueForCategory } from '@/shared/lib/crisisHue.js';

export function peekData(topic, opts = {}) {
  if (!topic || typeof topic !== 'object' || !topic.title) return null;
  const { asOf = null } = opts;

  const out = { headline: topic.title, hint: 'Click to open the story card' };

  if (topic.category) {
    out.crisisType = crisisTypeForCategory(topic.category);
    out.category = String(topic.category);
    out.hue = crisisHueForCategory(topic.category);
  }

  const country = topic.primaryCountry || (Array.isArray(topic.regions) ? topic.regions[0] : null);
  if (country) out.primaryCountry = country;

  const n = Array.isArray(topic.sources) ? topic.sources.length : (Number.isFinite(topic.sources) ? topic.sources : 0);
  if (n > 0) out.sourcesLabel = `${n} source${n === 1 ? '' : 's'}`;

  if (asOf) {
    const d = new Date(asOf);
    if (!Number.isNaN(d.getTime())) {
      out.updatedLabel = `updated ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    }
  }

  return out;
}

export default peekData;
