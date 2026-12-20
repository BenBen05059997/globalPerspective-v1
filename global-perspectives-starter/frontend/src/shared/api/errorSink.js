import { APP_VERSION } from '@/shared/lib/appVersion.js';

const MAX_SENDS_PER_SESSION = 20;
const seen = new Set();
let sent = 0;
let installed = false;
let leaving = false;

const NETWORK_FAILURE = /Request timed out after|Failed to fetch|Load failed|NetworkError/i;

function isNoise(message) {
  if (typeof navigator !== 'undefined' && navigator.webdriver) return true;
  if (!NETWORK_FAILURE.test(String(message))) return false;
  if (leaving) return true;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return false;
}

function endpoint() {
  return typeof window !== 'undefined' ? window.CLIENT_ERRORS_ENDPOINT : null;
}

function report(kind, message, stack) {
  const url = endpoint();
  if (!url || !message) return;
  if (sent >= MAX_SENDS_PER_SESSION) return;
  if (isNoise(message)) return;

  const key = `${kind}:${message}:${(stack || '').split('\n')[1] || ''}`;
  if (seen.has(key)) return;
  seen.add(key);
  sent += 1;

  const payload = JSON.stringify({
    kind,
    message: String(message).slice(0, 2000),
    stack: String(stack || '').slice(0, 8000),
    url: window.location?.href || '',
    userAgent: navigator?.userAgent || '',
    timestamp: new Date().toISOString(),
    release: APP_VERSION,
  });

  try {
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
      mode: 'cors',
    }).catch(() => {});
  } catch {
    /* never throw from the reporter */
  }
}

export function reportBoundaryError(error, componentStack) {
  const stack =
    (error?.stack || String(error || '')) +
    (componentStack ? '\n--- React component stack ---' + componentStack : '');
  report('react', error?.message || String(error), stack);
}

export function reportFetchError(context, error) {
  report('fetch', `${context}: ${error?.message || String(error)}`, error?.stack);
}

export function installErrorSink() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('pagehide', () => { leaving = true; });
  window.addEventListener('pageshow', (e) => { if (e.persisted) leaving = false; });

  window.addEventListener('error', (e) => {
    if (!e.error && !e.message) return;
    report('error', e.message || e.error?.message, e.error?.stack);
  });

  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason;
    const message = reason?.message || String(reason);
    report('unhandledrejection', message, reason?.stack);
  });
}
