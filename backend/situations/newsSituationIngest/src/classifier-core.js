'use strict';

// classifier-core — pure helpers for newsSituationIngest (S3). NO AWS, NO network.
//   buildMessages(articles)      — batch of articles → chat messages for the classifier model
//   parseClassification(text)    — robust JSON extraction → array of per-article classifications
//   normalizeClassified(raw,art) — merge a classification with its source article + validate
//   clusterStories(classified, nowIso, prevIndex) — deterministic clustering → stories[]
//
// Axis is constrained to the 4 map hues; category is finer-grained. latlon is model-provided; a story's
// centroid is checked against countryBoxes.json (iso3 → centre + boxes) and falls back to the country centre.

const { getOutletMeta } = require('./_shared/outlets');

const { resolveIso3, iso3List } = require('./_shared/resolveIso3');
function canonicalIso3(values, log = console.warn) {
  const codes = (Array.isArray(values) ? values : []).map(c => String(c).trim().toUpperCase());
  const unknown = codes.filter(c => !resolveIso3(c));
  if (unknown.length) log('[ingest][unknown-iso3] ' + JSON.stringify({ count: unknown.length, values: unknown }));
  return iso3List(codes).slice(0, 4);
}

const AXES = new Set(['conflict', 'political', 'economic', 'humanitarian']);

function buildMessages(articles) {
  const lines = articles.map((a, i) => `${i + 1}. ${a.title}${a.description ? ` — ${a.description.slice(0, 140)}` : ''}`).join('\n');
  const system = 'You are a precise geopolitical news classifier. Return STRICT JSON only, no prose.';
  const user = [
    'Classify each numbered headline. Return a JSON object: {"articles":[{...}]} with one entry per headline, in order.',
    'Each entry: {',
    '  "n": <the headline number>,',
    '  "iso3": [ISO 3166-1 alpha-3 country codes most involved, 0-4],',
    '  "latlon": [lat, lon] of the primary place the event is happening (approximate; country centroid is fine),',
    '  "category": one of "war"|"unrest"|"diplomacy"|"election"|"policy"|"economy"|"markets"|"disaster"|"health"|"tech"|"other",',
    '  "axis": one of "conflict"|"political"|"economic"|"humanitarian" (the dominant kind of impact),',
    '  "severity": integer 1-5 (5 = major, world-moving; 1 = minor/routine),',
    '  "kind": "event" (something happened) | "analysis" | "commentary",',
    '  "entities": [up to 4 SPECIFIC named actors — people, organizations, or groups (e.g. "Donald Trump", "IAEA", "Hezbollah"); NEVER a country, city, place, event, or abstract noun (countries belong in iso3). Most-central actor first],',
    '  "en_title": a concise ENGLISH title for this story, <= 12 words (translate if the headline is not English)',
    '}',
    'If a headline is not about a real-world situation (sport, celebrity, lifestyle), set severity 1 and category "other".',
    'Headlines:',
    lines,
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

function parseClassification(text) {
  if (!text) return [];
  let t = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  // Find the JSON object.
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) t = t.slice(start, end + 1);
  try {
    const obj = JSON.parse(t);
    return Array.isArray(obj.articles) ? obj.articles : (Array.isArray(obj) ? obj : []);
  } catch {
    return [];
  }
}

function toNum(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }

// Merge one raw classification with its source article; drop invalid.
function normalizeClassified(raw, article) {
  if (!raw || !article) return null;
  const axis = AXES.has(raw.axis) ? raw.axis : null;
  let latlon = null;
  if (Array.isArray(raw.latlon) && raw.latlon.length === 2) {
    const lat = toNum(raw.latlon[0]); const lon = toNum(raw.latlon[1]);
    if (lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) latlon = { lat, lon };
  }
  const iso3 = canonicalIso3(raw.iso3);
  const severity = Math.min(5, Math.max(1, Math.round(toNum(raw.severity) || 1)));
  const entities = Array.isArray(raw.entities) ? raw.entities.map((e) => String(e).trim()).filter(Boolean).slice(0, 4) : [];
  const enTitle = String(raw.en_title || article.title || '').trim().slice(0, 140) || article.title;
  const snippet = String(article.description || '').trim().slice(0, 200); // B1: grounding snippet (omitted when empty)
  return {
    title: article.title, en_title: enTitle, url: article.url, domain: domainOf(article.url), source: article.source || domainOf(article.url),
    publishedAt: article.publishedAt || null,
    outlet: getOutletMeta(article.source || domainOf(article.url))?.outlet || null,
    iso3, latlon, axis, category: String(raw.category || 'other').toLowerCase(),
    severity, kind: ['event', 'analysis', 'commentary'].includes(raw.kind) ? raw.kind : 'event', entities,
    ...(snippet ? { snippet } : {}),
  };
}

function domainOf(url) {
  return String(url || '').replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].toLowerCase();
}

// Accents fold to their base letter ("Óscar" -> "oscar") so one actor is one key. NFKD splits most accented
// letters into base + combining mark (marks removed); SLUG_FOLD covers Latin letters NFKD leaves whole.
// Letters outside Latin (Arabic, Cyrillic, CJK) still have no a-z form and still act as separators.
const SLUG_FOLD = { 'ß': 'ss', 'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'đ': 'd', 'ð': 'd', 'ł': 'l', 'þ': 'th', 'ħ': 'h', 'ı': 'i' };
function slug(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '')
    .replace(/[ßøæœđðłþħı]/g, (c) => SLUG_FOLD[c])
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

// Conservative entity-key normalization (audit F1 — storyId fragmentation). Folds obvious lexical
// variants of the SAME actor onto one cluster key (e.g. "President Trump", "Trump administration",
// "the Trump Administration" → "trump") WITHOUT fuzzy/similarity merging — merging two DISTINCT
// actors would hide a real situation, which is worse than fragmenting one. Strips a small set of
// leading honorifics/titles and trailing generic org words only; leaves everything else intact.
const ENTITY_TITLE_PREFIX = /^(the\s+)?(president|vice[- ]president|prime minister|pm|mr|mrs|ms|dr|sir|king|queen|general|senator|governor|secretary|foreign minister|defense minister|defence minister|minister|chancellor|ambassador|pope)\s+/i;
const ENTITY_ORG_SUFFIX = /\s+(administration|government|govt|regime|cabinet|ministry|authorities|officials?)$/i;
// Actor-alias fold (identity pass 2, S5.5·T3b) — the dominant fragmentation pass 1 couldn't safely
// catch: given-name/full-name variants of ONE recurring world figure ("donald trump" & "trump" →
// "trump"). This is NAME-variant normalization, not a claim about who currently holds office (a fold
// stays correct regardless of office), so it carries no leader-accuracy risk. Curated + bounded
// (editorial-fact-layer pattern); every canonical is an UNAMBIGUOUS surname — where a surname is
// shared or too short, the full name is kept as its own canonical (e.g. 'xi jinping', 'kim jong un').
// A missing/misspelled key is a harmless no-op (just no fold). Extend as new figures recur.
const ACTOR_ALIASES = {
  'donald trump': 'trump', 'donald j trump': 'trump',
  'joe biden': 'biden', 'joseph biden': 'biden',
  'vladimir putin': 'putin',
  'volodymyr zelensky': 'zelensky', 'volodymyr zelenskyy': 'zelensky', 'zelenskyy': 'zelensky',
  'benjamin netanyahu': 'netanyahu',
  'narendra modi': 'modi',
  'emmanuel macron': 'macron',
  'keir starmer': 'starmer',
  'recep tayyip erdogan': 'erdogan', 'tayyip erdogan': 'erdogan',
  'ali khamenei': 'khamenei', 'ayatollah ali khamenei': 'khamenei',
  'masoud pezeshkian': 'pezeshkian',
  'giorgia meloni': 'meloni',
  'viktor orban': 'orban',
  'luiz inacio lula da silva': 'lula', 'lula da silva': 'lula',
  'javier milei': 'milei',
  'nicolas maduro': 'maduro',
  'ursula von der leyen': 'von der leyen',
  'antonio guterres': 'guterres',
};
function normalizeEntity(s) {
  let e = String(s || '').toLowerCase().trim();
  e = e.replace(/^the\s+/, '');       // leading article ("the Trump administration")
  e = e.replace(ENTITY_ORG_SUFFIX, '');
  e = e.replace(ENTITY_TITLE_PREFIX, '');
  e = e.trim();
  return ACTOR_ALIASES[e] || e;       // fold full-name/variant → canonical surname
}

// A story's countries need evidence: the model tags each article with up to 4 countries, and one stray
// tag (a Singapore outlet's roundup tagged SGP, a Xi article tagged USA) must not put a country on the
// story. A country is in the story when at least COUNTRY_MIN_OUTLETS distinct outlets tag it (all of
// them when the story has fewer outlets than that); the story's own country, the first tag of every
// article, always is.
const COUNTRY_MIN_OUTLETS = 2;
const outletsTagging = (items, c) => new Set(items.filter((i) => i.iso3.includes(c)).map((i) => i.domain).filter(Boolean)).size;
function storyCountries(items, outlets) {
  const need = Math.min(COUNTRY_MIN_OUTLETS, outlets);
  return [...new Set(items.flatMap((i) => i.iso3))].filter((c, k) => k === 0 || outletsTagging(items, c) >= need);
}
// "Spreading to X" is a claim, so it needs evidence: a country is NEW to a story only when it was
// absent from the previous run's story AND at least COUNTRY_MIN_OUTLETS distinct outlets tag it in
// this run's articles. One model-tagged `iso3` entry on one article (or one outlet repeating itself)
// is not spread, nor is a country that merely re-enters after its older articles aged out of the window.
// A story with no previous run has nothing to spread from: every country of it is where it started.
function spreadCountries(items, isoSet, prev) {
  if (!prev) return [];
  const prevIso = prev.iso3 || [];
  return isoSet.filter((c) => !prevIso.includes(c) && outletsTagging(items, c) >= COUNTRY_MIN_OUTLETS);
}

// Story pin (map position). A plain average of article positions lets one far-off article (a story datelined
// Washington about an Iranian island) drag the pin into the sea. Rule: average only the BIGGEST group of article
// positions that sit close together, then require the pin to be inside one of the story's countries, else use
// the first listed country's centre.
// CLUSTER_KM: two positions are "close" within 1500 km great-circle. 1000 km was too tight: Qeshm and Tehran
// are 1076 km apart and must group, while Tehran to Washington is ~10,000 km.
const CLUSTER_KM = 1500;
// ISO3 -> { c: [lat, lon], b: [[south, west, north, east], ...] }, generated by scripts/gen-country-boxes.mjs.
// Bounding boxes, one per polygon: a point near a border can fall in a neighbour's box.
const COUNTRY_BOXES = require('./countryBoxes.json');

function distKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function insideCountry(p, iso) {
  const rec = COUNTRY_BOXES[iso];
  return !!rec && rec.b.some(([s, w, n, e]) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e);
}

// Mean of positions as unit vectors, so a group straddling the antimeridian averages correctly.
function meanLatLon(pts) {
  const r = Math.PI / 180;
  let x = 0, y = 0, z = 0;
  for (const p of pts) { x += Math.cos(p.lat * r) * Math.cos(p.lon * r); y += Math.cos(p.lat * r) * Math.sin(p.lon * r); z += Math.sin(p.lat * r); }
  return { lat: Math.atan2(z, Math.hypot(x, y)) / r, lon: Math.atan2(y, x) / r };
}

// items: classified articles with .latlon {lat,lon} and .severity; iso3: the story's country list. Null when no positions.
function storyCentroid(items, iso3) {
  const pos = items.filter((i) => i.latlon);
  if (!pos.length) return null;
  // Group for each article = every article within CLUSTER_KM of it. Biggest group wins; a tie goes to the group
  // holding the highest-severity article, then to the earliest article.
  let best = null;
  for (const seed of pos) {
    const group = pos.filter((o) => distKm(seed.latlon, o.latlon) <= CLUSTER_KM);
    const sev = Math.max(...group.map((g) => g.severity || 0));
    if (!best || group.length > best.group.length || (group.length === best.group.length && sev > best.sev)) best = { group, sev };
  }
  const m = meanLatLon(best.group.map((g) => g.latlon));
  let out = { lat: Math.round(m.lat * 100) / 100, lon: Math.round(m.lon * 100) / 100 };
  const codes = iso3 || [];
  if (codes.length && !codes.some((c) => insideCountry(out, c))) {
    const rec = COUNTRY_BOXES[codes[0]];
    if (rec) out = { lat: rec.c[0], lon: rec.c[1] };
  }
  return out;
}

// Deterministic clustering: group classifiable EVENTS by (axis, primary iso3, shared entity) →
// one story. storyId is stable across runs so velocity/spread accumulate. prevIndex: {storyId: prevStory}.
function clusterStories(classified, nowIso, prevIndex = {}) {
  const events = classified.filter((c) => c && c.axis && c.severity >= 2 && c.iso3.length && c.latlon);
  const groups = new Map();
  for (const c of events) {
    const iso = c.iso3[0];
    const ent = normalizeEntity(c.entities[0]) || c.category || 'general';
    const key = `${c.axis}#${iso}#${slug(ent)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const stories = [];
  for (const [storyId, items] of groups) {
    const domains = [...new Set(items.map((i) => i.domain).filter(Boolean))];
    const isoSet = storyCountries(items, domains.length);
    const maxSev = Math.max(...items.map((i) => i.severity));
    const prev = prevIndex[storyId] || null;
    const prevOutlets = prev ? (prev.outlets || 0) : 0;
    stories.push({
      storyId,
      axis: items[0].axis,
      category: items[0].category,
      title: (() => { const top = items.slice().sort((a, b) => b.severity - a.severity)[0]; return top.en_title || top.title; })(),
      iso3: isoSet,
      centroid: storyCentroid(items, isoSet),
      max_severity: maxSev,
      outlets: domains.length,
      articles: items.length,
      velocity: prev ? +(domains.length / Math.max(prevOutlets, 1)).toFixed(2) : 1,
      spread_new_iso3: spreadCountries(items, isoSet, prev),
      first_seen: prev ? (prev.first_seen || nowIso) : nowIso,
      last_seen: nowIso,
      entities: [...new Set(items.flatMap((i) => i.entities))].slice(0, 6),
      headlines: items.slice(0, 5).map((i) => ({ title: i.title, url: i.url, domain: i.domain, ...(i.snippet ? { snippet: i.snippet } : {}) })),
    });
  }
  // Most significant first.
  stories.sort((a, b) => (b.outlets * b.max_severity) - (a.outlets * a.max_severity));
  return stories;
}

// Classification memory (cost fix 2026-10-05). Each hourly run sees every article from the last
// 36h, so without memory the same article went to the model ~24–36 times with the same prompt.
// Key = url + title, so a re-headlined article is classified again. Entries keep their first
// classification time; one not seen in a run is kept for keepHours (a feed can drop an item for a run).
const cacheKey = (a) => `${a.url}\u0000${a.title}`;

function splitByCache(articles, cache) {
  const entries = (cache && cache.entries) || {};
  const hits = []; const misses = [];
  for (const a of articles) {
    const e = entries[cacheKey(a)];
    if (e && e.c) hits.push({ ...e.c, iso3: canonicalIso3(e.c.iso3), publishedAt: a.publishedAt || e.c.publishedAt || null, outlet: getOutletMeta(a.source || domainOf(a.url))?.outlet || null }); else misses.push(a);
  }
  return { hits, misses };
}

function nextCache(cache, classified, nowIso, keepHours) {
  const prev = (cache && cache.entries) || {};
  const nowMs = Date.parse(nowIso);
  const entries = {};
  for (const [k, e] of Object.entries(prev)) {
    if (e && e.c && nowMs - Date.parse(e.at) <= keepHours * 3.6e6) entries[k] = e;
  }
  for (const c of classified) {
    const k = cacheKey(c);
    entries[k] = { at: (prev[k] && prev[k].at) || nowIso, c };
  }
  return { updated_at: nowIso, count: Object.keys(entries).length, entries };
}

module.exports = { canonicalIso3, AXES, buildMessages, parseClassification, normalizeClassified, clusterStories, storyCentroid, domainOf, normalizeEntity, cacheKey, splitByCache, nextCache, slug };
