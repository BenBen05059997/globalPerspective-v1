import { parentCountry } from '@/shared/lib/countries.js';
import { crisisHueForCategory, crisisTypeForCategory } from '@/shared/lib/crisisHue.js';

export function threadIdOf(item) {
  const id = item && typeof item.threadId === 'string' ? item.threadId : '';
  return /^thread-/.test(id) ? id : null;
}

export function placeNames(item) {
  if (!item) return [];
  if (Array.isArray(item.regions)) return item.regions.filter(Boolean);
  if (typeof item.region === 'string') return item.region.split('·').map((r) => r.trim()).filter(Boolean);
  return [];
}

export function buildDailySlides(brief) {
  if (!brief) return [];
  const slides = [{ key: 'day', kind: 'day', label: 'THE DAY' }];
  (brief.topStories || []).forEach((story, i) => {
    if (!story?.title) return;
    slides.push({ key: `story-${i}`, kind: 'story', label: `STORY ${i + 1}`, story, index: i });
  });
  if (brief.countryToWatch?.countryName) {
    slides.push({ key: 'watch', kind: 'watch', label: 'COUNTRY TO WATCH', countryToWatch: brief.countryToWatch, risingThread: brief.risingThread });
  }
  return slides;
}

export function buildWeeklySlides(brief) {
  if (!brief) return [];
  const slides = [{ key: 'week', kind: 'week', label: 'THE WEEK' }];
  (brief.signals || []).forEach((signal, i) => {
    if (!signal?.fact && !signal?.lede) return;
    slides.push({ key: `signal-${i}`, kind: 'signal', label: `SIGNAL ${i + 1}`, signal, index: i });
  });
  if ((brief.watch || []).length > 0) {
    slides.push({ key: 'next', kind: 'next', label: 'NEXT WEEK', watch: brief.watch });
  }
  return slides;
}

function firstIso3(item) {
  if (Array.isArray(item?.iso3) && item.iso3[0]) return item.iso3[0];
  for (const name of placeNames(item)) {
    const c = parentCountry(name);
    if (c) return c.iso3;
  }
  return null;
}

export function firstCountry(item) {
  const iso3 = firstIso3(item);
  return iso3 ? parentCountry(iso3) : null;
}

export function mapFocusForDailySlide(slide) {
  if (!slide) return null;
  if (slide.kind === 'story') return firstIso3(slide.story);
  if (slide.kind === 'watch') return firstIso3({ iso3: slide.countryToWatch?.iso3, regions: [slide.countryToWatch?.countryName] });
  return null;
}

export function mapFocusForWeeklySlide(slide) {
  if (!slide) return null;
  if (slide.kind === 'signal') return firstIso3(slide.signal);
  return null;
}

export function shadingForDailySlides(brief) {
  const out = [];
  const seen = new Set();
  const push = (country, category, count) => {
    if (!country || seen.has(country.iso3)) return;
    seen.add(country.iso3);
    out.push({
      iso3: country.iso3, count: count || 1, top: { title: country.name, category },
      crisisType: crisisTypeForCategory(category), hue: crisisHueForCategory(category),
    });
  };
  for (const s of (brief?.topStories || [])) push(firstCountry(s), s.category, s.sourceCount);
  const ctw = brief?.countryToWatch;
  if (ctw?.countryName) push(firstCountry({ iso3: ctw.iso3, regions: [ctw.countryName] }), 'conflict', 1);
  return out;
}

export function shadingForWeeklySlides(brief) {
  const out = [];
  const seen = new Set();
  for (const s of (brief?.signals || [])) {
    const iso3 = firstIso3(s);
    if (!iso3 || seen.has(iso3)) continue;
    seen.add(iso3);
    const category = undefined;
    out.push({
      iso3, count: 1, top: { title: s.lede, category },
      crisisType: crisisTypeForCategory(category), hue: crisisHueForCategory(category),
    });
  }
  return out;
}

export function peekInputForStory(story) {
  if (!story) return null;
  return { title: story.title, category: story.category, regions: story.regions, sources: story.sourceCount };
}
export function peekInputForSignal(signal) {
  if (!signal) return null;
  return {
    title: signal.lede, category: undefined,
    regions: placeNames(signal).length ? placeNames(signal) : undefined, sources: signal.sources,
  };
}
