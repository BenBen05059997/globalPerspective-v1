import { reportFetchError } from '@/shared/api/errorSink.js';

const KEY = 'gp:preloadReloadAt';
const WINDOW_MS = 5 * 60 * 1000;

function reloadedRecently() {
  const at = Number(window.sessionStorage.getItem(KEY));
  return Number.isFinite(at) && at > 0 && Date.now() - at < WINDOW_MS;
}

export function installPreloadReload() {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    reportFetchError('preload', event.payload);
    if (navigator.onLine === false) return;
    try {
      if (reloadedRecently()) return;
      window.sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    window.location.reload();
  });
}
