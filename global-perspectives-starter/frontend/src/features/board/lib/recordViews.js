import { fetchRecordView, makeRecordViews } from '@/shared/api/recordViews.js';

async function readView(path) {
  if (import.meta.env.DEV) {
    const fake = await import('../dev/fakeRecordViews.js');
    if (fake.devRecordMode()) return fake.fakeView(path);
  }
  return fetchRecordView(path);
}

const VIEW_TTL_MS = 60 * 1000;
const views = new Map();
export const clearViewCache = () => views.clear();

function getView(path) {
  const hit = views.get(path);
  if (hit && Date.now() - hit.at < VIEW_TTL_MS) return hit.promise;
  const promise = readView(path);
  views.set(path, { at: Date.now(), promise });
  promise.catch(() => { if (views.get(path)?.promise === promise) views.delete(path); });
  return promise;
}

export const { fetchStoryView, fetchLinksView, fetchCounts, fetchThemesIndex } = makeRecordViews(getView);

export function datesBetween(from, to) {
  const out = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

export function isoWeekStart(date) {
  const d = new Date(`${date}T00:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
}

export function isoWeekEnd(date) {
  return new Date(Date.parse(isoWeekStart(date)) + 6 * 86400000).toISOString().slice(0, 10);
}

export function weekMonday(week) {
  const m = /^(\d{4})-W(\d{2})$/.exec(week || '');
  if (!m) return null;
  const jan4 = Date.UTC(Number(m[1]), 0, 4);
  const monday1 = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * 86400000;
  return new Date(monday1 + (Number(m[2]) - 1) * 7 * 86400000).toISOString().slice(0, 10);
}
