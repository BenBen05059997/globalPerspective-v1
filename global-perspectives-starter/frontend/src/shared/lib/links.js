import { parentCountry } from '@/shared/lib/countries.js';

// --- link rules core (identical in the backend copy) ---
const ROUTE = {
  map: '/',
  today: '/today',
  stories: '/weekly',
  story: '/weekly/thread/:threadId',
  countries: '/weekly/countries',
  country: '/weekly/country/:countryName',
  briefings: '/briefings',
  trackRecord: '/track-record',
  board: '/board',
  breaking: '/breaking/:id',
};

const BRIEFING_MODES = ['read', 'weekly', 'present'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function withQuery(path, params) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  return qs ? `${path}?${qs}` : path;
}

function storyHref(threadId, opts = {}) {
  if (!threadId) return ROUTE.stories;
  const path = ROUTE.story.replace(':threadId', encodeURIComponent(threadId));
  return withQuery(path, { tab: opts.tab, from: opts.from, country: opts.country, step: opts.step });
}

function countryHref(nameOrIso3) {
  const c = parentCountry(nameOrIso3);
  return c ? ROUTE.country.replace(':countryName', encodeURIComponent(c.name)) : null;
}

function mapHref({ situation, story, country, layer } = {}) {
  const params = {};
  if (situation) params.focus = situation;
  else if (story) params.story = story;
  else if (country) {
    const c = parentCountry(country);
    if (!c) return null;
    params.country = c.iso3;
  }
  if (layer) params.layer = layer;
  return withQuery(ROUTE.map, params);
}

function briefingHref({ mode, date, week, deck } = {}) {
  return withQuery(ROUTE.briefings, {
    mode: BRIEFING_MODES.includes(mode) ? mode : null,
    date: DAY.test(date || '') ? date : null,
    week: DAY.test(week || '') ? week : null,
    deck: deck === 'weekly' ? 'weekly' : null,
  });
}

function forecastAnchorId(qid) {
  return `q-${qid}`;
}

function forecastHref(qid) {
  return qid ? withQuery(ROUTE.trackRecord, { q: qid }) : ROUTE.trackRecord;
}

function todayHref() {
  return ROUTE.today;
}

function breakingHref(alertId) {
  return alertId ? ROUTE.breaking.replace(':id', encodeURIComponent(alertId)) : ROUTE.map;
}

function entityHref(kind, id) {
  if (!id) return null;
  if (kind === 'story') return storyHref(id);
  if (kind === 'country') return countryHref(id);
  if (kind === 'situation') return mapHref({ situation: id });
  if (kind === 'forecast') return forecastHref(id);
  return null;
}
// --- end link rules core ---

function boardHref(boardId) {
  return boardId ? `${ROUTE.board}/${encodeURIComponent(boardId)}` : ROUTE.board;
}

const SITE_URL = 'https://globalperspective.net';

function absoluteUrl(path) {
  if (path == null) return null;
  return /^https?:\/\//.test(path) ? path : `${SITE_URL}${path}`;
}

export {
  absoluteUrl,
  ROUTE, storyHref, countryHref, mapHref, briefingHref, forecastHref, forecastAnchorId, todayHref, breakingHref,
  entityHref, boardHref,
};
