import { useCallback, useEffect, useState } from 'react';

const memory = new Map();
const inFlight = new Map();

export function clearMemoryCache() { memory.clear(); inFlight.clear(); }

function webStorage(kind) {
  try {
    if (typeof window === 'undefined') return null;
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch { return null; }
}

function readEntry(key, storage) {
  if (storage === 'memory') return memory.get(key) || null;
  try {
    const raw = webStorage(storage)?.getItem(key);
    const entry = raw ? JSON.parse(raw) : null;
    return entry && typeof entry === 'object' && 'data' in entry && Number.isFinite(entry.ts) ? entry : null;
  } catch { return null; }
}

function writeEntry(key, storage, data) {
  const entry = { data, ts: Date.now() };
  if (storage === 'memory') { memory.set(key, entry); return; }
  try { webStorage(storage)?.setItem(key, JSON.stringify(entry)); } catch { /* storage full or blocked */ }
}

function fetchShared(key, storage, fetcher) {
  if (inFlight.has(key)) return inFlight.get(key);
  const p = Promise.resolve()
    .then(fetcher)
    .then((data) => { if (data !== undefined) writeEntry(key, storage, data); return data; })
    .finally(() => { inFlight.delete(key); });
  inFlight.set(key, p);
  return p;
}

function initialState(key, storage, ttl) {
  if (!key) return { key, data: undefined, error: null, loading: false };
  const hit = readEntry(key, storage);
  if (hit && Date.now() - hit.ts < ttl) return { key, data: hit.data, error: null, loading: false };
  return { key, data: undefined, error: null, loading: true };
}

export function useCachedQuery(key, fetcher, { ttl = Infinity, storage = 'memory' } = {}) {
  const [state, setState] = useState(() => initialState(key, storage, ttl));

  let current = state;
  if (state.key !== key) {
    current = initialState(key, storage, ttl);
    setState(current);
  }

  const pending = current.loading;
  useEffect(() => {
    if (!pending || !key) return undefined;
    const ctrl = new AbortController();
    fetchShared(key, storage, fetcher).then(
      (data) => { if (!ctrl.signal.aborted) setState({ key, data, error: null, loading: false }); },
      (error) => { if (!ctrl.signal.aborted) setState((s) => ({ key, data: s.data, error, loading: false })); },
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pending, storage]);

  const refetch = useCallback(() => {
    setState((s) => (s.key && !s.loading ? { ...s, error: null, loading: true } : s));
  }, []);

  return { data: current.data, error: current.error, loading: current.loading, refetch };
}
