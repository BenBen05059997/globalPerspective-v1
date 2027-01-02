import { reportFields } from '@/shared/lib/storyReports.js';
import { resolveCountry } from '@/shared/lib/countries.js';

const ALLOWED_CHECKS = new Set(['same_step', 'related_reaction']);
const RTL_LANGS = new Set(['ar', 'fa', 'he', 'ur', 'ps', 'yi', 'sd', 'ug', 'dv', 'ckb']);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SMALL_WORDS = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten' };

const KIND_MAP = {
  state: { label: 'State outlet', warn: true },
  party: { label: 'Party outlet', warn: true },
  private: { label: 'Private', warn: false },
  public: { label: 'Public', warn: false },
  independent: { label: 'Independent', warn: false },
  exile: { label: 'Exile', warn: false },
};

const TIME_SOURCE_MAP = {
  feed: 'feed time',
  sitemap: 'sitemap time, may be an update',
  page: 'page time',
  html: 'page time',
};

export function isRtlLanguage(lang) {
  if (!lang || typeof lang !== 'string') return false;
  const base = lang.toLowerCase().split(/[-_]/)[0];
  return RTL_LANGS.has(base);
}

export function yearOf(value) {
  if (!value || typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{4})-/);
  if (m) return Number(m[1]);
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).getUTCFullYear();
}

export function formatUtcTime(value, { withYear = false, refYear = null } = {}) {
  if (!value || typeof value !== 'string') return null;
  const s = value.trim();
  const dayOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dayOnly) {
    const mon = MONTHS[Number(dayOnly[2]) - 1];
    if (!mon) return null;
    const yr = Number(dayOnly[1]);
    const day = Number(dayOnly[3]);
    const showYear = withYear || (refYear != null && yr !== refYear);
    return showYear ? `${day} ${mon} ${yr}` : `${day} ${mon}`;
  }
  const ms = Date.parse(s);
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms);
  const day = d.getUTCDate();
  const mon = MONTHS[d.getUTCMonth()];
  const yr = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const showYear = withYear || (refYear != null && yr !== refYear);
  return showYear ? `${day} ${mon} ${yr}, ${hh}:${mm} UTC` : `${day} ${mon}, ${hh}:${mm} UTC`;
}

export function formatTimeSource(source) {
  if (!source || typeof source !== 'string') return null;
  return TIME_SOURCE_MAP[source.toLowerCase()] || null;
}

export function kindInfo(kind) {
  if (!kind || typeof kind !== 'string') return { label: 'Kind not on our list', warn: false };
  return KIND_MAP[kind.toLowerCase()] || { label: 'Kind not on our list', warn: false };
}

export function hasNonLatin(text) {
  return /[^\u0020-\u024F\s\d.,:;!?'"()\-/&–—]/.test(text || '');
}

export function splitOutletName(raw) {
  const s = String(raw || '').trim();
  if (!s) return { primary: '', native: null, primaryNonLatin: false };
  const m = s.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (!m) return { primary: s, native: null, primaryNonLatin: hasNonLatin(s) };
  const left = m[1].trim();
  const right = m[2].trim();
  if (hasNonLatin(left) && !hasNonLatin(right)) return { primary: right, native: left, primaryNonLatin: false };
  if (!hasNonLatin(left) && hasNonLatin(right)) return { primary: left, native: right, primaryNonLatin: false };
  return { primary: s, native: null, primaryNonLatin: hasNonLatin(s) };
}

export function countryLabel(iso3) {
  if (!iso3 || typeof iso3 !== 'string') return 'Unknown';
  return resolveCountry(iso3)?.name || iso3;
}

export function normalizeUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const cleaned = url.trim().replace(/&amp;/g, '&');
  if (!cleaned) return '';
  try {
    const u = new URL(cleaned);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.protocol.toLowerCase()}//${host}${path}${u.search}`;
  } catch {
    return cleaned.replace(/\/+$/, '');
  }
}

export function urlsDiffer(liveSources, snapshotSources) {
  const live = new Set((liveSources || []).map((s) => normalizeUrl(s?.url)).filter(Boolean));
  const snap = new Set((snapshotSources || []).map((s) => normalizeUrl(s?.url)).filter(Boolean));
  if (!live.size || !snap.size) return false;
  if (live.size !== snap.size) return true;
  for (const u of live) if (!snap.has(u)) return true;
  return false;
}

function groupByCountryAndOutlet(items, countryOrder) {
  const byCountry = new Map();
  for (const iso3 of countryOrder) byCountry.set(iso3, new Map());

  for (const it of items) {
    const iso3 = it.country || 'UNK';
    if (!byCountry.has(iso3)) byCountry.set(iso3, new Map());
    const outletMap = byCountry.get(iso3);
    const key = it.outlet;
    if (!outletMap.has(key)) {
      const parts = splitOutletName(key);
      outletMap.set(key, {
        outlet: key,
        primaryName: parts.primary,
        nativeName: parts.native,
        primaryNonLatin: parts.primaryNonLatin,
        kind: kindInfo(it.kind),
        language: it.language,
        rtl: it.rtl,
        items: [],
      });
    }
    outletMap.get(key).items.push(it);
  }

  const out = [];
  for (const [iso3, outletMap] of byCountry.entries()) {
    if (!outletMap.size) continue;
    const outlets = [...outletMap.values()].map((g) => ({
      ...g,
      items: [...g.items].sort((a, b) => {
        if (a.timeMs != null && b.timeMs != null) return b.timeMs - a.timeMs;
        if (a.timeMs != null) return -1;
        if (b.timeMs != null) return 1;
        return a.order - b.order;
      }),
    }));
    out.push({
      iso3,
      country: countryLabel(iso3),
      outlets,
    });
  }
  return out;
}

function classifyOutlet(o, matchedCounts, storyTimeMs, storyTimeShort, refYear) {
  const key = `${o.country || ''}::${o.outlet || ''}`;
  const parts = splitOutletName(o.outlet);
  const kind = kindInfo(o.kind);
  const oldestShort = formatUtcTime(o.oldestItemTime, { refYear });
  const oldestMs = o.oldestItemTime ? Date.parse(o.oldestItemTime) : Number.NaN;
  const startsAfter = !Number.isNaN(oldestMs) && !Number.isNaN(storyTimeMs) && oldestMs > storyTimeMs;
  const base = {
    country: o.country || 'UNK',
    outlet: o.outlet,
    primaryName: parts.primary,
    nativeName: parts.native,
    primaryNonLatin: parts.primaryNonLatin,
    kind,
    language: o.language || null,
    rtl: isRtlLanguage(o.language),
  };

  const matchCount = matchedCounts.get(key) || 0;
  // A saved headline can survive a later failed read. Report both facts.
  const saved = matchCount > 0 ? 'earlier headline retained' : null;
  if (o.state === 'barred') {
    return { ...base, category: 'barred', summary: 'not read: its terms bar automated reading', detail: saved };
  }

  if (o.state === 'could not be read' || o.state === 'no address') {
    const why = o.reason
      ? `could not be read: ${o.reason}`
      : o.state === 'no address'
        ? 'not read: no readable address on file'
        : 'could not be read';
    return { ...base, category: 'unreadable', summary: why, detail: saved };
  }

  if (matchCount > 0) {
    let detail = 'list carries no times';
    if (oldestShort) {
      detail = startsAfter
        ? `list starts ${oldestShort}, after the step`
        : `list reaches back to ${oldestShort}`;
    }
    return {
      ...base,
      category: 'matched',
      summary: matchCount === 1 ? 'matching headline' : 'matching headlines',
      detail,
    };
  }

  if ((o.counts?.collected || 0) > 0 && o.counts?.clean === 0) {
    return {
      ...base,
      category: 'filtered',
      summary: `nothing left to match: all ${o.counts.collected} items collected were filtered out before the match`,
      detail: null,
    };
  }

  if (!oldestShort) {
    return {
      ...base,
      category: 'no_times',
      summary: 'no headline linked',
      detail: 'list carries no times, so we cannot tell whether it reaches back to the step',
    };
  }

  if (startsAfter) {
    const stepPart = storyTimeShort ? ` (${storyTimeShort})` : '';
    return {
      ...base,
      category: 'after_step',
      summary: `list starts ${oldestShort}, after the step${stepPart}. Earlier headlines unknown`,
      detail: null,
    };
  }

  return {
    ...base,
    category: 'no_match',
    summary: 'no headline linked to this update',
    detail: `list reaches back to ${oldestShort}`,
  };
}

function countWord(n) {
  return SMALL_WORDS[n] || String(n);
}

// Feed timestamps can reflect edits. Keep them separate from other time sources.
function feedWindow(items) {
  if (items.length < 2 || items.some((it) => !it.feedTimestamp)) return null;
  const times = items.map((it) => it.timeMs);
  const start = new Date(Math.min(...times)).toISOString();
  const end = new Date(Math.max(...times)).toISOString();
  const first = formatUtcTime(start, { withYear: true });
  const last = formatUtcTime(end, { withYear: true });
  if (first === last) return first;
  if (start.slice(0, 10) === end.slice(0, 10)) {
    return first.replace(' UTC', '') + '–' + end.slice(11, 16) + ' UTC';
  }
  return first + ' – ' + last;
}

export function buildLocalViewModel(data, liveSources = []) {
  if (!data || typeof data !== 'object') return null;
  const story = data.story || {};
  const countryOrder = Array.isArray(story.countries) ? story.countries : [];
  const rawItems = Array.isArray(data.items) ? data.items : [];
  const refYear = yearOf(data.runAt);
  const verified = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const entry = rawItems[i];
    if (!ALLOWED_CHECKS.has(entry?.check)) continue;
    const item = entry.item;
    if (!item?.headline || !reportFields({ url: item.link }).url) continue;
    const undated = Boolean(item.undated) || !item.time;
    const timeFormatted = undated ? null : formatUtcTime(item.time, { refYear });
    const parsedMs = !undated && item.time ? Date.parse(item.time) : Number.NaN;
    verified.push({
      id: item.itemId || item.link,
      order: i,
      earlierCheck: entry.readAt && entry.readAt !== data.runAt ? formatUtcTime(entry.readAt, { refYear }) : null,
      check: entry.check,
      country: item.country || 'UNK',
      outlet: item.outlet || 'Unknown outlet',
      kind: item.kind ?? null,
      language: item.language || null,
      rtl: isRtlLanguage(item.language),
      headline: item.headline,
      translation: typeof entry.translation === 'string' && entry.translation.trim() ? entry.translation.trim() : null,
      link: item.link,
      undated: undated || !timeFormatted,
      timeFormatted,
      feedTimestamp: item.timeSource === 'feed' && Number.isFinite(parsedMs) && item.time.includes('T'),
      timeMs: Number.isNaN(parsedMs) ? null : parsedMs,
      timeSourceLabel: undated ? null : formatTimeSource(item.timeSource),
    });
  }

  const sameStepItems = verified.filter((it) => it.check === 'same_step');
  const reactionItems = verified.filter((it) => it.check === 'related_reaction');
  const sameStep = groupByCountryAndOutlet(sameStepItems, countryOrder);
  const reactions = groupByCountryAndOutlet(reactionItems, countryOrder);

  const matchedCounts = new Map();
  for (const it of verified) {
    const k = `${it.country}::${it.outlet}`;
    matchedCounts.set(k, (matchedCounts.get(k) || 0) + 1);
  }

  const storyTimeMs = story.time ? Date.parse(story.time) : Number.NaN;
  const storyTimeShort = formatUtcTime(story.time, { refYear });

  const rawOutlets = Array.isArray(data.outlets) ? data.outlets : [];
  const isCurrent = (o) => !o.readAt || o.readAt === data.runAt;
  const classified = rawOutlets.map((o) => ({
    ...classifyOutlet(o, matchedCounts, storyTimeMs, storyTimeShort, refYear),
    earlierCheck: isCurrent(o) ? null : formatUtcTime(o.readAt, { refYear }),
  }));

  const ledgerByCountryMap = new Map();
  for (const iso3 of countryOrder) ledgerByCountryMap.set(iso3, []);
  for (const row of classified) {
    if (!ledgerByCountryMap.has(row.country)) ledgerByCountryMap.set(row.country, []);
    ledgerByCountryMap.get(row.country).push(row);
  }
  const ledgerByCountry = [];
  for (const [iso3, outlets] of ledgerByCountryMap.entries()) {
    if (!outlets.length) continue;
    const noTimes = outlets.filter((o) => o.category === 'no_times');
    const regular = noTimes.length > 1 ? outlets.filter((o) => o.category !== 'no_times') : outlets;
    ledgerByCountry.push({
      iso3,
      country: countryLabel(iso3),
      totalCount: outlets.length,
      outlets: regular,
      noTimesGroup: noTimes.length > 1 ? {
        outlets: noTimes,
        summary: `no headline linked · these ${countWord(noTimes.length)} lists carry no times, so we cannot tell whether they reach back to the step`,
      } : null,
    });
  }

  const counts = { matched: 0, no_match: 0, after_step: 0, no_times: 0, filtered: 0, unreadable: 0, barred: 0 };
  for (const row of classified) counts[row.category] += 1;

  const readList = rawOutlets.filter((o) => isCurrent(o) && o.state !== 'barred' && o.state !== 'could not be read' && o.state !== 'no address');
  const readOutlets = readList.length;
  const readCountryCount = new Set(readList.map((o) => o.country).filter(Boolean)).size;
  const totalOutlets = rawOutlets.length;

  const summaryParts = [];
  if (counts.matched) summaryParts.push(`${counts.matched} with a matching headline`);
  if (counts.no_match) summaryParts.push(`${counts.no_match} with no linked headline`);
  if (counts.after_step) summaryParts.push(`${counts.after_step} list starts after the step`);
  if (counts.no_times) summaryParts.push(`${counts.no_times} ${counts.no_times === 1 ? 'list carries' : 'lists carry'} no times`);
  if (counts.filtered) summaryParts.push(`${counts.filtered} filtered out`);
  if (counts.unreadable) summaryParts.push(`${counts.unreadable} could not be read`);
  if (counts.barred) summaryParts.push(`${counts.barred} barred`);

  const ledgerSummary = [`${totalOutlets} ${totalOutlets === 1 ? 'outlet' : 'outlets'} on file`, ...summaryParts].join(' · ');
  const internationalSources = Array.isArray(data.internationalSources) ? data.internationalSources : [];
  const liveUrlCount = (liveSources || []).map((s) => normalizeUrl(s?.url)).filter(Boolean).length;
  const snapUrlCount = internationalSources.map((s) => normalizeUrl(s?.url)).filter(Boolean).length;
  const currentSourcesMissing = liveUrlCount === 0 && snapUrlCount > 0;
  const liveDrift = urlsDiffer(liveSources, internationalSources);
  const earlierReads = Array.isArray(data.earlierReads)
    ? data.earlierReads
      .filter((r) => r?.runAt && Array.isArray(r.internationalSources))
      .map((r) => ({
        ...r,
        runAtShort: formatUtcTime(r.runAt, { refYear }),
        outletNames: (r.outlets || []).map((o) => splitOutletName(o).primary),
      }))
    : [];

  const note = typeof data.note === 'string' && data.note.trim() ? data.note.trim() : null;
  const eventId = story.eventId || '';

  return {
    runAt: data.runAt || null,
    refYear,
    runAtShort: formatUtcTime(data.runAt),
    runAtFull: formatUtcTime(data.runAt, { withYear: true }),
    shortStepId: eventId ? eventId.slice(0, 8) : null,
    matchedCount: verified.length,
    feedWindow: feedWindow(verified),
    reactionCount: reactionItems.length,
    matchedOutletCount: matchedCounts.size,
    readOutlets,
    readCountryCount,
    totalOutlets,
    sameStep,
    reactions,
    internationalSources,
    currentSourcesMissing,
    liveDrift,
    earlierReads,
    ledgerByCountry,
    ledgerCounts: counts,
    ledgerSummary,
    note,
  };
}
