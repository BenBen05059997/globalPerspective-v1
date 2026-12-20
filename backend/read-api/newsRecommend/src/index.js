'use strict';

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, QueryCommand, UpdateCommand, ScanCommand } = require('@aws-sdk/lib-dynamodb');
const { buildInterestProfile, isColdStart, rankRecommendations } = require('./scoring');
const { storyHref, mapHref, absoluteUrl } = require('./_shared/links');
const { makeFirebaseVerifier } = require('./_shared/firebaseAuth');
const { httpReply } = require('./_shared/httpReply');
const { readMode, readBy, SAME, lazyRecordReads } = require('./_shared/recordReads');

const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-northeast-1';
const TOPICS_TABLE = process.env.TOPICS_DDB_TABLE;
const SAVED_ITEMS_TABLE = process.env.SAVED_ITEMS_TABLE;
const USER_PREFS_TABLE = process.env.USER_PREFS_TABLE;
const BREAKING_ALERTS_TABLE = process.env.BREAKING_ALERTS_TABLE || 'GlobalPerspectiveBreakingAlerts';
const USERS_DDB_TABLE = process.env.USERS_DDB_TABLE || 'GlobalPerspectiveUserTable';
const SITE_URL = process.env.SITE_URL;
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID;

const RECORD_READS = readMode();
const records = lazyRecordReads();

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 24;

let _ddb = null;
function ddb() {
  if (!_ddb) {
    _ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }
  return _ddb;
}

const verifyFirebaseToken = makeFirebaseVerifier({ projectId: FIREBASE_PROJECT_ID, logLabel: 'verifyFirebaseToken failed' });

async function loadTopics() {
  const Item = await readBy({
    mode: RECORD_READS, label: 'recommend latest', same: SAME.latest,
    ddb: async () => (await ddb().send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id: 'latest' } }))).Item,
    record: () => records.latestItem(),
  });
  const topics = Item?.topics;
  return Array.isArray(topics) ? topics : [];
}

async function loadSavedItems(uid) {
  const out = await ddb().send(new QueryCommand({
    TableName: SAVED_ITEMS_TABLE,
    KeyConditionExpression: 'uid = :u',
    ExpressionAttributeValues: { ':u': uid },
  }));
  return out.Items || [];
}

function buildThreadTagIndex(topics) {
  const idx = {};
  for (const t of topics) {
    if (t.threadId && !idx[t.threadId]) idx[t.threadId] = { category: t.category, regions: t.regions || [] };
  }
  return idx;
}

async function cacheProfile(uid, email, profile) {
  if (!USER_PREFS_TABLE) return;
  try {
    await ddb().send(new UpdateCommand({
      TableName: USER_PREFS_TABLE,
      Key: { uid },
      UpdateExpression: 'SET interestProfile = :p, updatedAt = :now' + (email ? ', email = if_not_exists(email, :e)' : ''),
      ExpressionAttributeValues: {
        ':p': profile,
        ':now': new Date().toISOString(),
        ...(email ? { ':e': email } : {}),
      },
    }));
  } catch (err) {
    console.warn('cacheProfile failed (non-fatal)', err.message);
  }
}

function trim(topic, score, personalized) {
  return {
    topicId: topic.topicId || topic.id,
    threadId: topic.threadId || null,
    title: topic.title || '',
    category: topic.category || null,
    regions: topic.regions || [],
    sourceCount: Array.isArray(topic.sources) ? topic.sources.length : (topic.sourceCount || 0),
    score: Math.round(score * 1000) / 1000,
    personalized,
  };
}

async function recommend({ uid, email, limit }) {
  const lim = Math.min(MAX_LIMIT, Math.max(1, Number(limit) || DEFAULT_LIMIT));
  const topics = await loadTopics();

  let profile = { categories: {}, countries: {}, threads: [] };
  if (uid) {
    const saved = await loadSavedItems(uid);
    profile = buildInterestProfile(saved, buildThreadTagIndex(topics));
    cacheProfile(uid, email, profile);
  }

  const ranked = rankRecommendations(topics, profile, { limit: lim });
  return {
    ok: true,
    personalized: !isColdStart(profile),
    count: ranked.length,
    items: ranked.map((r) => trim(r.topic, r.score, r.personalized)),
  };
}

const DEFAULT_PREFS = Object.freeze({ breakingOptIn: false, digestOptIn: false, digestCadence: 'weekly', driftOptIn: false, followedCountries: [] });

async function getTier(uid) {
  if (!uid || !USERS_DDB_TABLE) return 'free';
  try {
    const { Item } = await ddb().send(new GetCommand({
      TableName: USERS_DDB_TABLE, Key: { uid }, ProjectionExpression: 'tier',
    }));
    return Item && Item.tier === 'member' ? 'member' : 'free';
  } catch (err) { console.warn('getTier failed (defaulting free):', err.message); return 'free'; }
}

async function getPrefs(uid) {
  if (!USER_PREFS_TABLE) return { ...DEFAULT_PREFS };
  const out = await ddb().send(new GetCommand({ TableName: USER_PREFS_TABLE, Key: { uid } }));
  const it = out.Item || {};
  return {
    breakingOptIn: !!it.breakingOptIn,
    digestOptIn: !!it.digestOptIn,
    digestCadence: it.digestCadence === 'daily' ? 'daily' : 'weekly',
    driftOptIn: !!it.driftOptIn,
    followedCountries: it.followedCountries ? Array.from(it.followedCountries).sort() : [],
  };
}

async function setPrefs(uid, email, patch = {}) {
  if (!USER_PREFS_TABLE) throw new Error('USER_PREFS_TABLE not configured');
  const sets = ['updatedAt = :now'];
  const vals = { ':now': new Date().toISOString() };

  if (typeof patch.breakingOptIn === 'boolean') { sets.push('breakingOptIn = :b'); vals[':b'] = patch.breakingOptIn; }
  if (typeof patch.digestOptIn === 'boolean') { sets.push('digestOptIn = :d'); vals[':d'] = patch.digestOptIn; }
  if (typeof patch.driftOptIn === 'boolean') { sets.push('driftOptIn = :dr'); vals[':dr'] = patch.driftOptIn; }
  if (patch.digestCadence === 'daily' || patch.digestCadence === 'weekly') { sets.push('digestCadence = :c'); vals[':c'] = patch.digestCadence; }
  if (email) { sets.push('email = if_not_exists(email, :e)'); vals[':e'] = email; }

  if (patch.breakingOptIn === true || patch.digestOptIn === true || patch.driftOptIn === true) {
    sets.push('consentAt = if_not_exists(consentAt, :now)');
    sets.push('unsubToken = if_not_exists(unsubToken, :tok)');
    vals[':tok'] = require('crypto').randomUUID();
  }

  await ddb().send(new UpdateCommand({
    TableName: USER_PREFS_TABLE,
    Key: { uid },
    UpdateExpression: 'SET ' + sets.join(', '),
    ExpressionAttributeValues: vals,
  }));
  return getPrefs(uid);
}

async function followCountry(uid, email, country, follow) {
  if (!USER_PREFS_TABLE) throw new Error('USER_PREFS_TABLE not configured');
  const name = String(country || '').trim();
  if (!name) throw new Error('country required');
  const vals = { ':now': new Date().toISOString(), ':c': new Set([name]) };
  if (follow) {
    const sets = [
      'updatedAt = :now',
      'driftOptIn = if_not_exists(driftOptIn, :true)',
      'consentAt = if_not_exists(consentAt, :now)',
      'unsubToken = if_not_exists(unsubToken, :tok)',
    ];
    vals[':true'] = true;
    vals[':tok'] = require('crypto').randomUUID();
    if (email) { sets.push('email = if_not_exists(email, :e)'); vals[':e'] = email; }
    await ddb().send(new UpdateCommand({
      TableName: USER_PREFS_TABLE, Key: { uid },
      UpdateExpression: `ADD followedCountries :c SET ${sets.join(', ')}`,
      ExpressionAttributeValues: vals,
    }));
  } else {
    await ddb().send(new UpdateCommand({
      TableName: USER_PREFS_TABLE, Key: { uid },
      UpdateExpression: 'DELETE followedCountries :c SET updatedAt = :now',
      ExpressionAttributeValues: { ':now': vals[':now'], ':c': vals[':c'] },
    }));
  }
  return getPrefs(uid);
}

function alertStoryUrl(it) {
  return it.hasArc && it.threadId ? absoluteUrl(storyHref(it.threadId), SITE_URL) : null;
}

async function listAlerts() {
  try {
    const out = await ddb().send(new ScanCommand({
      TableName: BREAKING_ALERTS_TABLE,
      FilterExpression: '#s = :confirmed',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':confirmed': 'confirmed' },
    }));
    return (out.Items || [])
      .map((it) => ({
        id: it.alertKey,
        threadId: it.alertKey,
        title: it.title || 'Breaking story',
        url: alertStoryUrl(it) || absoluteUrl(mapHref(), SITE_URL),
        category: it.category || null,
        regions: Array.isArray(it.regions) ? it.regions : [],
        reasons: Array.isArray(it.reasons) ? it.reasons : [],
        economic: it.story?.economic || null,
        outletCount: Number(it.outletCount) || 0,
        sourceCount: Number(it.sourceCount) || 0,
        at: it.confirmedAt || it.alertedAt || it.cycle || null,
      }))
      .filter((a) => a.at)
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, 30);
  } catch (err) {
    console.warn('listAlerts failed (returning empty):', err.message);
    return [];
  }
}

async function getAlert(alertKey) {
  if (!alertKey) return null;
  try {
    const out = await ddb().send(new GetCommand({
      TableName: BREAKING_ALERTS_TABLE,
      Key: { alertKey },
    }));
    const it = out.Item;
    if (!it || it.status !== 'confirmed') return null;
    return {
      id: it.alertKey,
      title: it.title || 'Breaking story',
      category: it.category || null,
      regions: Array.isArray(it.regions) ? it.regions : [],
      reasons: Array.isArray(it.reasons) ? it.reasons : [],
      editorNote: it.editorNote || null,
      hasArc: !!it.hasArc,
      threadId: it.threadId || null,
      threadUrl: alertStoryUrl(it),
      outletCount: Number(it.outletCount) || 0,
      sourceCount: Number(it.sourceCount) || 0,
      story: it.story || null,
      fallbackText: it.story ? null : (it.draft?.text || null),
      at: it.confirmedAt || it.alertedAt || it.cycle || null,
    };
  } catch (err) {
    console.warn('getAlert failed (returning null):', err.message);
    return null;
  }
}

function htmlPage(title, msg) {
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
    body: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>`
      + `<body style="font-family:-apple-system,Helvetica,Arial,sans-serif;max-width:520px;margin:12vh auto;padding:0 24px;color:#1a1a1a;text-align:center;">`
      + `<h1 style="font:600 22px/1.3 Georgia,serif;">${title}</h1>`
      + `<p style="color:#555;line-height:1.6;">${msg}</p>`
      + `<p><a href="${absoluteUrl(mapHref(), SITE_URL)}" style="color:#3b82f6;text-decoration:none;">← Global Perspectives</a></p></body></html>`,
  };
}

async function handleUnsubscribe(uid, token, kind = 'all') {
  if (!uid || !token) return htmlPage('Invalid link', 'This unsubscribe link is missing its parameters.');
  const out = await ddb().send(new GetCommand({ TableName: USER_PREFS_TABLE, Key: { uid } }));
  const user = out.Item;
  if (!user || user.unsubToken !== token) {
    return htmlPage('Link not recognized', "This unsubscribe link is no longer valid. If you keep receiving emails, just reply and we'll remove you.");
  }
  const patch = {};
  if (kind === 'digest' || kind === 'all') patch.digestOptIn = false;
  if (kind === 'breaking' || kind === 'all') patch.breakingOptIn = false;
  if (kind === 'drift' || kind === 'all') patch.driftOptIn = false;
  if (!Object.keys(patch).length) patch.digestOptIn = false;
  const names = {}; const vals = { ':now': new Date().toISOString() }; const sets = [];
  Object.keys(patch).forEach((k, i) => { names[`#k${i}`] = k; vals[`:v${i}`] = patch[k]; sets.push(`#k${i} = :v${i}`); });
  await ddb().send(new UpdateCommand({
    TableName: USER_PREFS_TABLE,
    Key: { uid: user.uid },
    UpdateExpression: `SET ${sets.join(', ')}, unsubbedAt = :now`,
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: vals,
  }));
  const what = kind === 'all' ? 'all emails' : kind === 'breaking' ? 'breaking alerts' : kind === 'drift' ? 'country change-alerts' : 'the weekly brief';
  return htmlPage('Unsubscribed', `You've been unsubscribed from ${what}. Your other preferences are unchanged.`);
}

exports.handler = async (event = {}) => {
  const isHttp = typeof event.body === 'string' || event.requestContext || event.headers;
  if (!isHttp) {
    return recommend({ uid: event.uid, email: event.email, limit: event.limit });
  }

  let body = {};
  try { body = event.body ? JSON.parse(event.body) : {}; } catch { /* tolerate empty */ }

  const headers = event.headers || {};
  const authHeader = headers.authorization || headers.Authorization;
  let uid = null;
  let email = null;
  if (authHeader) {
    const claims = await verifyFirebaseToken(authHeader);
    if (claims) { uid = claims.user_id || claims.sub; email = claims.email || null; }
  }

  const qs = event.queryStringParameters || {};
  const action = qs.action || body.action || 'recommend';

  if (action === 'unsubscribe') {
    const p = body.payload || {};
    const unsubUid = qs.uid || p.uid || body.uid;
    const token = qs.token || p.token || body.token;
    const kind = qs.kind || p.kind || 'all';
    return handleUnsubscribe(unsubUid, token, kind);
  }

  if (action === 'list_alerts') {
    return httpReply(200, { ok: true, alerts: await listAlerts() });
  }

  if (action === 'get_alert') {
    const alert = await getAlert((body.payload && body.payload.id) || body.id);
    return httpReply(200, { ok: true, alert });
  }

  if (action === 'get_prefs' || action === 'set_prefs') {
    if (!uid) return httpReply(401, { ok: false, error: 'sign_in_required' });
    try {
      const prefs = action === 'get_prefs'
        ? await getPrefs(uid)
        : await setPrefs(uid, email, body.payload || {});
      return httpReply(200, { ok: true, prefs });
    } catch (err) {
      console.error('prefs error', err);
      return httpReply(500, { ok: false, error: 'internal_error' });
    }
  }

  if (action === 'follow_country' || action === 'unfollow_country') {
    if (!uid) return httpReply(401, { ok: false, error: 'sign_in_required' });
    if ((await getTier(uid)) !== 'member') return httpReply(403, { ok: false, error: 'members_only' });
    try {
      const country = (body.payload && body.payload.country) || body.country;
      const prefs = await followCountry(uid, email, country, action === 'follow_country');
      return httpReply(200, { ok: true, prefs });
    } catch (err) {
      console.error('follow error', err);
      return httpReply(500, { ok: false, error: 'internal_error' });
    }
  }

  try {
    const result = await recommend({ uid, email, limit: body.limit });
    return httpReply(200, result);
  } catch (err) {
    console.error('recommend error', err);
    return httpReply(500, { ok: false, error: 'internal_error' });
  }
};
module.exports.listAlerts = listAlerts;
module.exports.loadTopics = loadTopics;
module.exports.getAlert = getAlert;
