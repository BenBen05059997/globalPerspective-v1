let PROXY_ENDPOINT = null;

import { withTimeout } from './withTimeout';

const PROXY_TIMEOUT_MS = 15000;
const TOKEN_TIMEOUT_MS = 4000;

let getAuthToken = null;
export function setAuthProvider(getTokenFn) {
  getAuthToken = getTokenFn;
}

export async function currentAuthToken() {
  try { return getAuthToken ? await getAuthToken() : null; } catch { return null; }
}

export function configureProxy({ endpoint }) {
  PROXY_ENDPOINT = endpoint;
}

function assertProxy() {
  const endpoint = PROXY_ENDPOINT || (typeof window !== 'undefined' && window.SENSITIVE_PROXY_ENDPOINT);
  if (!endpoint) {
    throw new Error('Missing REST proxy config: set window.SENSITIVE_PROXY_ENDPOINT or call configureProxy({ endpoint })');
  }
  PROXY_ENDPOINT = endpoint;
}

const MAX_PROXY_CONCURRENCY = 4;
let inFlight = 0;
const waiting = [];
function runLimited(task) {
  return new Promise((resolve, reject) => {
    const start = () => {
      inFlight++;
      Promise.resolve().then(task).then(resolve, reject).finally(() => {
        inFlight--;
        const next = waiting.shift();
        if (next) next();
      });
    };
    if (inFlight < MAX_PROXY_CONCURRENCY) start();
    else waiting.push(start);
  });
}

const inFlightRequests = new Map();

function limitedProxyFetch(headers, action, payload) {
  const key = JSON.stringify([action, payload, headers.Authorization || '']);
  const existing = inFlightRequests.get(key);
  if (existing) return existing;

  const promise = runLimited(() => withTimeout(PROXY_TIMEOUT_MS, async (signal) => {
    const res = await fetch(PROXY_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, payload }),
      signal,
    });
    let body;
    try { body = await res.json(); } catch { body = null; }
    return { res, body };
  })).finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, promise);
  return promise;
}

async function proxyAction(action, payload = {}) {
  assertProxy();
  const { res, body } = await limitedProxyFetch({ 'Content-Type': 'application/json' }, action, payload);

  if (!res.ok) {
    if (res.status === 503 && body && typeof body === 'object') {
      if ('body' in body) {
        const parsed = typeof body.body === 'string' ? JSON.parse(body.body) : body.body;
        if (parsed?.data?.topics && Array.isArray(parsed.data.topics) && parsed.data.topics.length > 0) {
          return parsed;
        }
      }
      if (body?.data?.topics && Array.isArray(body.data.topics) && body.data.topics.length > 0) {
        return body;
      }
    }

    const details = typeof body === 'object' ? JSON.stringify(body) : String(body);
    throw new Error(`Proxy HTTP ${res.status}: ${details}`);
  }

  if (body && typeof body === 'object' && 'statusCode' in body && 'body' in body) {
    try {
      return typeof body.body === 'string' ? JSON.parse(body.body) : body.body;
    } catch {
      return body.body;
    }
  }
  return body;
}

export async function fetchTopicsCache() {
  return proxyAction('topics');
}

export async function fetchSummaryCache(topicId) {
  return proxyAction('summary', { topicId });
}

export async function fetchPredictionCache(topicId) {
  return proxyAction('prediction', { topicId });
}

export async function fetchTraceCauseCache(topicId) {
  return proxyAction('trace_cause', { topicId });
}

export async function fetchTodayArchive() {
  return proxyAction('today');
}

async function proxyActionWithAuth(action, payload = {}) {
  assertProxy();
  const headers = { 'Content-Type': 'application/json' };

  if (getAuthToken) {
    let token = null;
    try { token = await withTimeout(TOKEN_TIMEOUT_MS, () => getAuthToken()); } catch { /* anonymous */ }
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const { res, body } = await limitedProxyFetch(headers, action, payload);
  if (!res.ok) {
    const details = typeof body === 'object' ? JSON.stringify(body) : String(body);
    throw new Error(`Proxy HTTP ${res.status}: ${details}`);
  }
  if (body && typeof body === 'object' && 'statusCode' in body && 'body' in body) {
    try { return typeof body.body === 'string' ? JSON.parse(body.body) : body.body; } catch { return body.body; }
  }
  return body;
}

export async function fetchOps() {
  try {
    const body = await proxyActionWithAuth('ops');
    return { status: 200, data: body?.data ?? null };
  } catch (e) {
    if (/^Proxy HTTP 403\b/.test(e?.message || '')) return { status: 403, data: null };
    throw e;
  }
}

export async function fetchArchiveRange(days = 30) {
  return proxyActionWithAuth('archive_range', { days });
}

export async function fetchThreadAnalyses(threadIds) {
  return proxyActionWithAuth('thread_analysis', { threadIds });
}

export async function fetchNarrativeThread(threadId) {
  return proxyActionWithAuth('narrative_thread', { threadId });
}

export async function fetchCountryIntelligence(countryNames) {
  return proxyActionWithAuth('country_intelligence', { countryNames });
}

export async function fetchCountryFacts(countryNames) {
  return proxyAction('country_facts', { countryNames });
}

export async function fetchCountryHistory(countryName) {
  return proxyActionWithAuth('country_history', { countryName });
}

export async function fetchDailyBrief(dateKey) {
  const today = new Date().toISOString().slice(0, 10);
  if (!dateKey || dateKey === today) {
    return proxyAction('daily_brief', { dateKey: dateKey || today });
  }
  return proxyActionWithAuth('daily_brief', { dateKey });
}

export async function fetchLatestDailyBrief(lookbackDays = 30) {
  return proxyAction('latest_daily_brief', { lookbackDays });
}

export async function fetchWeeklyBrief(week = null) {
  return proxyAction('weekly_brief', week ? { week } : {});
}

export async function fetchSystemsAnalysis(countryName) {
  return proxyAction('systems_analysis', { countryName });
}

export async function fetchCorrectionsFeed(limit = 40) {
  return proxyActionWithAuth('corrections_feed', { limit });
}

export async function fetchWebIndex(threadId) {
  return proxyAction('web_index', threadId ? { threadId } : {});
}

async function savedItemsRequest(action, payload = {}) {
  const endpoint = typeof window !== 'undefined' && window.SAVED_ITEMS_ENDPOINT;
  if (!endpoint) throw new Error('Missing SAVED_ITEMS_ENDPOINT');
  const token = getAuthToken ? await getAuthToken() : null;
  if (!token) throw new Error('Sign in required');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ action, payload }),
  });
  let body;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) throw new Error(`SavedItems HTTP ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

export async function saveItem(itemType, itemId, metadata = {}) {
  return savedItemsRequest('save_item', { itemType, itemId, metadata });
}

export async function unsaveItem(itemType, itemId) {
  return savedItemsRequest('unsave_item', { itemType, itemId });
}

export async function fetchSavedItems(itemType = null) {
  return savedItemsRequest('get_saved_items', itemType ? { itemType } : {});
}

async function prefsRequest(action, payload = {}) {
  const endpoint = typeof window !== 'undefined' && window.USER_PREFS_ENDPOINT;
  if (!endpoint) throw new Error('Missing USER_PREFS_ENDPOINT');
  const token = getAuthToken ? await getAuthToken() : null;
  if (!token) throw new Error('Sign in required');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ action, payload }),
  });
  let body;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) throw new Error(`Prefs HTTP ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

export async function fetchPrefs() {
  return prefsRequest('get_prefs');
}

export async function savePrefs(patch = {}) {
  return prefsRequest('set_prefs', patch);
}

export async function followCountry(country) {
  return prefsRequest('follow_country', { country });
}

export async function unfollowCountry(country) {
  return prefsRequest('unfollow_country', { country });
}

export async function fetchAlerts() {
  const endpoint = typeof window !== 'undefined' && window.USER_PREFS_ENDPOINT;
  if (!endpoint) throw new Error('Missing USER_PREFS_ENDPOINT');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'list_alerts' }),
  });
  let body;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) throw new Error(`Alerts HTTP ${res.status}`);
  return body;
}

export async function fetchAlert(id) {
  const endpoint = typeof window !== 'undefined' && window.USER_PREFS_ENDPOINT;
  if (!endpoint) throw new Error('Missing USER_PREFS_ENDPOINT');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'get_alert', payload: { id } }),
  });
  let body;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) throw new Error(`Alert HTTP ${res.status}`);
  return body;
}

export function boardConfigured() {
  return typeof window !== 'undefined' && !!window.BOARD_ENDPOINT;
}

export async function boardAction(action, body = {}, { auth = true, keepalive = false } = {}) {
  const endpoint = typeof window !== 'undefined' && window.BOARD_ENDPOINT;
  if (!endpoint) throw new Error('Missing BOARD_ENDPOINT');
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getAuthToken ? await getAuthToken() : null;
    if (!token) throw new Error('Sign in required');
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ ...body, action }), ...(keepalive ? { keepalive: true } : {}) });
  let out;
  try { out = await res.json(); } catch { out = null; }
  if (!res.ok || !out || out.success !== true) {
    const err = new Error(out?.error || `Board HTTP ${res.status}`);
    err.status = res.status;
    if (out?.code) err.code = out.code;
    if (out?.budget) err.budget = out.budget;
    throw err;
  }
  return out.data;
}

export function billingConfigured() {
  return typeof window !== 'undefined' && !!window.POLAR_BILLING_ENDPOINT;
}

async function polarRequest(action, extra = {}) {
  const endpoint = typeof window !== 'undefined' && window.POLAR_BILLING_ENDPOINT;
  if (!endpoint) throw new Error('Missing POLAR_BILLING_ENDPOINT');
  const token = getAuthToken ? await getAuthToken() : null;
  if (!token) throw new Error('Sign in required');
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...extra }),
  });
  let body;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) throw new Error(body?.error || `Polar HTTP ${res.status}`);
  return body;
}

export async function createCheckout(plan) {
  return polarRequest('create_checkout', { plan });
}

export async function fetchMembership() {
  return polarRequest('get_membership');
}

