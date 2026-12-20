'use strict';

const core = require('./_shared/situations-core');
const { storyHref, mapHref } = require('./_shared/links');
const { buildSituation, coolSituation, buildStorySituation, newsSituationId, mergeStories, planNewsGrouping } = core;

const REGION = process.env.AWS_REGION || 'ap-northeast-1';
const BUCKET = process.env.WORLD_BUCKET || 'globalperspective-world-280362093938';
const DRY_RUN = process.env.DRY_RUN !== 'false';
const NEWS_GROUPING = process.env.NEWS_GROUPING === 'true';
const NEWS_GROUPING_TITLE_SIM = process.env.NEWS_GROUPING_TITLE_SIM === 'true';
const SWEEP_MIN = Number(process.env.SWEEP_MIN) || 10;
const GDACS_STALE_MIN = Number(process.env.GDACS_STALE_MIN) || 45;
const CLOSE_AFTER_COOL_CHECKS = Number(process.env.CLOSE_AFTER_COOL_CHECKS) || 3;
const NEWS_STALE_MIN = Number(process.env.NEWS_STALE_MIN) || 180;
const CLOSED_KEEP_HOURS = Number(process.env.CLOSED_KEEP_HOURS) || 48;
const SITUATION_TTL_DAYS = Number(process.env.SITUATION_TTL_DAYS) || 60;
const METRIC_NS = process.env.METRIC_NS || 'GlobalPerspective/Situations';

const P = DRY_RUN
  ? { state: 'shadow/situations/state', index: 'shadow/situations/index.json', history: 'shadow/situations/history', archive: 'shadow/situations/archive', world: 'world/shadow/latest.json', worldSnap: 'world/shadow', worldMember: 'world/shadow/latest.member.json' }
  : { state: 'situations/state', index: 'situations/index.json', history: 'situations/history', archive: 'situations/archive', world: 'world/latest.json', worldSnap: 'world', worldMember: 'world/latest.member.json' };
const INBOX_PREFIX = 'situations/inbox/';
const TIER_RANK = { high: 0, elevated: 1, moderate: 2, low: 3 };
const stateKey = (id) => id.replace(/[^A-Za-z0-9._-]/g, '_');

let _s3, _cw;
function s3() { if (!_s3) { const { S3Client } = require('@aws-sdk/client-s3'); _s3 = new S3Client({ region: REGION }); } return _s3; }
function cw() { if (!_cw) { const { CloudWatchClient } = require('@aws-sdk/client-cloudwatch'); _cw = new CloudWatchClient({ region: REGION }); } return _cw; }

function foldSweep(priorStates, observations, nowIso, ttl, opts = {}) {
  const closeAfter = opts.closeAfter ?? CLOSE_AFTER_COOL_CHECKS;
  const states = {};
  const changes = [];
  const counts = { opened: 0, raised: 0, lowered: 0, spread: 0, cooled: 0, closed: 0, unchanged: 0 };
  const obsById = new Map();
  for (const o of observations) obsById.set(`gdacs#${o.eventKey}`, o);

  for (const [id, obs] of obsById) {
    const prev = priorStates[id] || null;
    const { change, item } = buildSituation(prev, obs, nowIso, ttl);
    states[id] = item;
    counts[change] = (counts[change] || 0) + 1;
    if (change !== 'unchanged') changes.push({ id, change });
  }
  const extraBuilt = opts.extraBuilt || {};
  for (const [id, r] of Object.entries(extraBuilt)) {
    states[id] = r.item;
    counts[r.change] = (counts[r.change] || 0) + 1;
    if (r.change !== 'unchanged') changes.push({ id, change: r.change });
  }
  const presentIds = new Set([...obsById.keys(), ...Object.keys(extraBuilt)]);

  const dropped = [];
  for (const [id, prev] of Object.entries(priorStates)) {
    if (presentIds.has(id)) continue;
    const isNews = prev.source === 'news' || id.startsWith('news#');
    if ((isNews && opts.newsDegraded) || (!isNews && opts.gdacsDegraded)) {
      states[id] = prev;
      counts.unchanged++;
      continue;
    }
    if (prev.state === 'closed') {
      const ageH = (new Date(nowIso) - new Date(prev.closed_at || prev.last_change_at || nowIso)) / 3.6e6;
      if (ageH <= (opts.keepHours ?? CLOSED_KEEP_HOURS)) states[id] = prev; else dropped.push(id);
      continue;
    }
    const { change, item } = coolSituation(prev, null, nowIso, ttl);
    const coolingChecks = (prev.cooling_checks || 0) + 1;
    item.cooling_checks = coolingChecks;
    if (coolingChecks >= closeAfter) {
      item.state = 'closed';
      item.closed_at = nowIso;
      item.what_changed = 'Closed — inactive';
      counts.closed++;
      changes.push({ id, change: 'closed' });
    } else {
      counts[change] = (counts[change] || 0) + 1;
      if (change !== 'unchanged') changes.push({ id, change });
    }
    states[id] = item;
  }
  return { states, changes, counts, dropped };
}

function planNewsSituations(stories, priorStates, storyMap, gdacsIso) {
  const latched = {};
  for (const st of Object.values(priorStates)) {
    if (st.source !== 'news' || !st.threadId) continue;
    for (const sid of st.storyIds || [st.storyId]) latched[sid] = st.threadId;
  }
  const groups = new Map();
  for (const st of stories) {
    if (st.axis === 'humanitarian' && (st.iso3 || []).some((c) => gdacsIso.has(c))) continue;
    const threadId = (storyMap[st.storyId] && storyMap[st.storyId].threadId) || latched[st.storyId] || null;
    const id = newsSituationId(st, threadId);
    if (!groups.has(id)) groups.set(id, { id, threadId, stories: [] });
    groups.get(id).stories.push(st);
  }
  const absorbed = [];
  for (const g of groups.values()) {
    g.aliases = g.stories.map((st) => `news#${st.storyId}`).filter((a) => a !== g.id);
    const oldPrev = g.aliases.filter((a) => priorStates[a]);
    g.prev = priorStates[g.id] || (oldPrev.length ? priorStates[oldPrev[0]] : null);
    absorbed.push(...oldPrev);
  }
  return { groups: [...groups.values()], absorbed };
}

function planNews(stories, priorStates, storyMap, gdacsIso, opts = {}) {
  const base = planNewsSituations(stories, priorStates, storyMap, gdacsIso);
  if (!opts.grouping) return { ...base, merges: [] };
  return planNewsGrouping(base.groups, priorStates, opts);
}

function summarize(state) {
  return {
    id: state.situationId, source: state.source, verb_label: state.verb_label,
    axis: state.axis, tier: state.tier, state: state.state,
    escalating: state.state === 'escalating',
    centroid: state.centroid, iso3_affected: state.iso3_affected, affected_names: state.affected_names || [], spread_arcs: state.spread_arcs || [],
    opened_at: state.opened_at, last_change_at: state.last_change_at, tier_changed_at: state.tier_changed_at || null,
    what_changed: state.what_changed, threadId: state.threadId || null,
    ...(state.leadThreadId ? { leadThreadId: state.leadThreadId } : {}),
    ...(state.source === 'gdacs' ? { listed: !(state.evidence && state.evidence.gdacs_listed === false) } : {}),
    ...(state.aliases && state.aliases.length ? { aliases: state.aliases } : {}),
    ...(state.threadIds && state.threadIds.length ? { threadIds: state.threadIds } : {}),
    ...(state.also_reported_as && state.also_reported_as.length ? { also_reported_as: state.also_reported_as } : {}),
  };
}

function situationHref(s) {
  const thread = s.leadThreadId || s.threadId;
  return thread ? storyHref(thread) : mapHref({ situation: s.id });
}

function rankKey(s) {
  return [TIER_RANK[s.tier] ?? 9, s.escalating ? 0 : 1, -(new Date(s.last_change_at || 0).getTime())];
}

function deriveRanked(summaries) {
  return summaries.filter((s) => s.state !== 'closed').sort((a, b) => {
    const ka = rankKey(a); const kb = rankKey(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
  }).map((s) => ({ id: s.id, title: s.verb_label, tier: s.tier, axis: s.axis, escalating: s.escalating, href: situationHref(s) }));
}

const TIER_WORD = { high: 'high-severity', elevated: 'elevated', moderate: 'moderate', low: 'low-level' };
const article = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');
function deriveLede(ranked, summaries) {
  const open = summaries.filter((s) => s.state !== 'closed');
  if (!open.length) return 'No critical situations are being tracked right now — the map is quiet.';
  const top = ranked[0];
  const tierWord = TIER_WORD[top.tier] || top.tier;
  const axisWord = top.axis || 'humanitarian';
  const escalating = open.filter((s) => s.escalating).length;
  if (open.length === 1) {
    return `${top.title} — ${article(tierWord)} ${tierWord} ${axisWord} alert${top.escalating ? ', escalating' : ''}. It is the only situation currently being tracked.`;
  }
  const tail = escalating ? ` ${escalating} of them ${escalating === 1 ? 'is' : 'are'} escalating.` : '';
  return `${open.length} situations are being tracked; the most severe is ${top.title} (${tierWord}).${tail}`;
}

function computeStale(sources, nowIso, thresholds = {}) {
  const now = new Date(nowIso).getTime();
  const gdacsMin = thresholds.gdacs ?? GDACS_STALE_MIN;
  const g = sources.gdacs ? (now - new Date(sources.gdacs).getTime()) / 60000 : Infinity;
  return g > gdacsMin;
}

function assembleWorld(states, nowIso, sources) {
  const all = Object.values(states).map(summarize);
  const open = all.filter((s) => s.state !== 'closed');
  const ranked = deriveRanked(all);
  return {
    schema: 1,
    generated_at: nowIso,
    next_expected_at: new Date(new Date(nowIso).getTime() + SWEEP_MIN * 60000).toISOString(),
    sources,
    stale: sources.newsDegraded === true || sources.gdacsDegraded === true || computeStale(sources, nowIso),
    situations: all,
    lede: deriveLede(ranked, all),
    systemic: [],
    ranked,
    _counts: { open: open.length, total: all.length },
  };
}

async function getJson(key) {
  try {
    const { GetObjectCommand } = require('@aws-sdk/client-s3');
    const r = await s3().send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
    return JSON.parse(await r.Body.transformToString());
  } catch (e) {
    if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404 || e.$metadata?.httpStatusCode === 403) return null;
    throw e;
  }
}
async function putJson(key, obj, cacheSeconds) {
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  await s3().send(new PutObjectCommand({
    Bucket: BUCKET, Key: key, Body: JSON.stringify(obj), ContentType: 'application/json',
    CacheControl: cacheSeconds ? `public, max-age=${cacheSeconds}` : undefined,
  }));
}
async function readObservations() {
  const snap = await getJson(`${INBOX_PREFIX}gdacs-latest.json`);
  const gdacsDegraded = !snap || snap.degraded === true || !Array.isArray(snap.events);
  const observations = gdacsDegraded ? [] : snap.events;
  const gdacsObservedAt = (snap && snap.observed_at) || null;
  return { observations, gdacsObservedAt, gdacsDegraded };
}

const STORY_MAP_MIN_OUTLETS = Number(process.env.STORY_MAP_MIN_OUTLETS) || 3;
const STORY_MAP_MIN_SEVERITY = Number(process.env.STORY_MAP_MIN_SEVERITY) || 4;
const STORY_MAP_CAP = Number(process.env.STORY_MAP_CAP) || 40;
const CORROBORATION_CAP = process.env.CORROBORATION_CAP !== 'false';
const RAISE_COOLDOWN_MIN = Number(process.env.RAISE_COOLDOWN_MIN) || 180;
async function readStories() {
  const idx = await getJson('stories/index.json');
  const age = idx && idx.updated_at ? (Date.now() - new Date(idx.updated_at).getTime()) / 60000 : Infinity;
  const newsDegraded = !idx || idx.degraded === true || idx.ok === false || idx.status === 'failed' || !(age <= NEWS_STALE_MIN);
  const stories = newsDegraded ? [] : (idx.stories || []);
  const eligible = stories
    .filter((s) => s.centroid && s.axis && (s.outlets >= STORY_MAP_MIN_OUTLETS || s.max_severity >= STORY_MAP_MIN_SEVERITY))
    .slice(0, STORY_MAP_CAP);
  return { stories: eligible, storiesAt: (idx && idx.updated_at) || null, newsDegraded };
}

async function readStoryMap() {
  const m = await getJson('threads/story-map.json');
  return (m && m.pairs) || {};
}

async function loadPriorStates() {
  const index = await getJson(P.index);
  const ids = (index && index.ids) || [];
  const states = {};
  await Promise.all(ids.map(async (id) => {
    const st = await getJson(`${P.state}/${stateKey(id)}.json`);
    if (st) states[id] = st;
  }));
  return states;
}

async function putMetric(name, value) {
  try {
    const { PutMetricDataCommand } = require('@aws-sdk/client-cloudwatch');
    await cw().send(new PutMetricDataCommand({ Namespace: METRIC_NS, MetricData: [{ MetricName: name, Value: value, Unit: 'Count', Dimensions: [{ Name: 'Mode', Value: DRY_RUN ? 'shadow' : 'live' }] }] }));
  } catch (e) { console.warn('[tracker] metric failed', name, e.message); }
}

exports.handler = async () => {
  const now = new Date().toISOString();
  const ttl = Math.floor(Date.now() / 1000) + SITUATION_TTL_DAYS * 86400;

  const [{ observations, gdacsObservedAt, gdacsDegraded }, { stories, storiesAt, newsDegraded }, priorStates, storyMap] = await Promise.all([readObservations(), readStories(), loadPriorStates(), readStoryMap()]);

  const gdacsIso = new Set();
  for (const o of observations) for (const c of o.iso3_affected || []) gdacsIso.add(c);
  if (gdacsDegraded) for (const st of Object.values(priorStates)) if (st.source === 'gdacs' && st.state !== 'closed') for (const c of st.iso3_affected || []) gdacsIso.add(c);
  const storyOpts = { corroborationCap: CORROBORATION_CAP, raiseCooldownMin: RAISE_COOLDOWN_MIN };
  const { groups, absorbed, merges } = planNews(stories, priorStates, storyMap, gdacsIso, { grouping: NEWS_GROUPING, titleSim: NEWS_GROUPING_TITLE_SIM, now });
  const extraBuilt = {};
  for (const g of groups) {
    extraBuilt[g.id] = buildStorySituation(g.prev, mergeStories(g.stories), now, ttl, { ...storyOpts, threadId: g.threadId, leadThreadId: g.leadThreadId, situationId: g.id, aliases: g.aliases, grouping: g.grouping });
  }
  const foldPrior = { ...priorStates };
  for (const id of absorbed) delete foldPrior[id];

  const { states, changes, counts, dropped } = foldSweep(foldPrior, observations, now, ttl, { extraBuilt, newsDegraded, gdacsDegraded });
  dropped.push(...absorbed);

  const openIds = Object.keys(states);
  const summaries = Object.values(states).map(summarize);
  await Promise.all(Object.entries(states).map(([id, st]) => putJson(`${P.state}/${stateKey(id)}.json`, st)));
  await putJson(P.index, { updated_at: now, ids: openIds, situations: summaries });

  for (const id of dropped) {
    const prev = priorStates[id];
    if (!prev) continue;
    try {
      await putJson(`${P.archive}/${stateKey(id)}.json`, { ...prev, archived_at: now });
      const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
      await s3().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: `${P.state}/${stateKey(id)}.json` }));
    } catch (e) { console.warn('[tracker] archive failed', id, e.message); }
  }

  const world = assembleWorld(states, now, { gdacs: gdacsObservedAt, news: storiesAt, newsDegraded, gdacsDegraded });
  const memberWorld = { ...world, _member: true };
  await putJson(P.world, world, 60);
  await putJson(P.worldMember, memberWorld, 0);
  const hk = now.slice(0, 13).replace(/[:T-]/g, '/');
  await putJson(`${P.worldSnap}/${hk}/${now.slice(11, 16).replace(':', '')}.json`, world);
  await putJson(`${P.history}/${hk}/${now.slice(11, 16).replace(':', '')}.json`, { updated_at: now, situations: summaries });

  const newMerges = merges.filter((m) => m.isNew);
  if (NEWS_GROUPING && newMerges.length) {
    console.log(`[tracker] merges ${JSON.stringify(newMerges)}`);
    try { await putJson(`${DRY_RUN ? 'shadow/' : ''}situations/merges/${hk}/${now.slice(11, 16).replace(':', '')}.json`, { at: now, merges: newMerges }); } catch (e) { console.warn('[tracker] merge list write failed', e.message); }
  }

  const openCount = summaries.filter((s) => s.state !== 'closed').length;
  await Promise.all([
    putMetric('SituationsOpen', openCount), putMetric('ChecksRun', 1), putMetric('Changes', changes.length),
    putMetric('Opened', counts.opened || 0), putMetric('Raised', counts.raised || 0), putMetric('Spread', counts.spread || 0),
    putMetric('Cooled', counts.cooled || 0), putMetric('Closed', counts.closed || 0),
    putMetric('Observations', observations.length), putMetric('Stale', world.stale ? 1 : 0), putMetric('LLMCallsToday', 0),
  ]);
  const result = { ok: true, mode: DRY_RUN ? 'shadow' : 'live', grouping: NEWS_GROUPING, merges: newMerges.length, observations: observations.length, open: openCount, counts, changes: changes.length, stale: world.stale, newsDegraded, gdacsDegraded };
  console.log(`[tracker] ${JSON.stringify(result)}`);
  return result;
};

exports._internal = { foldSweep, assembleWorld, deriveLede, computeStale, summarize, situationHref, planNewsSituations, planNews, readStories };
