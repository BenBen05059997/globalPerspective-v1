'use strict';

const OPENING_LEVELS = new Set(['Orange', 'Red']);
const LEVEL_RANK = { Green: 0, Orange: 1, Red: 2 };
const LEVEL_TIER = { Red: 'high', Orange: 'elevated', Green: 'low' };
const TIER_CADENCE_MIN = { high: 30, elevated: 120, moderate: 360, low: 360 };
const EVENT_LABEL = {
  EQ: 'earthquake', TC: 'tropical cyclone', FL: 'flood', VO: 'volcanic eruption',
  DR: 'drought', WF: 'wildfire', TS: 'tsunami',
};
const HISTORY_CAP = 200;

function parseGeometry(feature) {
  const g = feature && feature.geometry;
  if (!g || !Array.isArray(g.coordinates)) return null;
  let pair = g.coordinates;
  while (Array.isArray(pair) && Array.isArray(pair[0])) pair = pair[0];
  if (!Array.isArray(pair) || pair.length < 2) return null;
  const lon = Number(pair[0]);
  const lat = Number(pair[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

function eventKeyOf(p) { return `${p.eventtype}#${p.eventid}`; }

function eventLabel(p) {
  const t = String(p.eventtype || '').toUpperCase();
  return EVENT_LABEL[t] || t.toLowerCase() || 'disaster event';
}

function affectedIso3(p) {
  const out = [];
  const push = (v) => { const s = String(v || '').toUpperCase(); if (s && !out.includes(s)) out.push(s); };
  push(p.iso3);
  for (const c of Array.isArray(p.affectedcountries) ? p.affectedcountries : []) push(c && c.iso3);
  return out;
}

function affectedNames(p) {
  const out = [];
  const push = (v) => { const s = String(v || '').trim(); if (s && !out.includes(s)) out.push(s); };
  push(p.country);
  for (const c of Array.isArray(p.affectedcountries) ? p.affectedcountries : []) push(c && c.countryname);
  return out;
}

function cleanSeverity(sevText) {
  const s = String(sevText || '').trim();
  if (!s) return '';
  if (/^magnitude\s*0(\.0+)?\b/i.test(s)) return '';
  return s;
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim();
}

function verbLabel(p) {
  const place = p.country || (p.name || '').replace(/^.* in /, '') || 'Unknown';
  const sev = cleanSeverity(p.severitydata && p.severitydata.severitytext);
  const base = `${place} — ${eventLabel(p)}`;
  return sev && sev.length <= 40 ? `${base} (${sev})` : base;
}

function buildObservation(feature, observedAt) {
  const p = feature.properties || {};
  const label = eventLabel(p);
  const affected = affectedIso3(p);
  return {
    source: 'gdacs',
    eventKey: eventKeyOf(p),
    eventType: p.eventtype,
    level: p.alertlevel || 'Green',
    score: typeof p.alertscore === 'number' ? p.alertscore : null,
    episodeLevel: p.episodealertlevel || null,
    title: p.name || `${label[0].toUpperCase()}${label.slice(1)} in ${p.country || 'unknown location'}`,
    verb_label: verbLabel(p),
    axis: 'humanitarian',
    iso3_origin: p.iso3 ? [String(p.iso3).toUpperCase()] : affected.slice(0, 1),
    iso3_affected: affected,
    affected_names: affectedNames(p),
    centroid: parseGeometry(feature),
    severityText: cleanSeverity(p.severitydata && p.severitydata.severitytext),
    description: stripHtml(p.htmldescription || p.description).slice(0, 400) || null,
    reportUrl: (p.url && p.url.report) || null,
    dateModified: p.datemodified || null,
    observed_at: observedAt || null,
  };
}

function nextCheckAt(nowIso, tier) {
  const mins = TIER_CADENCE_MIN[tier] || TIER_CADENCE_MIN.low;
  return new Date(new Date(nowIso).getTime() + mins * 60000).toISOString();
}

function appendHistory(prev, entry) {
  const h = Array.isArray(prev && prev.history) ? prev.history.slice(-(HISTORY_CAP - 1)) : [];
  h.push(entry);
  return h;
}

function plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; }

function buildSituation(prev, obs, nowIso, ttl) {
  const level = obs.level || 'Green';
  const tier = LEVEL_TIER[level] || 'low';
  const affected = Array.isArray(obs.iso3_affected) ? obs.iso3_affected : [];
  const sevText = obs.severityText || '';
  const evidence = {
    gdacs_level: level,
    gdacs_score: typeof obs.score === 'number' ? obs.score : null,
    gdacs_episode_level: obs.episodeLevel || null,
    gdacs_severity_text: sevText,
    gdacs_report_url: obs.reportUrl || null,
    gdacs_date_modified: obs.dateModified || null,
    gdacs_description: obs.description || null,
    gdacs_listed: true,
    affected_count: affected.length,
  };
  const base = {
    situationId: `gdacs#${obs.eventKey}`,
    source: 'gdacs',
    gdacsEventKey: obs.eventKey,
    threadId: (prev && prev.threadId) || null,
    title: obs.title,
    verb_label: obs.verb_label,
    axis: obs.axis || 'humanitarian',
    tier,
    iso3_origin: obs.iso3_origin && obs.iso3_origin.length ? obs.iso3_origin : affected.slice(0, 1),
    iso3_affected: affected,
    affected_names: obs.affected_names || [],
    centroid: obs.centroid || (prev && prev.centroid) || null,
    spread_arcs: Array.isArray(prev && prev.spread_arcs) ? prev.spread_arcs : [],
    opened_at: (prev && prev.opened_at) || nowIso,
    updated_at: nowIso,
    last_checked_at: nowIso,
    check_count: ((prev && prev.check_count) || 0) + (prev ? 1 : 0),
    cadence_min: TIER_CADENCE_MIN[tier] || TIER_CADENCE_MIN.low,
    next_check_at: nextCheckAt(nowIso, tier),
    evidence,
    ttl,
  };

  if (!prev) {
    const what = `GDACS ${level} alert opened · ${eventLabel({ eventtype: obs.eventType })}${sevText ? ` · ${sevText}` : ''} · ${plural(affected.length, 'country', 'countries')} affected`;
    return { change: 'opened', item: { ...base, state: 'emerging', last_change_at: nowIso, what_changed: what, history: [{ at: nowIso, tier, level, score: evidence.gdacs_score, state: 'emerging', note: what }] } };
  }

  const prevLevel = (prev.evidence && prev.evidence.gdacs_level) || 'Green';
  const rank = LEVEL_RANK[level] ?? 0;
  const prevRank = LEVEL_RANK[prevLevel] ?? rank;
  const returning = prev.state === 'closed' || (prev.evidence && prev.evidence.gdacs_listed === false);
  const prevAffected = Array.isArray(prev.iso3_affected) ? prev.iso3_affected : [];
  const newIso3 = affected.filter((c) => !prevAffected.includes(c));

  if (rank > prevRank) {
    const what = `Alert raised ${prevLevel}→${level}${sevText ? ` · ${sevText}` : ''}`;
    return { change: 'raised', item: { ...base, state: 'escalating', last_change_at: nowIso, what_changed: what, history: appendHistory(prev, { at: nowIso, tier, level, score: evidence.gdacs_score, state: 'escalating', note: what }) } };
  }
  if (rank < prevRank) {
    const what = `Alert lowered ${prevLevel}→${level}`;
    return { change: 'lowered', item: { ...base, state: 'cooling', last_change_at: nowIso, what_changed: what, history: appendHistory(prev, { at: nowIso, tier, level, score: evidence.gdacs_score, state: 'cooling', note: what }) } };
  }
  if (newIso3.length) {
    const origin = base.iso3_origin[0] || affected[0];
    const arcs = base.spread_arcs.concat(newIso3.filter((c) => c !== origin).map((c) => ({ from: origin, to: c, since: nowIso })));
    const what = `Spread to ${plural(newIso3.length, 'new country', 'new countries')}: ${newIso3.join(', ')}`;
    return { change: 'spread', item: { ...base, state: 'escalating', spread_arcs: arcs, last_change_at: nowIso, what_changed: what, history: appendHistory(prev, { at: nowIso, tier, level, score: evidence.gdacs_score, state: 'escalating', note: what }) } };
  }
  if (returning) {
    const what = `Back in GDACS · ${level} alert${sevText ? ` · ${sevText}` : ''}`;
    return { change: 'reopened', item: { ...base, state: 'peak', last_change_at: nowIso, what_changed: what, history: appendHistory(prev, { at: nowIso, tier, level, score: evidence.gdacs_score, state: 'peak', note: what }) } };
  }
  const falseRaise = /^Alert raised Gone→/.test(prev.what_changed || '');
  return { change: 'unchanged', item: { ...base, state: falseRaise ? 'peak' : (prev.state || 'peak'), last_change_at: prev.last_change_at || prev.opened_at || nowIso, what_changed: falseRaise ? `GDACS ${level} alert` : (prev.what_changed || null), history: Array.isArray(prev.history) ? prev.history : [] } };
}

function coolSituation(prev, obs, nowIso, ttl) {
  const isNews = prev.source === 'news';
  const tier = prev.tier || 'low';
  const base = {
    ...prev, tier, updated_at: nowIso, last_checked_at: nowIso,
    check_count: ((prev.check_count) || 0) + 1,
    cadence_min: TIER_CADENCE_MIN.low, next_check_at: nextCheckAt(nowIso, 'low'), ttl,
  };
  if (prev.state === 'cooling') return { change: 'unchanged', item: base };
  const prevLevel = (prev.evidence && prev.evidence.gdacs_level) || 'Orange';
  const what = isNews
    ? 'No longer in active coverage'
    : (obs ? `Alert lowered ${prevLevel}→Green` : 'Event no longer current in GDACS');
  const evidence = isNews
    ? { ...(prev.evidence || {}) }
    : {
        ...(prev.evidence || {}),
        gdacs_level: obs ? 'Green' : ((prev.evidence && prev.evidence.gdacs_level) || 'Orange'),
        gdacs_listed: false,
        gdacs_score: obs && typeof obs.score === 'number' ? obs.score : (prev.evidence && prev.evidence.gdacs_score) || null,
        gdacs_date_modified: (obs && obs.dateModified) || (prev.evidence && prev.evidence.gdacs_date_modified) || null,
      };
  return {
    change: 'cooled',
    item: {
      ...base, state: 'cooling', last_change_at: nowIso, what_changed: what,
      evidence,
      history: appendHistory(prev, { at: nowIso, tier, level: isNews ? null : (obs ? 'Green' : 'Gone'), score: obs && typeof obs.score === 'number' ? obs.score : null, state: 'cooling', note: what }),
    },
  };
}

function storyCountry(story) {
  const m = /^[^#]+#([A-Z]{3})#/.exec(String((story && story.storyId) || ''));
  return m ? m[1] : ((story && story.iso3) || [])[0] || null;
}
function newsSituationId(story, threadId) {
  const iso = storyCountry(story);
  return threadId && iso ? `news#${iso}#${threadId}` : `news#${story.storyId}`;
}
function mergeStories(stories) {
  if (stories.length === 1) return { ...stories[0], storyIds: [stories[0].storyId] };
  const lead = leadStory(stories);
  const union = (key) => [...new Set(stories.flatMap((s) => s[key] || []))];
  const seen = new Set();
  const headlines = [];
  for (const h of [lead, ...stories.filter((s) => s !== lead)].flatMap((s) => s.headlines || [])) {
    if (h && !seen.has(h.url)) { seen.add(h.url); headlines.push(h); }
  }
  const max = (key) => Math.max(...stories.map((s) => Number(s[key]) || 0));
  return {
    ...lead,
    storyIds: stories.map((s) => s.storyId),
    iso3: [...new Set([...(lead.iso3 || []), ...union('iso3')])],
    spread_new_iso3: union('spread_new_iso3'),
    outlets: max('outlets'), max_severity: max('max_severity'), velocity: max('velocity'),
    headlines: headlines.slice(0, 5),
  };
}
const MEMBER_URL_CAP = 200;
const MEMBER_STORY_CAP = 200;
const ALSO_REPORTED_CAP = 6;

function normalizeUrl(u) {
  if (typeof u !== 'string' || !u.trim()) return null;
  try {
    const x = new URL(u.trim());
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
    return `${x.protocol}//${x.host.toLowerCase()}${x.pathname.replace(/\/+$/, '')}`;
  } catch { return null; }
}
function normalizeTitle(t) {
  return String(t == null ? '' : t).toLowerCase().replace(/\s+/g, ' ').trim();
}
const lastN = (arr, n) => (arr.length > n ? arr.slice(arr.length - n) : arr);
const uniq = (arr) => [...new Set(arr)];

function storyWeight(s) { return (Number(s.outlets) || 0) * (Number(s.max_severity) || 0); }
function leadStory(stories) { return stories.slice().sort((a, b) => storyWeight(b) - storyWeight(a))[0]; }

const LIVE_URL_PATTERNS = [
  /\/live(\/|$)/,
  /\/live-?blog(\/|-|$)/,
  /live-?updates?/,
  /\/live-news(\/|-|$)/,
  /\/live-coverage/,
  /-live-/,
  /-live$/,
  /\/live-/,
  /en-direct/,
  /\/direct(\/|$)/,
  /as-it-happened/,
  /minute-by-minute/,
];
function isLiveUrl(u) {
  const n = normalizeUrl(u);
  if (!n) return false;
  const hostPath = n.replace(/^https?:\/\//, '').toLowerCase();
  return LIVE_URL_PATTERNS.some((re) => re.test(hostPath));
}
const MIN_SHARED_URLS = 2;
const MIN_SHARED_OUTLETS = 2;
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'or', 'ne']);
function outletOf(u) {
  const n = normalizeUrl(u);
  if (!n) return null;
  let labels = n.replace(/^https?:\/\//, '').split('/')[0].split(':')[0].split('.');
  while (labels.length > 2 && ['www', 'amp', 'm', 'mobile'].includes(labels[0])) labels = labels.slice(1);
  const k = labels.length;
  if (k < 2) return labels[0] || null;
  const twoPart = labels[k - 1].length === 2 && SECOND_LEVEL.has(labels[k - 2]) && k >= 3;
  return labels[twoPart ? k - 3 : k - 2];
}
function articleUrl(u) { const n = normalizeUrl(u); return n && !isLiveUrl(n) ? n : null; }

const TITLE_SIM_MIN = 0.40;
const TITLE_SIM_MAX_GAP_H = 12;
const TITLE_STOP = new Set('a an the of in on at to for from by with as and or but is are was were be been has have had after amid over into out up down its it this that than then who whom says say said new more least about against while during before between under'.split(' '));
function titleTokens(t) {
  return new Set(String(t == null ? '' : t).toLowerCase().replace(/[\u2019']s\b/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 1 && !TITLE_STOP.has(w)).map((w) => (w.length > 3 ? w.replace(/(es|s)$/, '') : w)));
}
function titleJaccard(a, b) {
  const ta = titleTokens(a); const tb = titleTokens(b);
  let i = 0; for (const x of ta) if (tb.has(x)) i++;
  return i / (ta.size + tb.size - i || 1);
}
const sameSet = (a, b) => a.size > 0 && a.size === b.size && [...a].every((x) => b.has(x));
const hoursApart = (a, b) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 3600e3 : NaN);

function groupNode(g, stories = g.stories, openedAt = null) {
  const urls = new Set(); const titles = new Map(); const iso = new Set(); const ids = new Set();
  for (const st of stories) {
    for (const h of st.headlines || []) { const n = articleUrl(h && h.url); if (n) urls.add(n); }
    const nt = normalizeTitle(st.title); if (nt && !titles.has(nt)) titles.set(nt, st.title);
    for (const c of st.iso3 || []) iso.add(c);
    ids.add(st.storyId);
  }
  return { kind: 'group', id: g.id, g, urls, titles, iso, ids, title: leadStory(stories).title, openedAt };
}
function priorNode(st) {
  const urls = new Set(); const titles = new Map(); const ids = new Set();
  for (const u of st.member_urls || []) { const n = articleUrl(u); if (n) urls.add(n); }
  for (const h of (st.evidence && st.evidence.headlines) || []) { const n = articleUrl(h && h.url); if (n) urls.add(n); }
  for (const t of [st.title, ...(st.also_reported_as || [])]) { const nt = normalizeTitle(t); if (nt && !titles.has(nt)) titles.set(nt, t); }
  for (const i of st.member_story_ids || []) ids.add(i);
  return { kind: 'prior', id: st.situationId, st, urls, titles, iso: new Set(st.iso3_affected || []), ids, title: st.title, openedAt: st.opened_at || null };
}
const sharedOf = (a, b) => [...a].filter((x) => b.has(x));
function evidenceEdge(a, b, minUrls = MIN_SHARED_URLS, minOutlets = MIN_SHARED_OUTLETS, titleSim = false) {
  const urls = sharedOf(a.urls, b.urls);
  const outlets = uniq(urls.map(outletOf).filter(Boolean));
  if (urls.length >= minUrls && outlets.length >= minOutlets) return { rule: 'url', urls, sharedCount: urls.length, outlets };
  for (const [nt, raw] of a.titles) {
    if (!b.titles.has(nt)) continue;
    const countries = [...a.iso].filter((c) => b.iso.has(c));
    if (countries.length) return { rule: 'title+country', title: raw, countries };
  }
  if (titleSim && sameSet(a.iso, b.iso)) {
    const gapHours = hoursApart(a.openedAt, b.openedAt);
    if (gapHours <= TITLE_SIM_MAX_GAP_H) {
      let best = null;
      for (const ra of a.titles.values()) for (const rb of b.titles.values()) {
        const score = titleJaccard(ra, rb);
        if (!best || score > best.score) best = { score, titles: [ra, rb] };
      }
      if (best && best.score >= TITLE_SIM_MIN) return { rule: 'title-sim', score: Math.round(best.score * 1000) / 1000, titles: best.titles, iso3: [...a.iso].sort(), gapHours: Math.round(gapHours * 10) / 10 };
    }
  }
  return null;
}
const mergeNodes = (nodes) => ({
  urls: new Set(nodes.flatMap((n) => [...n.urls])), iso: new Set(nodes.flatMap((n) => [...n.iso])), ids: new Set(nodes.flatMap((n) => [...n.ids])),
  titles: new Map(nodes.flatMap((n) => [...n.titles])),
  openedAt: nodes.map((n) => n.openedAt).filter(Boolean).sort()[0] || null,
});
const priorWeight = (st) => (Number(st.evidence && st.evidence.outlets) || 0) * (Number(st.evidence && st.evidence.max_severity) || 0);

function planNewsGrouping(groups, priorStates, opts = {}) {
  const urlCap = opts.urlCap || MEMBER_URL_CAP;
  const minUrls = opts.minSharedUrls || MIN_SHARED_URLS;
  const minOutlets = opts.minSharedOutlets || MIN_SHARED_OUTLETS;
  const titleSim = opts.titleSim === true;
  const nowIso = opts.now || new Date().toISOString();
  const priors = Object.values(priorStates || {}).filter((st) => st && st.source === 'news' && st.state !== 'closed' && st.situationId);
  const nodes = [...groups.map((g) => groupNode(g, g.stories, nowIso)), ...priors.map(priorNode)];
  const parent = nodes.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const byId = new Map(); nodes.forEach((n, i) => { if (n.kind === 'prior') byId.set(n.id, i); });
  nodes.forEach((n, i) => {
    if (n.kind !== 'group') return;
    for (const pid of [n.id, ...n.g.aliases]) if (byId.has(pid)) parent[find(byId.get(pid))] = find(i);
  });
  const byRoot = new Map();
  nodes.forEach((n, i) => { const r = find(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(n); });
  const clusters = [...byRoot.values()].map((ns) => {
    const gs = ns.filter((n) => n.kind === 'group'); const ps = ns.filter((n) => n.kind === 'prior');
    const stories = gs.flatMap((n) => n.g.stories);
    const lead = stories.length ? leadStory(stories) : null;
    const openedAt = ps.map((p) => p.openedAt).filter(Boolean).sort()[0] || nowIso;
    const leadNodes = [...ps, ...(lead ? [groupNode(gs.find((n) => n.g.stories.includes(lead)).g, [lead], openedAt)] : [])];
    const sortId = (gs[0] || ps[0]).id;
    return {
      gs, ps, agg: mergeNodes(ns), leadNodes, sortId,
      weight: lead ? storyWeight(lead) : Math.max(0, ...ps.map((p) => priorWeight(p.st))),
      label: lead ? { id: gs[0].id, title: lead.title } : { id: ps[0].id, title: ps[0].title },
      joined: [],
    };
  });
  const heads = clusters.filter((c) => !c.gs.length);
  const cands = clusters.filter((c) => c.gs.length).sort((a, b) => b.weight - a.weight || (a.sortId < b.sortId ? -1 : 1));
  const matchLead = (c, h) => {
    const gIds = (x) => new Set(x.gs.flatMap((n) => [...n.ids]));
    const mine = [...gIds(c)].find((i) => h.ps.some((p) => p.ids.has(i)));
    if (mine) return { rule: 'member', storyId: mine };
    const theirs = [...gIds(h)].find((i) => c.ps.some((p) => p.ids.has(i)));
    if (theirs) return { rule: 'member', storyId: theirs };
    for (const ln of h.leadNodes) { const e = evidenceEdge(c.agg, ln, minUrls, minOutlets, titleSim); if (e) return e; }
    return null;
  };
  for (const c of cands) {
    let joined = false;
    for (const h of heads) {
      const e = matchLead(c, h);
      if (e) { h.joined.push({ c, ...e }); joined = true; break; }
    }
    if (!joined) heads.push(c);
  }

  const out = []; const merges = []; const absorbed = [];
  for (const h of heads) {
    const all = [h, ...h.joined.map((j) => j.c)];
    const gs = all.flatMap((c) => c.gs); const ps = all.flatMap((c) => c.ps);
    if (!gs.length) continue;
    const allStories = gs.flatMap((n) => n.g.stories);
    let id; let prev; let threadId; let aliases; let abs;
    if (!h.joined.length && gs.length === 1) {
      ({ id, threadId, aliases, prev } = gs[0].g);
      abs = gs[0].g.aliases.filter((a) => priorStates[a]);
    } else {
      const oldest = ps.slice().sort((x, y) => String(x.st.opened_at || '').localeCompare(String(y.st.opened_at || '')) || (x.id < y.id ? -1 : 1))[0] || null;
      const lead = gs.slice().sort((x, y) => storyWeight(leadStory(y.g.stories)) - storyWeight(leadStory(x.g.stories)) || (x.id < y.id ? -1 : 1))[0];
      id = oldest ? oldest.id : lead.id;
      prev = oldest ? oldest.st : (priorStates[id] || null);
      threadId = (oldest && oldest.st.threadId) || lead.g.threadId || gs.map((n) => n.g.threadId).find(Boolean) || null;
      aliases = uniq([
        ...gs.flatMap((n) => [n.id, ...n.g.aliases, ...n.g.stories.map((st) => `news#${st.storyId}`)]),
        ...ps.flatMap((n) => [n.id, ...(n.st.aliases || [])]),
      ]).filter((a) => a !== id);
      abs = ps.filter((n) => n.id !== id).map((n) => n.id);
      const survivorTitle = oldest ? oldest.title : lead.title;
      for (const j of h.joined) {
        const [abLabel, viaLabel] = j.c.label.id === id ? [h.label, j.c.label] : [j.c.label, h.label];
        const row = { survivor: { id, title: survivorTitle }, absorbed: abLabel, via: viaLabel, rule: j.rule };
        if (j.rule === 'url') { row.urls = j.urls; row.sharedCount = j.sharedCount; row.outlets = j.outlets; } else if (j.rule === 'title+country') { row.title = j.title; row.countries = j.countries; } else if (j.rule === 'title-sim') { row.score = j.score; row.titles = j.titles; row.iso3 = j.iso3; row.gapHours = j.gapHours; } else row.storyId = j.storyId;
        row.isNew = !(prev && Array.isArray(prev.aliases) && prev.aliases.includes(row.absorbed.id));
        merges.push(row);
      }
    }
    absorbed.push(...abs);
    const leadSt = leadStory(allStories);
    const leadTitle = leadSt.title;
    const leadThreadId = (gs.find((n) => n.g.stories.includes(leadSt)) || { g: {} }).g.threadId || threadId || null;
    const seenTitle = new Set([normalizeTitle(leadTitle)]);
    const also = [];
    for (const t of [...allStories.map((st) => st.title), ...ps.flatMap((n) => [n.st.title, ...(n.st.also_reported_as || [])])]) {
      const nt = normalizeTitle(t);
      if (nt && !seenTitle.has(nt)) { seenTitle.add(nt); also.push(t); }
    }
    out.push({
      id, threadId, leadThreadId, stories: allStories, aliases, prev, absorbedIds: abs, groupIds: gs.map((n) => n.id),
      grouping: {
        member_story_ids: (h.joined.length || ps.some((n) => n.ids.size))
          ? lastN(uniq([...ps.flatMap((n) => [...n.ids, ...(n.st.storyIds || []), n.st.storyId]), ...allStories.map((st) => st.storyId)].filter(Boolean)), MEMBER_STORY_CAP)
          : [],
        member_urls: lastN(uniq([...ps.flatMap((n) => [...n.urls]), ...gs.flatMap((n) => [...n.urls])]), urlCap),
        threadIds: uniq([...ps.flatMap((n) => [...(n.st.threadIds || []), n.st.threadId]), ...gs.map((n) => n.g.threadId), threadId].filter(Boolean)),
        also_reported_as: also.slice(0, ALSO_REPORTED_CAP),
      },
    });
  }
  return { groups: out, merges, absorbed: uniq(absorbed) };
}

const SEV_TIER = { 5: 'high', 4: 'elevated', 3: 'moderate', 2: 'low', 1: 'low' };
const TIER_ORDER = ['low', 'moderate', 'elevated', 'high'];
const OUTLET_TIER_CAP = { 1: 'moderate', 2: 'elevated' };
function capTierByOutlets(tier, outlets, capMap = OUTLET_TIER_CAP) {
  const cap = capMap[Number(outlets) || 0];
  if (!cap) return tier;
  return TIER_ORDER.indexOf(tier) > TIER_ORDER.indexOf(cap) ? cap : tier;
}
function buildStorySituation(prev, story, nowIso, ttl, opts = {}) {
  const rawTier = SEV_TIER[story.max_severity] || 'moderate';
  const tier = opts.corroborationCap === false ? rawTier : capTierByOutlets(rawTier, story.outlets, opts.outletTierCap);
  const affected = Array.isArray(story.iso3) ? story.iso3 : [];
  const prevOutlets = prev && prev.evidence ? Number(prev.evidence.outlets) || 0 : 0;
  const velEscalating = (Number(story.velocity) || 1) >= 1.5 && prevOutlets >= 2;
  const spread = prev && Array.isArray(story.spread_new_iso3) ? story.spread_new_iso3.filter((c) => !(prev.iso3_affected || []).includes(c)) : [];
  const spreadEscalating = spread.length > 0;
  const escalating = velEscalating || spreadEscalating;
  const parts = [`${plural(story.outlets || 1, 'outlet', 'outlets')}`];
  if (velEscalating) parts.push(`coverage ${story.velocity}× prior`);
  if (spreadEscalating) parts.push(`spreading to ${spread.join(', ')}`);
  const what = parts.join(' · ');
  const keptWhat = () => {
    if (!prev.what_changed || prev.state === 'cooling') return what;
    const kept = String(prev.what_changed).split(' · ').filter((p) => !/^spreading to /i.test(p.trim()));
    if (spreadEscalating) kept.push(parts[parts.length - 1]);
    return kept.join(' · ') || what;
  };
  const label = String(story.title || '').slice(0, 90);
  const reopened = !!prev && prev.state === 'closed';
  const tierChanged = !prev || reopened || prev.tier !== tier;
  const raiseCooldownMs = (opts.raiseCooldownMin ?? 180) * 60000;
  const lastRaisedAt = prev && prev.last_raised_at ? new Date(prev.last_raised_at).getTime() : 0;
  const raiseCooledDown = (new Date(nowIso).getTime() - lastRaisedAt) >= raiseCooldownMs;
  let change = 'unchanged';
  if (!prev) change = 'opened';
  else if (reopened) change = 'reopened';
  else if (escalating && prev.state !== 'escalating' && raiseCooledDown) change = 'raised';
  const state = (!prev || reopened) ? 'emerging' : (escalating ? 'escalating' : 'peak');
  const situationId = opts.situationId || `news#${story.storyId}`;
  const aliases = [...new Set([...((prev && prev.aliases) || []), ...(opts.aliases || [])])].filter((a) => a !== situationId);
  const base = {
    situationId, source: 'news', storyId: story.storyId,
    storyIds: story.storyIds || [story.storyId],
    aliases,
    threadId: opts.threadId || (prev && prev.threadId) || null,
    leadThreadId: opts.leadThreadId || opts.threadId || (prev && prev.threadId) || null,
    title: story.title, verb_label: label, axis: story.axis || 'political', tier,
    iso3_origin: affected.slice(0, 1), iso3_affected: affected, affected_names: [],
    centroid: story.centroid || (prev && prev.centroid) || null,
    spread_arcs: Array.isArray(prev && prev.spread_arcs) ? prev.spread_arcs : [],
    opened_at: (prev && !reopened && prev.opened_at) || nowIso,
    tier_changed_at: tierChanged ? nowIso : (prev.tier_changed_at || prev.opened_at || nowIso),
    last_raised_at: change === 'raised' ? nowIso : ((prev && prev.last_raised_at) || null),
    updated_at: nowIso, last_checked_at: nowIso,
    check_count: ((prev && prev.check_count) || 0) + (prev ? 1 : 0),
    cadence_min: TIER_CADENCE_MIN[tier] || TIER_CADENCE_MIN.low, next_check_at: nextCheckAt(nowIso, tier),
    ...(opts.grouping || {}),
    evidence: { outlets: story.outlets, max_severity: story.max_severity, velocity: story.velocity, coverage_ratio: Number(story.velocity) || null, spread_new_iso3: story.spread_new_iso3 || [], category: story.category, headlines: story.headlines || [] },
    ttl,
  };
  return {
    change,
    item: {
      ...base, state,
      last_change_at: change === 'unchanged' ? (prev.last_change_at || nowIso) : nowIso,
      what_changed: change === 'unchanged' ? keptWhat() : what,
      history: change === 'unchanged' ? (Array.isArray(prev.history) ? prev.history : []) : appendHistory(prev, { at: nowIso, tier, state, note: what }),
    },
  };
}

module.exports = {
  OPENING_LEVELS, LEVEL_TIER,
  parseGeometry, eventKeyOf, affectedIso3,
  buildObservation, nextCheckAt, buildSituation, coolSituation, buildStorySituation,
  storyCountry, newsSituationId, mergeStories,
  normalizeUrl, normalizeTitle, planNewsGrouping, titleTokens, titleJaccard, TITLE_SIM_MIN, TITLE_SIM_MAX_GAP_H, isLiveUrl, LIVE_URL_PATTERNS, MIN_SHARED_URLS, MIN_SHARED_OUTLETS, outletOf, MEMBER_URL_CAP,
};
