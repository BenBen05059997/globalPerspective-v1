import { fetchArchiveRange } from '@/shared/api/restProxy.js';
import { makeRecordViews } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';
import { resolveCountry } from '@/shared/lib/countries.js';
import { writtenLateOf } from '@/shared/lib/writtenLate.js';

const WINDOW_DAYS = 30;
const DAY_MS = 86400000;
const views = makeRecordViews();

export const weeklyIndexUsable = (index) => Boolean(index && index.days && typeof index.days === 'object' && !Array.isArray(index.days)
  && Object.keys(index.days).length > 0);

const placeOf = (code) => (code === 'EUU' ? 'European Union' : resolveCountry(code)?.name);

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
}

function entryFromRecord(e) {
  const iso3 = Array.isArray(e.iso3) ? e.iso3 : [];
  return {
    topicId: e.topicId ?? null,
    threadId: e.threadId ?? null,
    title: e.title,
    role: e.role ?? null,
    category: e.category ?? '',
    iso3,
    regions: iso3.map(placeOf).filter(Boolean),
    sources: (e.sources || []).map((s) => ({ source: s.outlet || hostOf(s.url) || '', url: s.url ?? undefined })),
    ...writtenLateOf(e),
  };
}

const dayBefore = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);

export function dayMapFromIndex(index, today = new Date().toISOString().slice(0, 10)) {
  const from = dayBefore(today, WINDOW_DAYS - 1);
  const out = {};
  for (const [day, d] of Object.entries(index.days)) {
    if (day < from || !Array.isArray(d?.entries)) continue;
    out[day] = { entries: d.entries.map(entryFromRecord), updatedAt: d.updatedAt ?? null, source: 'record' };
  }
  return out;
}

export const daysFrom = (day, today) => Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY_MS));

async function loadIndex() {
  try { return await views.fetchWeeklyIndex(); } catch (err) { reportFetchError('weekly-index', err); return null; }
}

async function actionDays(days) {
  const res = await fetchArchiveRange(days);
  return res?.data || {};
}

const titlesOf = (index) => (index?.titles && typeof index.titles === 'object' && !Array.isArray(index.titles) ? index.titles : null);

export async function loadArchive(now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const index = await loadIndex();
  if (!weeklyIndexUsable(index)) return { dayMap: await actionDays(WINDOW_DAYS), titles: null };
  const recorded = dayMapFromIndex(index, today);
  const newest = Object.keys(recorded).sort().at(-1);
  if (!newest) return { dayMap: await actionDays(WINDOW_DAYS), titles: null };
  const titles = titlesOf(index);
  if ((await loadViewsFresh()).fresh) return { dayMap: recorded, titles };
  try {
    const fresh = await actionDays(daysFrom(newest, today) + 1);
    return { dayMap: { ...recorded, ...Object.fromEntries(Object.entries(fresh).filter(([day]) => day >= newest)) }, titles };
  } catch (err) {
    reportFetchError('archive-range-recent', err);
    return { dayMap: recorded, titles };
  }
}

export async function loadArchiveDayMap(now = new Date()) {
  return (await loadArchive(now)).dayMap;
}
