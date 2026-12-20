import { parentCountry, COUNTRIES } from '@/shared/lib/countries.js';
import { crisisHueForCategory } from '@/shared/lib/crisisHue.js';
import { threadKeys } from '@/features/map/lib/threadKeys.js';
import { iso3Name } from '@/shared/lib/situationLabels.js';

export function situationForFocus(situations, focus) {
  if (!focus || !Array.isArray(situations)) return null;
  return situations.find((s) => s.id === focus)
    || situations.find((s) => Array.isArray(s.aliases) && s.aliases.includes(focus))
    || null;
}

export function stampTopic(storyId, story) {
  if (!storyId || !story?.title) return null;
  const primary = story.newestStep?.primaryIso3 || null;
  const iso3 = [...new Set([primary, ...(Array.isArray(story.iso3) ? story.iso3 : [])].filter(Boolean))];
  return {
    threadId: storyId, storyId, title: story.title, name: story.name || null, category: story.category || null, iso3,
    ...(iso3.length ? { primaryCountry: iso3Name(iso3[0]) } : {}),
  };
}

export function topicForStory(topics, storyId, stories = null) {
  if (!storyId || !Array.isArray(topics)) return null;
  const stamp = stories?.[storyId] || null;
  const named = (t) => (stamp?.name && !t.name ? { ...t, name: stamp.name } : t);
  const own = topics.find((t) => (t.threadId || t.topicId) === storyId);
  if (own) return named(own);
  const item = topics.find((t) => t.storyId === storyId);
  if (item) return named({ ...item, threadId: storyId });
  return stampTopic(storyId, stamp);
}

export function situationForThread(situations, threadId) {
  if (!threadId || !Array.isArray(situations)) return null;
  return situations.find((s) => threadKeys(s).includes(threadId)) || null;
}

function threadCountries(thread) {
  const out = [];
  const add = (c) => { if (c && !out.some((x) => x.iso3 === c.iso3)) out.push(c); };
  if (Array.isArray(thread.iso3) && thread.iso3.length) thread.iso3.forEach((code) => add(parentCountry(code)));
  else (thread.places || []).forEach((p) => add(parentCountry(p?.name)));
  return out;
}

export function topicFromWebIndex(index, threadId) {
  const t = threadId && index?.threads ? index.threads[threadId] : null;
  if (!t || !t.title) return null;
  const countries = threadCountries(t);
  return {
    threadId, title: t.title, fromIndex: true,
    iso3: countries.map((c) => c.iso3), regions: countries.map((c) => c.name),
  };
}

export function countryForParam(param) {
  if (!param) return null;
  const found = parentCountry(param);
  if (found) return found;
  const t = param.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(t)) return null;
  const iso3 = Object.keys(COUNTRIES).find((k) => String(COUNTRIES[k].iso2 || '').toUpperCase() === t);
  return iso3 ? { iso3, name: COUNTRIES[iso3].name } : null;
}

export function isUnknownCountryCode(param) {
  return Boolean(param) && /^[A-Za-z]{2,3}$/.test(param.trim()) && !countryForParam(param);
}

export function countryCardName(param) {
  if (!param) return null;
  const c = countryForParam(param);
  return c && /^[A-Za-z]{2,3}$/.test(param.trim()) ? c.name : param;
}

export function withFocusOutline(shading, iso3, name) {
  if (!iso3 || shading.some((e) => e.iso3 === iso3)) return shading;
  return [...shading, { iso3, count: 0, dim: true, outlineOnly: true, top: { title: name || iso3 }, crisisType: 'neutral', hue: crisisHueForCategory(null) }];
}
