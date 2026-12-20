import { useState, useEffect, useRef, useCallback } from 'react';
import { fetchWorld, fetchSituationDetail, oldestSource } from '@/features/map/api/worldData.js';
import { reportFetchError } from '@/shared/api/errorSink.js';

const POLL_MS = 5 * 60 * 1000;
const RETRY_MS = 1500;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function useWorld() {
  const [world, setWorld] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const timer = useRef(null);
  const abort = useRef(null);
  const held = useRef(false);

  const load = useCallback(async () => {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      let w;
      try { w = await fetchWorld(ctrl.signal); } catch (e) {
        if (e.name === 'AbortError') throw e;
        await wait(RETRY_MS);
        w = await fetchWorld(ctrl.signal);
      }
      held.current = held.current || !!w;
      setWorld(w);
      setError(null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      setError(e);
      if (!held.current) reportFetchError('map-world', e);
    } finally {
      if (abort.current === ctrl) setLoading(false);
    }
  }, []);

  const retry = useCallback(() => { setError(null); setLoading(true); load(); }, [load]);

  useEffect(() => {
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    const tick = () => { if (document.visibilityState === 'visible') load(); };
    timer.current = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
      abort.current?.abort();
    };
  }, [load]);

  const asOf = world ? oldestSource(world.sources) : null;
  const clientStale = asOf ? (Date.now() - new Date(asOf).getTime() > 90 * 60 * 1000) : false;
  const stale = Boolean(world?.stale) || clientStale;

  return { world, situations: world?.situations || [], loading, error, asOf, stale, refresh: load, retry };
}

export function useSituationDetail(id) {
  const [result, setResult] = useState({ id: null, detail: null, failed: false });
  useEffect(() => {
    if (!id) return undefined;
    const ac = new AbortController();
    fetchSituationDetail(id, ac.signal)
      .then((d) => setResult({ id, detail: d, failed: false }))
      .catch((e) => {
        if (e.name === 'AbortError') return;
        reportFetchError('map-situation-detail', e);
        setResult({ id, detail: null, failed: true });
      });
    return () => ac.abort();
  }, [id]);
  const current = id && result.id === id ? result : null;
  const status = !id ? 'idle' : !current ? 'loading' : current.failed ? 'failed' : current.detail ? 'ready' : 'none';
  return { detail: current?.detail || null, status };
}
