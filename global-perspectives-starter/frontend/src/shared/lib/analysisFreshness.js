import { useSyncExternalStore } from 'react';

const sources = new Map();
const listeners = new Set();
let newest = null;

const FUTURE_SLACK_MS = 10 * 60 * 1000;

export function newestOf(values) {
  let best = null;
  for (const v of values || []) {
    if (v == null) continue;
    const t = typeof v === 'number' ? v : new Date(v).getTime();
    if (Number.isFinite(t) && t > 0 && (best === null || t > best)) best = t;
  }
  return best;
}

export function reportAnalysisAt(source, iso, now = Date.now()) {
  if (!source || iso == null) return;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t) || t > now + FUTURE_SLACK_MS) return;
  if ((sources.get(source) ?? -Infinity) >= t) return;
  sources.set(source, t);
  const next = newestOf(sources.values());
  if (next !== newest) {
    newest = next;
    listeners.forEach((l) => l());
  }
}

function subscribe(l) { listeners.add(l); return () => listeners.delete(l); }
const getSnapshot = () => newest;

export function useNewestAnalysisAt() {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

export function __resetAnalysisFreshness() { sources.clear(); newest = null; listeners.forEach((l) => l()); }
