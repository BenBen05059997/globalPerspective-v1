import { useState, useEffect, useCallback } from 'react';
import { fetchDailyBrief, fetchLatestDailyBrief } from '@/shared/api/restProxy';
import { loadBriefsIndex, readDailyBrief, readLatestDaily, todayUtc } from '@/shared/api/briefViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';
import { isCalendarDate } from '@/shared/lib/dateUtils.js';

const CACHE_KEY = 'gp_daily_brief_v1';
const CACHE_TTL_MS = 30 * 60 * 1000;

export const MAX_LOOKBACK_DAYS = 30;
const PROBE_DAYS = 7;

const LATEST_KEY = '__latest__';
const inFlight = new Map();

function safeStorage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

function readPersistedCache() {
  try {
    const raw = safeStorage()?.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function writePersistedCache(map) {
  try {
    const storage = safeStorage();
    if (!storage) return;
    const keys = Object.keys(map);
    if (keys.length > 7) {
      for (const k of keys.sort().slice(0, keys.length - 7)) delete map[k];
    }
    storage.setItem(CACHE_KEY, JSON.stringify(map));
  } catch { /* ignore */ }
}

function cachedEntry(effectiveDateKey) {
  const p = readPersistedCache()[effectiveDateKey];
  if (p && Number.isFinite(p.timestamp) && (Date.now() - p.timestamp) < CACHE_TTL_MS) return p;
  return null;
}

function storeEntry(effectiveDateKey, entry) {
  const persisted = readPersistedCache();
  persisted[effectiveDateKey] = entry;
  writePersistedCache(persisted);
}

const dayKey = (key, back) => new Date(Date.parse(`${key}T00:00:00Z`) - back * 86400000).toISOString().slice(0, 10);

async function actionBrief(key) {
  try {
    const result = await fetchDailyBrief(key);
    return result?.data || null;
  } catch {
    return null;
  }
}

async function findBrief(requested) {
  const index = await loadBriefsIndex();
  const indexed = index ? index.daily.map((d) => d.dateKey).sort().reverse() : [];
  const newestIndexed = indexed[0] || '';

  let probes = [];
  if (!index) {
    probes = Array.from({ length: PROBE_DAYS + 1 }, (_, back) => dayKey(requested, back));
  } else if (requested > newestIndexed) {
    probes = (await loadViewsFresh()).fresh
      ? [requested]
      : Array.from({ length: PROBE_DAYS + 1 }, (_, back) => dayKey(requested, back)).filter((k) => k > newestIndexed);
  }
  probes = probes.filter((k) => k <= todayUtc());
  const hits = await Promise.all(probes.map(actionBrief));
  const hit = hits.findIndex(Boolean);
  if (hit >= 0) return { data: hits[hit], served: probes[hit] };

  const oldest = dayKey(requested, MAX_LOOKBACK_DAYS);
  const key = indexed.find((k) => k <= requested && k >= oldest);
  if (!key) return { data: null, served: null };
  const data = (await readDailyBrief(key)) || (await actionBrief(key));
  return data ? { data, served: key } : { data: null, served: null };
}

async function findLatestInRecord() {
  const today = todayUtc();
  const recorded = await readLatestDaily({ today, lookbackDays: MAX_LOOKBACK_DAYS });
  if (!recorded) return null;
  if (recorded.dateKey === today || (await loadViewsFresh()).fresh) return { data: recorded.data, served: recorded.dateKey, editions: recorded.editions };
  try {
    const fresh = await fetchDailyBrief(today);
    if (fresh?.data) return { data: fresh.data, served: today, editions: [today, ...recorded.editions] };
  } catch (err) {
    reportFetchError('daily-brief-today', err);
  }
  return { data: recorded.data, served: recorded.dateKey, editions: recorded.editions };
}

async function findLatest() {
  const recorded = await findLatestInRecord();
  if (recorded) return recorded;
  const res = await fetchLatestDailyBrief(MAX_LOOKBACK_DAYS);
  const data = res?.data || null;
  return {
    data,
    served: data ? (res.dateKey || data.dateKey || null) : null,
    editions: Array.isArray(res?.editions) ? res.editions : null,
  };
}

function getOrFetch(effectiveDateKey) {
  const cached = cachedEntry(effectiveDateKey);
  if (cached) return Promise.resolve(cached);
  if (inFlight.has(effectiveDateKey)) return inFlight.get(effectiveDateKey);
  const finder = effectiveDateKey === LATEST_KEY ? findLatest() : findBrief(effectiveDateKey);
  const p = finder
    .then(({ data, served, editions }) => {
      const entry = { data, served, timestamp: Date.now(), ...(editions ? { editions } : {}) };
      storeEntry(effectiveDateKey, entry);
      return entry;
    })
    .finally(() => { inFlight.delete(effectiveDateKey); });
  inFlight.set(effectiveDateKey, p);
  return p;
}

export function loadLatestDailyBrief() {
  return getOrFetch(LATEST_KEY);
}

export function useDailyBrief(rawDateKey) {
  const dateKey = isCalendarDate(rawDateKey) ? rawDateKey : undefined;
  const [brief, setBrief] = useState(null);
  const [servedDateKey, setServedDateKey] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const effectiveDateKey = dateKey || LATEST_KEY;

  const load = useCallback(async () => {
    const cached = cachedEntry(effectiveDateKey);
    if (cached) {
      setBrief(cached.data);
      setServedDateKey(cached.served);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const entry = await getOrFetch(effectiveDateKey);
      setBrief(entry.data);
      setServedDateKey(entry.served);
    } catch (err) {
      setError(err?.message || 'Failed to fetch daily brief');
    } finally {
      setLoading(false);
    }
  }, [effectiveDateKey]);

  useEffect(() => { load(); }, [load]);

  const [otherNewest, setOtherNewest] = useState(null);
  useEffect(() => {
    if (!dateKey) return undefined;
    let live = true;
    loadLatestDailyBrief().then((entry) => { if (live) setOtherNewest(entry?.served || null); }, () => {});
    return () => { live = false; };
  }, [dateKey]);

  return { brief, servedDateKey, latestDateKey: dateKey ? otherNewest : servedDateKey, loading, error, refetch: load };
}
