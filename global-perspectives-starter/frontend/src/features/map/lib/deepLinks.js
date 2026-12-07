// deepLinks — how the map console resolves its address (shared/lib/links.js mapHref builds it):
//   ?focus=<situation id>   a situation by its id, or by an old id it absorbed (`aliases[]`: news
//                           situations are keyed `news#<ISO3>#<threadId>` since L2-JOINS; the tracker
//                           keeps the per-story ids they replaced so old links still land)
//   ?story=<threadId>       today's topic with that thread (or topic) id, or today's story with that
//                           story id (an item's `storyId`, else its stamp in today.json `stories`);
//                           else the situation that carries the thread; else the thread in the story-web index
//                           (`web_index.threads[threadId]`: title + places), shown as a story card
//   ?country=<ISO3 | name>  the country (resolveCountry / parentCountry), flown to and outlined
// Pure: no fetches, no React.
import { parentCountry, COUNTRIES } from '@/shared/lib/countries.js';
import { crisisHueForCategory } from '@/shared/lib/crisisHue.js';
import { threadKeys } from '@/features/map/lib/threadKeys.js';
import { iso3Name } from '@/shared/lib/situationLabels.js';

/** The situation a ?focus= id names: its own id, else the situation that absorbed it. */
export function situationForFocus(situations, focus) {
  if (!focus || !Array.isArray(situations)) return null;
  return situations.find((s) => s.id === focus)
    || situations.find((s) => Array.isArray(s.aliases) && s.aliases.includes(focus))
    || null;
}

/** A story stamp of today.json (`stories[storyId]`) as the topic shape the story card, the peek and the map read: the newest
 *  step's country first in `iso3`. Nothing is added that the stamp does not hold. */
export function stampTopic(storyId, story) {
  if (!storyId || !story?.title) return null;
  const primary = story.newestStep?.primaryIso3 || null;
  const iso3 = [...new Set([primary, ...(Array.isArray(story.iso3) ? story.iso3 : [])].filter(Boolean))];
  return {
    threadId: storyId, storyId, title: story.title, name: story.name || null, category: story.category || null, iso3,
    ...(iso3.length ? { primaryCountry: iso3Name(iso3[0]) } : {}),
  };
}

/** Today's story a ?story= id names: the topic with that thread (or topic) id; else an edition item whose `storyId` is that id
 *  (its thread may be one merged into the story); else the story's own stamp in `stories` (a story of today's view with no item in
 *  the latest run). The story's name rides along when its stamp has one. */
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

/** The situation that carries a thread: its own `threadId`, or one of the `threadIds[]` of the stories it grouped. */
export function situationForThread(situations, threadId) {
  if (!threadId || !Array.isArray(situations)) return null;
  return situations.find((s) => threadKeys(s).includes(threadId)) || null;
}

/** The countries of a story-web thread: its `iso3[]` when the read API sends one, else its places
 *  (most-mentioned first) resolved to countries. Regions and seas are dropped. */
function threadCountries(thread) {
  const out = [];
  const add = (c) => { if (c && !out.some((x) => x.iso3 === c.iso3)) out.push(c); };
  if (Array.isArray(thread.iso3) && thread.iso3.length) thread.iso3.forEach((code) => add(parentCountry(code)));
  else (thread.places || []).forEach((p) => add(parentCountry(p?.name)));
  return out;
}

/** A thread from the story-web index as the topic shape StoryCard reads ({ threadId, title, iso3,
 *  regions }), or null when the index does not know the thread. `fromIndex` marks it as not part of
 *  today's feed (the card then shows no feed date). */
export function topicFromWebIndex(index, threadId) {
  const t = threadId && index?.threads ? index.threads[threadId] : null;
  if (!t || !t.title) return null;
  const countries = threadCountries(t);
  return {
    threadId, title: t.title, fromIndex: true,
    iso3: countries.map((c) => c.iso3), regions: countries.map((c) => c.name),
  };
}

/** ?country= -> { iso3, name } (a display name, alias, ISO3 or two-letter ISO2 code; a place inside one
 *  country gives that country) or null for a region / unknown text. */
export function countryForParam(param) {
  if (!param) return null;
  const found = parentCountry(param);
  if (found) return found;
  const t = param.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(t)) return null;
  const iso3 = Object.keys(COUNTRIES).find((k) => String(COUNTRIES[k].iso2 || '').toUpperCase() === t);
  return iso3 ? { iso3, name: COUNTRIES[iso3].name } : null;
}

/** True for text that is shaped like a country code (2 or 3 letters) but names no country. The card
 *  then says so, instead of "No coverage" for a country that does not exist. */
export function isUnknownCountryCode(param) {
  return Boolean(param) && /^[A-Za-z]{2,3}$/.test(param.trim()) && !countryForParam(param);
}

/** The name the country card is opened with: the canonical name for an ISO3 / ISO2 code, else the text
 *  as given (records keyed under an older spelling still resolve through the read API's key list). */
export function countryCardName(param) {
  if (!param) return null;
  const c = countryForParam(param);
  return c && /^[A-Za-z]{2,3}$/.test(param.trim()) ? c.name : param;
}

/** The map's country washes plus an outline-only entry for the focused country when it has no wash
 *  of its own (a country deep link, or a story from the index), so both map modes can outline it. */
export function withFocusOutline(shading, iso3, name) {
  if (!iso3 || shading.some((e) => e.iso3 === iso3)) return shading;
  return [...shading, { iso3, count: 0, dim: true, outlineOnly: true, top: { title: name || iso3 }, crisisType: 'neutral', hue: crisisHueForCategory(null) }];
}
