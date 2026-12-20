import { COUNTRIES } from '@/shared/lib/countries.js';
import { itemState } from '@/shared/lib/questionStates.js';

function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

const NAME_ENTRIES = Object.entries(COUNTRIES).map(([iso3, c]) => [iso3, c.name]).sort((a, b) => b[1].length - a[1].length);

export function placesInText(text) {
  if (!text) return [];
  let working = ` ${text} `;
  const found = [];
  for (const [iso3, name] of NAME_ENTRIES) {
    const re = new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i');
    if (re.test(working)) {
      found.push(iso3);
      working = working.replace(re, (m) => ' '.repeat(m.length));
    }
  }
  return found;
}

export function itemPlaces(item) {
  return placesInText(`${item.title || item.storyTitle || ''} ${item.trigger || item.question || ''}`);
}

export function itemStoryId(item) {
  return /^thread-/.test(item?.clusterKey || '') ? item.clusterKey : null;
}

export function forecastPlaceCounts(items) {
  const byIso3 = new Map();
  for (const item of items || []) {
    const places = new Set(itemPlaces(item));
    const st = itemState(item);
    for (const iso3 of places) {
      const entry = byIso3.get(iso3) || { iso3, name: COUNTRIES[iso3]?.name || iso3, fired: 0, notFired: 0, awaiting: 0, pastUnchecked: 0, void: 0, all: 0, items: [] };
      if (st === 'yes') entry.fired += 1;
      else if (st === 'no') entry.notFired += 1;
      else if (st === 'awaiting') entry.awaiting += 1;
      else if (st === 'past_deadline_unchecked') entry.pastUnchecked += 1;
      else if (st === 'void') entry.void += 1;
      entry.all += 1;
      entry.items.push(item);
      byIso3.set(iso3, entry);
    }
  }
  return [...byIso3.values()]
    .map((e) => ({ ...e, total: e.fired + e.notFired }))
    .sort((a, b) => b.all - a.all);
}
