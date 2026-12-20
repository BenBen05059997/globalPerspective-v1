import { dropRedatedRepeats } from '@/shared/lib/dropRedatedRepeats.js';
import { getTopicRegion } from '@/shared/lib/countryMapping';
import { crisisTypeForCategory } from '@/shared/lib/crisisHue';
import { deriveHeadline } from '@/shared/lib/riskTiers';

export const MS_DAY = 86400000;

export const CATEGORY_ORDER = ['politics', 'economy', 'conflict', 'military', 'disaster', 'climate', 'energy', 'technology', 'science', 'business', 'health', 'society', 'other'];

export const CRISIS_TYPES = ['conflict', 'political', 'economic', 'humanitarian'];

export const ARCHIVE_DAYS = 30;

export const WINDOWS = [
  { value: '1d', phrase: 'last 24 hours', label: '24 h', days: 1, span: 3 },
  { value: '3d', phrase: 'last 3 days', label: '3 d', days: 3, span: 3 },
  { value: '7d', phrase: 'last 7 days', label: '7 d', days: 7, span: 7 },
  { value: '30d', phrase: 'last 30 days', label: '30 d', days: Infinity, span: ARCHIVE_DAYS },
];
export const DEFAULT_WINDOW = '30d';
export const SORTS = [
  { value: 'articles', label: 'Most covered' },
  { value: 'recent', label: 'Most recent' },
  { value: 'rising', label: 'Rising first' },
];

const windowOf = (value) => WINDOWS.find((w) => w.value === value) || WINDOWS[WINDOWS.length - 1];

const utcDay = (ms) => Math.floor(ms / MS_DAY);

export function daysSince(dateStr, now = Date.now()) {
  return utcDay(now) - utcDay(Date.parse(`${dateStr}T00:00:00Z`));
}

export const dayKeyAgo = (ago, now = Date.now()) => new Date((utcDay(now) - ago) * MS_DAY).toISOString().slice(0, 10);

function validIso(v) {
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function daysWithNews(n, inDays = null) {
  return `${n} ${n === 1 ? 'day' : 'days'} with news${inDays ? ` in ${inDays} days` : ''}`;
}

export function eventCount(n) {
  return `${n} ${n === 1 ? 'step' : 'steps'}`;
}

function actionPathTitle(entries) {
  return entries[0].title;
}

export function listCounts(events, days) {
  return `In ${ARCHIVE_DAYS} days: ${eventCount(events)}, ${daysWithNews(days)}`;
}

export function buildThreads(dayMap, sortedDates, now = Date.now(), titles = null) {
  const threadMap = {};
  const standalone = [];
  for (const date of sortedDates) {
    const entries = dayMap[date]?.entries || [];
    for (const entry of entries) {
      const enriched = { ...entry, date };
      if (entry.threadId) {
        (threadMap[entry.threadId] ||= []).push(enriched);
      } else {
        standalone.push(enriched);
      }
    }
  }

  const threads = Object.entries(threadMap).map(([threadId, all]) => {
    const data = { entries: dropRedatedRepeats(all), allSources: new Set(), allRegions: new Set() };
    for (const e of data.entries) {
      for (const s of (e.sources || [])) data.allSources.add(s.source || s.title || 'Unknown');
      for (const r of (e.regions || [])) data.allRegions.add(r);
    }
    data.entries.sort((a, b) => b.date.localeCompare(a.date));
    const regions = [...data.allRegions];
    const to = data.entries[0].date;
    const from = data.entries[data.entries.length - 1].date;
    const dates = [...new Set(data.entries.map((e) => e.date))].sort();
    const stamped = validIso(dayMap[to]?.updatedAt);
    const changedAt = stamped || (daysSince(to, now) >= 1 ? `${to}T00:00:00Z` : null);
    return {
      threadId,
      latestTitle: titles?.[threadId] || actionPathTitle(data.entries),
      entries: data.entries,
      articleCount: data.entries.length,
      dayCount: dates.length,
      dates,
      sources: [...data.allSources].slice(0, 8),
      sourceCount: data.allSources.size,
      regions,
      primaryRegion: getTopicRegion({ regions }),
      category: data.entries[0].category ? String(data.entries[0].category).toLowerCase() : null,
      dateRange: { from, to },
      changedAt,
    };
  });
  for (const entry of standalone) entry.primaryRegion = getTopicRegion(entry);
  return { threads, standalone };
}

export function ageDaysOf(thread, now = Date.now()) {
  if (thread.changedAt) {
    const t = Date.parse(thread.changedAt);
    if (Number.isFinite(t)) return Math.max(0, now - t) / MS_DAY;
  }
  return Math.max(0, daysSince(thread.dateRange.to, now));
}

export const GROUPS = [
  { key: 'moving', label: 'Moving now', hint: 'changed in the last 24 h', initial: 8 },
  { key: 'week', label: 'This week', hint: '1 to 7 days ago', initial: 8 },
  { key: 'older', label: 'Older', hint: '7 to 30 days ago', initial: 12 },
  { key: 'archive', label: 'Archive', hint: 'more than 30 days ago', initial: 12 },
];

export function groupKeyOf(thread, now = Date.now()) {
  const d = ageDaysOf(thread, now);
  if (d < 1) return 'moving';
  if (d <= 7) return 'week';
  if (d <= 30) return 'older';
  return 'archive';
}

export function groupByAge(threads, now = Date.now()) {
  const out = { moving: [], week: [], older: [], archive: [] };
  for (const t of threads) out[groupKeyOf(t, now)].push(t);
  return out;
}

export function crisisOf(thread) {
  return crisisTypeForCategory(thread.category);
}

function clip(text, max) {
  return text.length > max ? `${text.slice(0, max - 3).trimEnd()}…` : text;
}

export function storySummary(thread, analysis = null, max = 160) {
  const raw = analysis?.storyArc || thread?.entries?.[0]?.ai?.summary;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const text = raw.trim();
  return clip(text.split(/(?<=[.!?])\s/)[0] || text, max);
}

export function watchingOf(analysis = null, max = 140) {
  const q = Array.isArray(analysis?.watchQuestions) ? analysis.watchQuestions.find((x) => typeof x === 'string' && x.trim()) : null;
  return q ? clip(q.trim(), max) : null;
}

export function tierOf(analysis) {
  const h = deriveHeadline(analysis);
  return { tier: h.tier || null, score: h.score ?? null };
}

export function inWindow(thread, windowValue, now = Date.now()) {
  const { days } = windowOf(windowValue);
  return days === Infinity || ageDaysOf(thread, now) < days;
}

function matchesSearch(thread, q, analysis = null) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return true;
  return (
    thread.latestTitle.toLowerCase().includes(s) ||
    String(analysis?.threadTitle || '').toLowerCase().includes(s) ||
    thread.entries.some((e) => String(e.title || '').toLowerCase().includes(s)) ||
    thread.regions.some((r) => r.toLowerCase().includes(s)) ||
    thread.sources.some((x) => x.toLowerCase().includes(s))
  );
}

export function filterThreads(threads, filters = {}, analyses = {}, now = Date.now()) {
  const { q = '', crisis = [], tiers = [], region = null, category = null, window = DEFAULT_WINDOW } = filters;
  return threads.filter((t) => {
    if (!inWindow(t, window, now)) return false;
    if (region && (t.primaryRegion || 'World') !== region) return false;
    if (category && (t.category || 'other') !== category) return false;
    if (crisis.length && !crisis.includes(crisisOf(t))) return false;
    if (tiers.length && !tiers.includes(tierOf(analyses?.[t.threadId]).tier || 'none')) return false;
    return matchesSearch(t, q, analyses?.[t.threadId]);
  });
}

export function filterStandalone(entries, filters = {}, now = Date.now()) {
  const { q = '', crisis = [], tiers = [], region = null, category = null, window = DEFAULT_WINDOW } = filters;
  const { days } = windowOf(window);
  const s = q.trim().toLowerCase();
  return entries.filter((e) => {
    if (days !== Infinity && daysSince(e.date, now) >= days) return false;
    if (region && (e.primaryRegion || 'World') !== region) return false;
    if (category && (String(e.category || 'other').toLowerCase()) !== category) return false;
    if (crisis.length && !crisis.includes(crisisTypeForCategory(e.category))) return false;
    if (tiers.length && !tiers.includes('none')) return false;
    if (!s) return true;
    return String(e.title || '').toLowerCase().includes(s) || (e.regions || []).some((r) => r.toLowerCase().includes(s));
  });
}

const STATUS_ORDER = { rising: 0, new: 1, steady: 2, quieter: 3 };

export function sortThreads(threads, sortBy = 'articles', now = Date.now()) {
  const copy = [...threads];
  if (sortBy === 'recent') {
    copy.sort((a, b) => b.dateRange.to.localeCompare(a.dateRange.to) || Date.parse(b.changedAt || 0) - Date.parse(a.changedAt || 0));
  } else if (sortBy === 'rising') {
    const rank = new Map(copy.map((t) => [t, STATUS_ORDER[deriveBoardStatus(t, now).key] ?? 4]));
    copy.sort((a, b) => rank.get(a) - rank.get(b) || b.articleCount - a.articleCount);
  } else {
    copy.sort((a, b) => b.articleCount - a.articleCount);
  }
  return copy;
}

export function tierCounts(threads, analyses = {}) {
  const out = { high: 0, elevated: 0, moderate: 0, low: 0, none: 0, total: threads.length };
  for (const t of threads) out[tierOf(analyses?.[t.threadId]).tier || 'none'] += 1;
  return out;
}

export function crisisCounts(threads) {
  const out = { conflict: 0, political: 0, economic: 0, humanitarian: 0 };
  for (const t of threads) { const c = crisisOf(t); if (c in out) out[c] += 1; }
  return out;
}

export function regionCounts(threads) {
  const m = {};
  for (const t of threads) { const r = t.primaryRegion || 'World'; m[r] = (m[r] || 0) + 1; }
  return Object.entries(m)
    .map(([region, count]) => ({ region, count }))
    .sort((a, b) => (a.region === 'World') - (b.region === 'World') || b.count - a.count);
}

export function facetCounts(threads, filters = {}, analyses = {}, now = Date.now()) {
  const without = (key, empty) => filterThreads(threads, { ...filters, [key]: empty }, analyses, now);
  const regions = regionCounts(without('region', null));
  const chosen = filters.region;
  if (chosen && !regions.some((r) => r.region === chosen)) regions.push({ region: chosen, count: 0 });
  return {
    total: regions.reduce((n, r) => n + r.count, 0),
    crisis: crisisCounts(without('crisis', [])),
    tier: tierCounts(without('tiers', []), analyses),
    regions,
  };
}

export function risingThreads(threads, now = Date.now(), limit = 5, excludeIds = null) {
  const rank = { rising: 0, new: 1 };
  return threads
    .map((thread) => ({ thread, key: deriveBoardStatus(thread, now).key }))
    .filter(({ thread, key }) => key in rank && !excludeIds?.has(thread.threadId))
    .sort((a, b) => rank[a.key] - rank[b.key] || b.thread.articleCount - a.thread.articleCount)
    .slice(0, limit)
    .map(({ thread }) => thread);
}

export const VISIT_KEY = 'gp_stories_visit_v1';
export const VISIT_GAP_MS = 30 * 60 * 1000;

export function resolveVisit(stored, now = Date.now()) {
  const last = Number(stored?.last);
  const prev = Number(stored?.prev);
  if (!Number.isFinite(last) || last <= 0) return { baseline: null, next: { prev: null, last: now } };
  if (now - last < VISIT_GAP_MS) {
    const baseline = Number.isFinite(prev) && prev > 0 ? prev : null;
    return { baseline, next: { prev: baseline, last: now } };
  }
  return { baseline: last, next: { prev: last, last: now } };
}

export function changedSince(threads, baselineMs) {
  if (!Number.isFinite(baselineMs)) return [];
  return threads
    .filter((t) => {
      const ms = Date.parse(t.changedAt || '');
      return Number.isFinite(ms) && ms > baselineMs;
    })
    .sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt));
}

export function timelineSpan(windowValue) {
  return windowOf(windowValue).span;
}

export function timelineLayout(dates, span, now = Date.now()) {
  const dots = [];
  const denom = Math.max(1, span - 1);
  for (const date of [...new Set(dates)].sort()) {
    const ago = daysSince(date, now);
    if (ago < 0 || ago > span - 1) continue;
    dots.push({ date, pct: span === 1 ? 50 : ((span - 1 - ago) / denom) * 100 });
  }
  return {
    dots,
    first: dots[0]?.date || null,
    last: dots[dots.length - 1]?.date || null,
    line: dots.length > 1 ? { from: dots[0].pct, to: dots[dots.length - 1].pct } : null,
  };
}

export function timelineTicks(span, now = Date.now(), count = 6) {
  const denom = Math.max(1, span - 1);
  const n = Math.min(count, span);
  const out = [];
  for (let k = 0; k < n; k += 1) {
    const idx = n === 1 ? span - 1 : Math.round((k * denom) / (n - 1));
    const d = new Date(Date.parse(`${dayKeyAgo(span - 1 - idx, now)}T00:00:00Z`));
    out.push({
      idx,
      pct: span === 1 ? 50 : (idx / denom) * 100,
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
    });
  }
  return out;
}

const BOARD_NEW_DAYS = 3;
const BOARD_WINDOW = 3;
const BOARD_MIN = 2;
export const BOARD_SPARK_DAYS = 14;

export const BOARD_COLUMNS = [
  { key: 'rising', glyph: '▲', label: 'Rising coverage', short: 'Rising' },
  { key: 'new', glyph: '●', label: 'New', short: 'New' },
  { key: 'steady', glyph: '◆', label: 'Steady', short: 'Steady' },
  { key: 'quieter', glyph: '▼', label: 'Quieter', short: 'Quieter' },
];

export const BOARD_RULE = `Status from coverage, not from risk. ● New: first covered ${BOARD_NEW_DAYS} days ago or less. ▲ Rising: at least ${BOARD_MIN} steps in the last ${BOARD_WINDOW} days and more than in the ${BOARD_WINDOW} days before. ▼ Quieter: no steps in the last ${BOARD_WINDOW} days, or at least ${BOARD_MIN} in the ${BOARD_WINDOW} days before and fewer now. ◆ Steady: everything else. Counted from each story's own events per day, today included.`;

export function dayCounts(thread, days = BOARD_SPARK_DAYS, now = Date.now()) {
  const out = new Array(days).fill(0);
  for (const e of thread.entries || []) {
    const ago = daysSince(e.date, now);
    if (ago >= 0 && ago < days) out[days - 1 - ago] += 1;
  }
  return out;
}

export function deriveBoardStatus(thread, now = Date.now()) {
  const dates = thread.dates || [];
  const firstAgo = dates.length ? daysSince(dates[0], now) : null;
  const lastAgo = dates.length ? daysSince(dates[dates.length - 1], now) : null;
  const c = dayCounts(thread, BOARD_WINDOW * 2, now);
  const prev3 = c.slice(0, BOARD_WINDOW).reduce((a, b) => a + b, 0);
  const last3 = c.slice(BOARD_WINDOW).reduce((a, b) => a + b, 0);
  let key = 'steady';
  if (firstAgo != null && firstAgo <= BOARD_NEW_DAYS) key = 'new';
  else if (last3 === 0) key = 'quieter';
  else if (last3 >= BOARD_MIN && last3 > prev3) key = 'rising';
  else if (prev3 >= BOARD_MIN && last3 < prev3) key = 'quieter';
  return { key, last3, prev3, firstAgo, lastAgo };
}

export function boardColumns(threads, now = Date.now()) {
  const cols = BOARD_COLUMNS.map((c) => ({ ...c, items: [] }));
  const byKey = Object.fromEntries(cols.map((c) => [c.key, c]));
  for (const thread of threads) {
    const status = deriveBoardStatus(thread, now);
    byKey[status.key].items.push({ thread, status });
  }
  return cols;
}
