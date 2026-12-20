import { freshnessState } from '@/shared/lib/freshness.js';
import { resolveCountry } from '@/shared/lib/countries.js';

const MAX_CHAPTERS = 4;

function ageDays(iso, now = Date.now()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (now - t) / 86400000);
}

export function analysisTextState(generatedAt, now = Date.now()) {
  const days = ageDays(generatedAt, now);
  if (days == null) return 'unknown';
  const state = freshnessState(days);
  if (state === 'live' || state === 'plain') return 'fresh';
  if (state === 'older') return 'older';
  return 'hidden';
}

function shortDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
export { shortDate };

export function rawDateLabel(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function mostFrequent(list) {
  const counts = new Map();
  for (const v of list) { if (!v) continue; counts.set(v, (counts.get(v) || 0) + 1); }
  let best = null; let bestN = 0;
  for (const [v, n] of counts) { if (n > bestN) { best = v; bestN = n; } }
  return best;
}

export function buildChapters(entries, entryShortTitles, inflectionTopicId) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const shortTitleMap = {};
  if (Array.isArray(entryShortTitles)) {
    for (const item of entryShortTitles) shortTitleMap[item.topicId] = item.shortTitle;
  }
  const n = entries.length;
  const numChapters = Math.min(MAX_CHAPTERS, n);
  const base = Math.floor(n / numChapters);
  const extra = n % numChapters;
  const chapters = [];
  let idx = 0;
  for (let c = 0; c < numChapters; c++) {
    const size = base + (c < extra ? 1 : 0);
    const group = entries.slice(idx, idx + size);
    idx += size;
    if (!group.length) continue;
    const first = group[0];
    const last = group[group.length - 1];
    const label = shortTitleMap[first.topicId] || first.title;
    const country = mostFrequent(group.flatMap((e) => e.regions || []));
    const iso3 = resolveCountry(country)?.iso3 || null;
    const hasInflection = inflectionTopicId != null && group.some((e) => e.topicId === inflectionTopicId);
    const inflectionEntry = hasInflection ? group.find((e) => e.topicId === inflectionTopicId) : null;
    chapters.push({
      key: `ch${chapters.length + 1}`,
      label,
      from: first.date,
      to: last.date,
      country,
      iso3,
      mentionCount: group.length,
      entries: group,
      isInflection: hasInflection,
      inflectionDate: inflectionEntry?.date || null,
    });
  }
  return chapters;
}

export function buildScrubberDays(entries) {
  if (!Array.isArray(entries)) return [];
  const counts = new Map();
  for (const e of entries) {
    if (!e?.date) continue;
    counts.set(e.date, (counts.get(e.date) || 0) + 1);
  }
  return [...counts.entries()].map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date));
}

export function buildSlides({ chapters = [], fedInto = [], fedFrom = [], deadlines = [] }) {
  const slides = [{ key: 'brief', label: 'BRIEF' }];
  chapters.forEach((c, i) => slides.push({ key: c.key, label: `CH${i + 1}` }));
  if (fedInto.length > 0 || fedFrom.length > 0) slides.push({ key: 'fedinto', label: 'FEEDS INTO' });
  if (deadlines.length > 0) slides.push({ key: 'watch', label: 'WHAT WE WATCH NEXT' });
  return slides;
}

export function scrubberRange(fromDate, toDate, deadlines = [], now = Date.now()) {
  const startMs = fromDate ? new Date(fromDate).getTime() : now;
  let endMs = toDate ? new Date(toDate).getTime() : now;
  endMs = Math.max(endMs, now);
  for (const d of deadlines) {
    const t = new Date(d.deadline).getTime();
    if (Number.isFinite(t)) endMs = Math.max(endMs, t);
  }
  if (endMs <= startMs) endMs = startMs + 86400000;
  return { startMs, endMs };
}

export function pctForDate(dateStr, startMs, endMs) {
  const t = new Date(dateStr).getTime();
  if (!Number.isFinite(t) || endMs <= startMs) return 0;
  return Math.max(0, Math.min(100, ((t - startMs) / (endMs - startMs)) * 100));
}

const DAY_MS = 86400000;
const NICE_STEPS_DAYS = [1, 2, 5, 7, 14, 30, 60, 90, 180, 365];

export function buildScrubberTicks(startMs, endMs, targetCount = 5) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];
  const spanDaysN = (endMs - startMs) / DAY_MS;
  const rawStep = spanDaysN / Math.max(1, targetCount);
  const stepDays = NICE_STEPS_DAYS.find((s) => s >= rawStep) || NICE_STEPS_DAYS[NICE_STEPS_DAYS.length - 1];
  const stepMs = stepDays * DAY_MS;
  const ticks = [];
  const seen = new Set();
  const label = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const add = (ms) => {
    const key = Math.round(ms / DAY_MS);
    if (seen.has(key)) return;
    seen.add(key);
    ticks.push({ ms, label: label(ms) });
  };
  add(startMs);
  for (let t = startMs + stepMs; t < endMs; t += stepMs) add(t);
  add(endMs);
  return ticks.sort((a, b) => a.ms - b.ms);
}

export function mostLikelyScenario(forecast) {
  if (!forecast?.scenarios?.length) return null;
  let best = null;
  for (const s of forecast.scenarios) {
    if (s.probability == null) continue;
    if (!best || s.probability > best.probability) best = s;
  }
  if (!best) return null;
  const label = String(best.label || '').trim();
  const lead = (best.triggers || [])
    .filter((t) => t.text && t.deadline)
    .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)))[0]?.text || null;
  return { name: label && !/^most likely$/i.test(label) ? label : null, probability: best.probability, lead };
}

export function viewFrom(entries) {
  if (!Array.isArray(entries)) return null;
  const byCountry = new Map();
  const byType = new Map();
  let total = 0;
  let unknown = 0;
  const seenOutlets = new Set();
  for (const e of entries) {
    for (const s of e.sources || []) {
      const outletKey = (s.source || s.title || '').toLowerCase();
      if (outletKey && seenOutlets.has(outletKey)) continue;
      if (outletKey) seenOutlets.add(outletKey);
      total++;
      if (s.outletCountry && s.outletCountry.length === 2) {
        byCountry.set(s.outletCountry, (byCountry.get(s.outletCountry) || 0) + 1);
      } else {
        unknown++;
      }
      if (s.outletType) byType.set(s.outletType, (byType.get(s.outletType) || 0) + 1);
    }
  }
  if (total === 0 || (byCountry.size === 0 && byType.size === 0)) return null;
  return {
    total,
    unknownCount: unknown,
    byCountry: [...byCountry.entries()].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count),
    byType: [...byType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
  };
}
