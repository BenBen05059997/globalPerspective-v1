import { makeRecordViews } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';

const TTL_MS = 30 * 60 * 1000;
const DAY_MS = 86400000;
let memo = null;

export const todayUtc = () => new Date().toISOString().slice(0, 10);

export const briefsIndexUsable = (index) => Boolean(index && Array.isArray(index.daily) && Array.isArray(index.weekly));

export function loadBriefsIndex(views = makeRecordViews()) {
  if (memo && Date.now() - memo.ts < TTL_MS) return memo.promise;
  const promise = views.fetchBriefsIndex()
    .then((index) => (briefsIndexUsable(index) ? index : null))
    .catch((err) => { reportFetchError('briefs-index', err); return null; });
  memo = { ts: Date.now(), promise };
  promise.then((index) => { if (!index && memo && memo.promise === promise) memo = null; });
  return promise;
}

export function clearBriefsIndexCache() { memo = null; }

export function dailyEditions(index, today, lookbackDays) {
  const oldest = new Date(Date.parse(`${today}T00:00:00Z`) - (lookbackDays - 1) * DAY_MS).toISOString().slice(0, 10);
  return index.daily.map((d) => d.dateKey).filter((k) => k >= oldest && k <= today).sort().reverse();
}

async function readView(read, what) {
  try { return await read(); } catch (err) { reportFetchError(what, err); return null; }
}

export async function readDailyBrief(dateKey, views = makeRecordViews()) {
  const index = await loadBriefsIndex(views);
  if (!index || !index.daily.some((d) => d.dateKey === dateKey)) return null;
  const view = await readView(() => views.fetchDailyBriefView(dateKey), 'daily-brief-view');
  return view && view.brief ? view.brief : null;
}

export async function readLatestDaily({ today = todayUtc(), lookbackDays }, views = makeRecordViews()) {
  const index = await loadBriefsIndex(views);
  if (!index) return null;
  const editions = dailyEditions(index, today, lookbackDays);
  if (!editions.length) return null;
  const view = await readView(() => views.fetchDailyBriefView(editions[0]), 'daily-brief-view');
  return view && view.brief ? { data: view.brief, dateKey: editions[0], editions } : null;
}

export async function readWeeklyBrief(week = null, views = makeRecordViews()) {
  const index = await loadBriefsIndex(views);
  if (!index) return null;
  const weekOf = week || (index.weekly[0] && index.weekly[0].weekOf);
  if (!weekOf || !index.weekly.some((w) => w.weekOf === weekOf)) return null;
  const view = await readView(() => views.fetchWeeklyBriefView(weekOf), 'weekly-brief-view');
  return view && view.brief ? view.brief : null;
}
