const BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_WORLD_URL) || '/data';
const ROOT = BASE.replace(/\/world\/latest\.json$/, '');
const WORLD_URL = BASE.endsWith('.json') ? BASE : `${BASE}/world/latest.json`;
const stateKey = (id) => String(id).replace(/[^A-Za-z0-9._-]/g, '_');
const DETAIL_URL = (id) => `${ROOT}/situations/state/${stateKey(id)}.json`;

async function getJson(url, signal) {
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`worldData ${res.status} for ${url}`);
  return res.json();
}

export function fetchWorld(signal) {
  return getJson(WORLD_URL, signal);
}

export function fetchSituationDetail(id, signal) {
  return getJson(DETAIL_URL(id), signal);
}

export function oldestSource(sources) {
  const stamps = Object.values(sources || {}).filter((s) => typeof s === 'string' && s).map((s) => new Date(s).getTime()).filter((n) => Number.isFinite(n));
  return stamps.length ? new Date(Math.min(...stamps)).toISOString() : null;
}
