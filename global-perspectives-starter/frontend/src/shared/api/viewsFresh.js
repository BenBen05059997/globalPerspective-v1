import { makeRecordViews } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';

export const MAX_VIEW_AGE_MS = 9 * 60 * 60 * 1000;
const TTL_MS = 5 * 60 * 1000;
let memo = null;

export function manifestFresh(manifest, now = Date.now()) {
  const built = Date.parse(manifest?.builtAt);
  return Number.isFinite(built) && now - built <= MAX_VIEW_AGE_MS;
}

export function loadViewsFresh(views = makeRecordViews(), now = Date.now) {
  if (memo && now() - memo.ts < TTL_MS) return memo.promise;
  const promise = Promise.resolve().then(() => views.fetchManifest()).then((manifest) => {
    const fresh = manifestFresh(manifest, now());
    if (!fresh) reportFetchError('record-views-stale', new Error(manifest ? `record views built ${manifest.builtAt}, over ${MAX_VIEW_AGE_MS / 3600000} h old` : 'record views manifest not generated'));
    return { fresh, manifest: manifest ?? null };
  }, (err) => {
    reportFetchError('record-manifest', err);
    if (memo && memo.promise === promise) memo = null;
    return { fresh: false, manifest: null };
  });
  memo = { ts: now(), promise };
  return promise;
}

export function clearViewsFreshCache() { memo = null; }
