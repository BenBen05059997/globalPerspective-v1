// preloadReload — a tab left open across a release asks for script files that no longer exist.
// Vite fires `vite:preloadError` when a lazy route's chunk fails to load (vite.dev/guide/build, "Load Error
// Handling"). We report it to the error sink and reload once so the tab picks up the new release. We do not
// call preventDefault: the true load error flows on to the normal error handling while the page reloads.
// No reload while the browser is offline (a failed idle prefetch must not take a working page away). A
// sessionStorage time stamp stops a reload loop: a second event inside the window does not reload. Without
// usable storage we never reload (no way to guard the loop).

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
      return; // storage unavailable: cannot guard against a loop, so do not reload
    }
    window.location.reload();
  });
}
