'use strict';

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { scoreStory, effectiveThreshold, SIGNIFICANCE_THRESHOLD, regionRiskScore } = require('./significance');
const { renderAlert } = require('./render');
const NR = require('./_shared/noteReads');
const { usableCountryRecord } = require('./_shared/placeFilter');
const { storyHref, absoluteUrl } = require('./_shared/links');
const { sendEmail } = require('./sendEmail');
const { readMode, readBy, SAME, lazyRecordReads } = require('./_shared/recordReads');

const REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-northeast-1';
const TOPICS_TABLE = process.env.TOPICS_DDB_TABLE;
const SUMM_TABLE = process.env.SUMMARIZE_PREDICT_TABLE;
const ALERTS_TABLE = process.env.BREAKING_ALERTS_TABLE || 'GlobalPerspectiveBreakingAlerts';
const SITE_URL = process.env.SITE_URL;

const DRY_RUN = process.env.DRY_RUN !== 'false';
const ALERT_EMAIL_TO = process.env.ALERT_EMAIL_TO || 'benlai310@gmail.com';
const ALERT_EMAIL_FROM = process.env.ALERT_EMAIL_FROM || 'onboarding@resend.dev';
const THRESHOLD = Number(process.env.SIGNIFICANCE_THRESHOLD) || SIGNIFICANCE_THRESHOLD;
const DEDUPE_DAYS = Number(process.env.DEDUPE_DAYS) || 5;
const DEDUPE_TTL_DAYS = Number(process.env.DEDUPE_TTL_DAYS) || 14;
const DAY_MS = 86400000;

const RECORD_READS = readMode();
const records = lazyRecordReads();

let _ddb = null;
function ddb() {
  if (!_ddb) {
    _ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), {
      marshallOptions: { removeUndefinedValues: true },
    });
  }
  return _ddb;
}

async function loadLatestTopics() {
  const Item = await readBy({
    mode: RECORD_READS, label: 'breaking latest', same: SAME.latest,
    ddb: async () => (await ddb().send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id: 'latest' } }))).Item,
    record: () => records.latestItem(),
  });
  const topics = Item?.topics;
  return Array.isArray(topics) ? topics : [];
}

async function getRecord(pk, sk) {
  try {
    return (await ddb().send(new GetCommand({ TableName: SUMM_TABLE, Key: { PK: pk, SK: sk } }))).Item || null;
  } catch (err) {
    console.warn(`getRecord ${pk}/${sk} failed (non-fatal): ${err.message}`);
    return null;
  }
}

const src = NR.lambdaSource();
const rows = NR.rowReaders(src, (pk, sk) => getRecord(pk, sk));
const readRow = (read) => async (key) => { try { return await read(key); } catch (err) { console.warn(`row ${key} failed (non-fatal): ${err.message}`); return null; } };
const countryRow = readRow(rows.country);
const threadRow = readRow(rows.thread);

async function getAlertRecord(threadId) {
  try {
    const out = await ddb().send(new GetCommand({ TableName: ALERTS_TABLE, Key: { alertKey: threadId } }));
    return out.Item || null;
  } catch (err) {
    console.warn(`getAlertRecord ${threadId} failed (non-fatal): ${err.message}`);
    return null;
  }
}

function groupByThread(topics) {
  const byThread = new Map();
  for (const t of topics) {
    const tid = t.threadId || t.topicId || t.id;
    if (!tid) continue;
    if (!byThread.has(tid)) {
      byThread.set(tid, { threadId: tid, topics: [], regions: new Set(), category: t.category || null });
    }
    const g = byThread.get(tid);
    g.topics.push(t);
    for (const r of t.regions || []) g.regions.add(r);
  }
  return [...byThread.values()].map((g) => ({
    threadId: g.threadId,
    topics: g.topics,
    category: g.category,
    regions: [...g.regions],
    topicCount: g.topics.length,
    sourceCount: g.topics.reduce((n, t) => n + (Array.isArray(t.sources) ? t.sources.length : 0), 0),
    leadTopic: g.topics.slice().sort(
      (a, b) => (b.sources?.length || 0) - (a.sources?.length || 0)
    )[0],
  }));
}

async function maxRegionRisk(regions, category) {
  let max = 0;
  for (const r of regions) {
    const rec = await countryRow(r);
    if (!usableCountryRecord(r, rec)) continue;
    const score = regionRiskScore(rec, category);
    if (Number.isFinite(score) && score > max) max = score;
  }
  return max;
}

function recentlyAlerted(rec, now) {
  if (!rec || !rec.alertedAt) return false;
  const ts = Date.parse(rec.alertedAt);
  return Number.isFinite(ts) && now - ts < DEDUPE_DAYS * DAY_MS;
}

function distinctOutlets(sources) {
  const set = new Set();
  for (const s of sources || []) {
    const name = (s && (s.source || s.url)) ? String(s.source || s.url).trim().toLowerCase() : '';
    if (name) set.add(name);
  }
  return set.size;
}

async function assembleStory(group, scored) {
  const lead = group.leadTopic || {};
  const leadId = lead.topicId || lead.id;
  const realThreadId = lead.threadId || null;
  const threadAnalysis = realThreadId
    ? await threadRow(realThreadId)
    : null;
  const summaryRec = await getRecord(`TOPIC#${leadId}`, 'SUMMARY');
  const predictionRec = await getRecord(`TOPIC#${leadId}`, 'PREDICTION');
  const traceRec = await getRecord(`TOPIC#${leadId}`, 'TRACE_CAUSE');
  const summaryText = summaryRec?.contentFormat === 'json' ? '' : summaryRec?.content || '';
  const predictionText = predictionRec?.contentFormat === 'json' ? '' : predictionRec?.content || '';

  let traceCause = null;
  if (traceRec?.content) {
    try {
      const parsed = JSON.parse(traceRec.content);
      if (parsed && typeof parsed === 'object') traceCause = parsed;
    } catch { /* unparseable → omit the section */ }
  }

  const sources = (lead.sources || []).map((s) => ({ title: s.title, url: s.url }));
  const hasArc = !!threadAnalysis;
  return {
    title: threadAnalysis?.threadTitle || lead.title || 'Developing story',
    category: group.category,
    regions: group.regions,
    leadTopicId: leadId,
    threadId: realThreadId,
    hasArc,
    threadUrl: hasArc ? absoluteUrl(storyHref(realThreadId), SITE_URL) : null,
    summary: summaryText,
    prediction: predictionText,
    traceCause,
    sources,
    outletCount: distinctOutlets(lead.sources),
    sourceCount: group.sourceCount,
    reasons: scored.reasons,
  };
}

async function verifyStory() {
  return { status: 'pending', note: 'LLM verify not yet wired (Phase 3)' };
}

async function writeProposal(group, scored, story, verify, email) {
  const now = new Date();
  const item = {
    alertKey: group.threadId,
    status: 'proposed',
    score: scored.score,
    reasons: scored.reasons,
    title: story.title,
    category: story.category || null,
    regions: story.regions || [],
    leadTopicId: story.leadTopicId || null,
    threadId: story.threadId || null,
    hasArc: !!story.hasArc,
    outletCount: story.outletCount || 0,
    sourceCount: story.sourceCount || 0,
    story: {
      summary: story.summary || '',
      prediction: story.prediction || '',
      traceCause: story.traceCause || null,
      sources: story.sources || [],
    },
    cycle: now.toISOString(),
    alertedAt: now.toISOString(),
    sent: false,
    dryRun: DRY_RUN,
    draft: email,
    verify,
    ttl: Math.floor((now.getTime() + DEDUPE_TTL_DAYS * DAY_MS) / 1000),
  };
  try {
    await ddb().send(new PutCommand({ TableName: ALERTS_TABLE, Item: item }));
  } catch (err) {
    console.error('[pipeline-status] ' + JSON.stringify({ status: 'failed', reason: 'proposal-write-failed', threadId: group.threadId, error: err.message }));
    err.rethrow = true;
    throw err;
  }
  return item;
}

async function markSent(threadId) {
  try {
    await ddb().send(new UpdateCommand({
      TableName: ALERTS_TABLE,
      Key: { alertKey: threadId },
      UpdateExpression: 'SET #s = :sent, sent = :true, sentAt = :now',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':sent': 'sent', ':true': true, ':now': new Date().toISOString() },
    }));
  } catch (err) {
    console.warn(`markSent failed for ${threadId} (non-fatal): ${err.message}`);
  }
}

function operatorCopy(email, threadId) {
  const cmd = 'node backend/distribution/cli/breaking/review.js';
  const text = `NOT PUBLIC YET. This alert is hidden from readers until you confirm it.\nTo confirm or reject: ${cmd}   (add --list to just list; alert id ${threadId})\n\n`;
  const html = `<div style="font:14px/1.4 Arial,sans-serif;background:#fff4d6;color:#5a3d00;padding:10px 14px;border-bottom:2px solid #e0a800;"><strong>NOT PUBLIC YET.</strong> This alert is hidden from readers until you confirm it.<br>To confirm or reject: <code>${cmd}</code> (add <code>--list</code> to just list; alert id ${String(threadId).replace(/[<>&"]/g, '')})</div>`;
  return {
    subject: `[Unconfirmed] ${email.subject}`.slice(0, 150),
    text: text + email.text,
    html: email.html.replace(/(<body[^>]*>)/, `$1${html}`),
  };
}

async function run() {
  const now = Date.now();
  const topics = await loadLatestTopics();
  const groups = groupByThread(topics);
  console.log(`[breaking] ${topics.length} topics → ${groups.length} stories; threshold=${THRESHOLD}; DRY_RUN=${DRY_RUN}`);

  const candidates = [];
  for (const g of groups) {
    const riskScore = await maxRegionRisk(g.regions, g.category);
    const ta = await threadRow(g.threadId);
    const priorSize = Number(ta?.entryCount) || 0;
    const velocity = priorSize > 0 ? Math.max(0, g.topicCount - priorSize) : g.topicCount;
    const isContinuation = priorSize > 0 || !!(g.leadTopic && g.leadTopic.continues_topic);
    const scored = scoreStory({
      sourceCount: g.sourceCount,
      topicCount: g.topicCount,
      riskScore,
      velocity,
    });
    if (scored.score >= effectiveThreshold(THRESHOLD, isContinuation)) {
      candidates.push({ group: g, scored, isContinuation });
    }
  }

  candidates.sort((a, b) => b.scored.score - a.scored.score);
  console.log(`[breaking] ${candidates.length} stories cleared the significance threshold`);
  if (!candidates.length) {
    console.log('[breaking] nothing significant this cycle — sending nothing (correct).');
    return { ok: true, proposed: 0, reason: 'no_candidate' };
  }

  let chosen = null;
  for (const c of candidates) {
    const existing = await getAlertRecord(c.group.threadId);
    if (recentlyAlerted(existing, now)) {
      console.log(`[breaking] skip "${c.group.threadId}" — already alerted within ${DEDUPE_DAYS}d`);
      continue;
    }
    chosen = c;
    break;
  }
  if (!chosen) {
    console.log('[breaking] all candidates already alerted — nothing new to propose.');
    return { ok: true, proposed: 0, reason: 'all_deduped' };
  }

  const story = await assembleStory(chosen.group, chosen.scored);
  const email = renderAlert(story);
  const verify = await verifyStory(story);
  await writeProposal(chosen.group, chosen.scored, story, verify, email);

  console.log('──────── BREAKING ALERT PROPOSED ────────');
  console.log(`thread:   ${chosen.group.threadId}`);
  console.log(`score:    ${chosen.scored.score}  (reasons: ${chosen.scored.reasons.join('; ') || 'n/a'})`);
  console.log(`verify:   ${verify.status} — ${verify.note || ''}`);
  console.log(`subject:  ${email.subject}`);
  console.log('---- body ----');
  console.log(email.text);
  console.log('─────────────────────────────────────────');
  if (DRY_RUN) {
    console.log('[breaking] DRY_RUN: proposal written; NO email sent.');
    return { ok: true, proposed: 1, sent: false, threadId: chosen.group.threadId, score: chosen.scored.score, dryRun: true };
  }

  if (!process.env.RESEND_API_KEY) {
    console.warn('[breaking] DRY_RUN off but RESEND_API_KEY unset — wrote proposal, sent nothing.');
    return { ok: true, proposed: 1, sent: false, threadId: chosen.group.threadId, reason: 'no_key' };
  }
  try {
    const r = await sendEmail({
      from: ALERT_EMAIL_FROM, to: ALERT_EMAIL_TO,
      ...operatorCopy(email, chosen.group.threadId),
    });
    await markSent(chosen.group.threadId);
    console.log(`[breaking] SENT → ${ALERT_EMAIL_TO} (id: ${r.id || 'n/a'})`);
    return { ok: true, proposed: 1, sent: true, to: ALERT_EMAIL_TO, threadId: chosen.group.threadId, score: chosen.scored.score };
  } catch (err) {
    console.error(`[breaking] send failed (proposal kept): ${err.message}`);
    return { ok: true, proposed: 1, sent: false, threadId: chosen.group.threadId, error: err.message };
  }
}

exports.handler = async () => {
  src.reset();
  try {
    return await run();
  } catch (err) {
    console.error('[breaking] run failed', err);
    if (err.rethrow) throw err;
    return { ok: false, error: err.message };
  }
};

if (require.main === module) {
  run().then((r) => console.log('[breaking] done', JSON.stringify(r))).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
module.exports.maxRegionRisk = maxRegionRisk;
module.exports.loadLatestTopics = loadLatestTopics;
module.exports.getRecord = getRecord;
module.exports.operatorCopy = operatorCopy;
