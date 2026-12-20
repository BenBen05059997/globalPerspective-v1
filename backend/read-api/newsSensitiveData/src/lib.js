'use strict';

const { resolveIso3, iso3List } = require('./_shared/resolveIso3');
const { briefWithIso3, weeklyWithIso3 } = require('./_shared/briefs');

function capForTier(arr, tier, teaser) {
  const list = Array.isArray(arr) ? arr : [];
  const n = Math.max(0, Number(teaser) || 0);
  if (tier === 'member') return { items: list, total: list.length, gated: false };
  return { items: list.slice(0, n), total: list.length, gated: list.length > n };
}

function dedupeByAsOf(items) {
  const byAsOf = new Map();
  for (const it of Array.isArray(items) ? items : []) {
    if (it && it.asOf && !byAsOf.has(it.asOf)) byAsOf.set(it.asOf, it);
  }
  return [...byAsOf.values()].sort((a, b) => String(b.asOf).localeCompare(String(a.asOf)));
}

function latestDayLabel(item) {
  const raw = item && (item.updatedAt || item.activatedAt);
  const t = Date.parse(raw);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
}

function dedupeTopicDate(entries) {
  const seen = new Set();
  return (Array.isArray(entries) ? entries : []).filter((e) => {
    const k = e && e.topicId ? `${e.topicId}|${e.date}` : null;
    if (!k) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function pickLatestBrief(items) {
  const rows = (Array.isArray(items) ? items : []).filter((it) => it && /^\d{4}-\d{2}-\d{2}$/.test(String(it.dateKey || '')));
  rows.sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey)));
  return { item: rows[0] || null, editions: rows.map((r) => r.dateKey) };
}

function briefKeys(nowMs, lookbackDays) {
  const n = Math.min(60, Math.max(1, Math.floor(Number(lookbackDays)) || 30));
  const out = [];
  for (let i = 0; i < n; i++) out.push(new Date(nowMs - i * 86400000).toISOString().slice(0, 10));
  return out;
}

function shapeCountryFacts(item) {
  if (!item || typeof item !== 'object') return null;
  const out = {};
  const hos = item.headOfState && item.headOfState.name ? { name: item.headOfState.name, since: item.headOfState.since || null } : null;
  const hog = item.headOfGovernment && item.headOfGovernment.name ? { name: item.headOfGovernment.name, since: item.headOfGovernment.since || null } : null;
  if (item.leadershipSource && item.lastUpdatedAt && (hos || hog)) {
    out.leadership = { headOfState: hos, headOfGovernment: hog, source: item.leadershipSource, checkedAt: item.lastUpdatedAt };
  }
  const cap = item.capital;
  if (cap && Array.isArray(cap.names) && cap.names.length && cap.source && cap.checkedAt) {
    out.capital = { names: cap.names.map(String), source: cap.source, checkedAt: cap.checkedAt };
  }
  const pop = item.population;
  if (pop && Number.isFinite(Number(pop.value)) && Number(pop.value) > 0 && Number.isFinite(Number(pop.year)) && pop.source && pop.checkedAt) {
    out.population = { value: Number(pop.value), year: Number(pop.year), source: pop.source, checkedAt: pop.checkedAt };
  }
  return Object.keys(out).length ? out : null;
}

function lightEntry(e) {
  return {
    topicId: e.topicId || e.id,
    title: e.title,
    category: Array.isArray(e.categories) ? e.categories[0] || '' : (e.category || ''),
    regions: e.regions || [],
    sources: e.sources || [],
    threadId: e.threadId || null,
    iso3: iso3List(e.regions),
  };
}
function unionByTopicId(...lists) {
  const seen = new Set(); const out = [];
  for (const list of lists) for (const e of Array.isArray(list) ? list : []) {
    if (!e) continue;
    if (e.topicId) { if (seen.has(e.topicId)) continue; seen.add(e.topicId); }
    out.push(e);
  }
  return out;
}

function countryKeys(name) {
  const raw = String(name || '').trim();
  const canonical = resolveIso3(raw)?.name;
  return canonical && canonical !== raw ? [canonical, raw] : [raw];
}

function webWithIso3(index) {
  if (!index || typeof index !== 'object') return index;
  const withCountry = (l) => (l && typeof l === 'object' ? { ...l, iso3: iso3List([l.country]) } : l);
  const out = { ...index };
  if (Array.isArray(index.links)) out.links = index.links.map(withCountry);
  if (Array.isArray(index.shared)) out.shared = index.shared.map(withCountry);
  if (index.threads && typeof index.threads === 'object') {
    out.threads = Object.fromEntries(Object.entries(index.threads).map(([id, t]) => [id,
      t && typeof t === 'object' ? { ...t, iso3: iso3List((t.places || []).map((p) => p && p.name)) } : t]));
  }
  return out;
}

module.exports = { countryKeys, briefWithIso3, weeklyWithIso3, webWithIso3, lightEntry, unionByTopicId, shapeCountryFacts, capForTier, dedupeByAsOf, latestDayLabel, dedupeTopicDate, pickLatestBrief, briefKeys };
