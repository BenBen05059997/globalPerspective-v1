'use strict';

const lib = require('./lib');
const { chat } = require('./_shared/llm');
const threading = require('./threading');
const { buildTopic, buildStableTopicId, buildArchiveEntry: buildEntry, textPrompt, storyDefaults, storyChatOptions, storyAnswer, finishText, buildCacheItem } = require('./story-text');
const draw = require('./forecast-draw');
const { staleReason, staleProcessedRun } = require('./run-guard');
const { slugify } = threading;
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  ScanCommand,
  BatchWriteCommand,
  BatchGetCommand,
  QueryCommand,
  UpdateCommand,
} = require('@aws-sdk/lib-dynamodb');

const REGION = process.env.AWS_REGION || 'ap-northeast-1';
const PREDICTION_MODEL = process.env.PREDICTION_MODEL || '';
const GROK_MODEL = process.env.GROK_MODEL || 'deepseek-flash';
const { maxTokens: DEFAULT_MAX_TOKENS, temperature: DEFAULT_TEMPERATURE, topP: DEFAULT_TOP_P } = storyDefaults(process.env);
const PREDICTION_MAX_TOKENS = parseInt(process.env.PREDICTION_MAX_TOKENS || '2500', 10);

const TOPICS_TABLE = process.env.TOPICS_DDB_TABLE;
const STAGING_ITEM_ID = 'staging';
const ACTIVE_ITEM_ID = 'latest';

const SUMMARY_TABLE = process.env.SUMMARIZE_PREDICT_TABLE;
const PK_PREFIX = process.env.SUMMARY_PREDICT_PK_PREFIX || 'TOPIC#';
const SUMMARY_SK = process.env.SUMMARY_SORT_KEY || 'SUMMARY';
const PREDICTION_SK = process.env.PREDICTION_SORT_KEY || 'PREDICTION';
const SUMMARY_TTL_SECONDS = parseInt(process.env.SUMMARY_PREDICT_TTL_SECONDS || '259200', 10);
const PREDICTION_TTL_SECONDS = parseInt(process.env.PREDICTION_TTL_SECONDS || '259200', 10);
const PREDICTION_LOG_TABLE = process.env.PREDICTION_LOG_TABLE || 'GlobalPerspectivePredictionLog';
const FACTS_PK_PREFIX = 'FACTS#';
const FACTS_SK = 'COUNTRY_FACTS';
const ARC_DIGEST_MAX = parseInt(process.env.ARC_DIGEST_MAX || '12', 10);
const CACHE_CLEANUP_ENABLED = String(process.env.CACHE_CLEANUP_ENABLED || 'true').toLowerCase() !== 'false';
const { mergeArchiveDay, inboxLines } = require('./_shared/entriesInbox');
const forecastsInbox = require('./_shared/forecastsInbox');
const ARCHIVE_ITEM_ID = 'today-archive';
const ARCHIVE_TTL_HOURS = 24;
const DAILY_ARCHIVE_TTL_DAYS = 90;
const DAILY_ARCHIVE_MAX_SOURCES = 10;

const ddbClient = new DynamoDBClient({ region: REGION });
const ddb = DynamoDBDocumentClient.from(ddbClient, { marshallOptions: { removeUndefinedValues: true } });

const buildArchiveEntry = (topic, ai, generationId, sourceCap, threadId) => buildEntry(topic, ai, generationId, sourceCap, threadId, new Date().toISOString());

const LLM_CONCURRENCY = parseInt(process.env.LLM_CONCURRENCY || '4', 10);

const { buildStoryMap } = require('./matcher');
const WORLD_BUCKET = process.env.WORLD_BUCKET || 'globalperspective-world-280362093938';
const NOTES_PREFIX = process.env.NOTES_PREFIX || 'record/shadow/';
const ENTRIES_INBOX_PREFIX = process.env.ENTRIES_INBOX_PREFIX || '';
const FORECASTS_INBOX_PREFIX = process.env.FORECASTS_INBOX_PREFIX || '';
let pendingForecastLines = [];
const reads = require('./inbox-reads');
const ARCHIVE_READS = reads.readMode('ARCHIVE_READS', process.env.ARCHIVE_READS, ENTRIES_INBOX_PREFIX, console);
const FORKS_READS = reads.readMode('FORKS_READS', process.env.FORKS_READS, FORECASTS_INBOX_PREFIX, console);
const STORY_MAP_KEY = 'threads/story-map.json';
const ENABLE_R3_TIER = String(process.env.ENABLE_R3_TIER || 'false').toLowerCase() === 'true';
let _s3;
function s3() {
  if (!_s3) { const { S3Client } = require('@aws-sdk/client-s3'); _s3 = new S3Client({ region: REGION }); }
  return _s3;
}
function recordJson() {
  const { makeS3Json } = require('./_shared/s3json');
  const { GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
  return makeS3Json({ client: s3(), GetObjectCommand, PutObjectCommand, bucket: WORLD_BUCKET });
}
async function readInboxDay(kind, day) {
  const prefix = kind === 'entries' ? ENTRIES_INBOX_PREFIX : FORECASTS_INBOX_PREFIX;
  return require('./_shared/archiveReads').inboxDayLines(recordJson(), prefix, kind, day);
}
async function readStoryStates() {
  const { ListObjectsV2Command, GetObjectCommand } = require('@aws-sdk/client-s3');
  const keys = [];
  let token;
  do {
    const r = await s3().send(new ListObjectsV2Command({ Bucket: WORLD_BUCKET, Prefix: 'stories/state/', ContinuationToken: token }));
    for (const o of r.Contents || []) if (o.Key.endsWith('.json')) keys.push(o.Key);
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  const stories = await mapWithConcurrency(keys, 16, async (key) => {
    try { const r = await s3().send(new GetObjectCommand({ Bucket: WORLD_BUCKET, Key: key })); return JSON.parse(await r.Body.transformToString()); }
    catch { return null; }
  });
  return stories.filter(Boolean);
}
async function writeStoryMap(mapObj) {
  const { PutObjectCommand } = require('@aws-sdk/client-s3');
  await s3().send(new PutObjectCommand({ Bucket: WORLD_BUCKET, Key: STORY_MAP_KEY, Body: JSON.stringify(mapObj), ContentType: 'application/json' }));
}
async function runStoryMatcher(rawTopics) {
  const topics = (rawTopics || []).map((t, idx) => ({
    id: buildStableTopicId(t, idx), threadId: t.threadId,
    sources: Array.isArray(t.sources) ? t.sources : [],
    iso3: Array.isArray(t.iso3) ? t.iso3 : [],
    actors: Array.isArray(t.actors) ? t.actors : [],
  }));
  const stories = await readStoryStates();
  const map = buildStoryMap(topics, stories, { enableR3: ENABLE_R3_TIER });
  await writeStoryMap(map);
  console.log(`[matcher] wrote ${STORY_MAP_KEY}: ${Object.keys(map.pairs).length} pairs (${JSON.stringify(map.counts)}, r3=${ENABLE_R3_TIER})`);
  return map;
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}

exports.handler = async (event) => {
  try {
    const payload = parseEvent(event);
    const { action, topicId, readOnly } = normalizeAction(payload);
    const force = Boolean(payload.force);
    const dryRun = Boolean(payload.dryRun);

    const { topics, generationId, generatedDate, generatedYear, item: stagingItem } = await loadTopics();

    if (!topics.length) {
      return failedRun('topics-empty', generationId);
    }

    const filteredTopics = topicId ? topics.filter(t => topicMatches(t, topicId)) : topics;
    if (!filteredTopics.length) {
      return http(404, { error: `No topic found for "${topicId}"` });
    }

    if (!force && !topicId && !readOnly && !dryRun && stagingItem?.agentProcessedAt) {
      const stale = staleProcessedRun(stagingItem, new Date());
      if (stale) {
        console.error(`[pipeline-status] ${JSON.stringify({ status: 'failed', reason: 'stale-processed-staging', ...stale, agentProcessedAt: stagingItem.agentProcessedAt })}`);
        const e = new Error(`stale-processed-staging: no fresh gemini output (generationId ${stale.generationId}, age ${stale.ageMinutes}m, slot ${stale.slotStart})`);
        e.rethrow = true;
        throw e;
      }
      console.log(`Skipping run: staging ${generationId} already processed at ${stagingItem.agentProcessedAt}`);
      return http(200, { success: true, skipped: 'staging-already-processed', generationId });
    }

    if (readOnly) {
      const results = await Promise.all(filteredTopics.map(topic => readCache(topic, action)));
      return http(200, { cached: true, results });
    }

    if (!dryRun) {
      const archives = await readFreshnessArchives();
      const reason = staleReason(stagingItem, archives);
      if (reason) return failedRun('stale-staging', generationId, { staleReason: reason });
    }

    console.log(`Starting generation for ${filteredTopics.length} topics (generationId: ${generationId})`);

    const needsPrediction = action === 'prediction' || action === 'both';
    const pastEntries = await readPastArchiveEntries(7);
    const factsByCountry = needsPrediction
      ? await loadFactsForRegions(collectRegions(filteredTopics))
      : {};
    const threadIdById = {};
    if (Array.isArray(stagingItem?.topics)) {
      const rawTopics = stagingItem.topics.map((raw, idx) => ({ ...raw, id: buildStableTopicId(raw, idx) }));
      for (const rec of threading.joinRun(rawTopics, pastEntries)) {
        threadIdById[rec.topicId] = rec.threadId;
        console.log(`[join] ${JSON.stringify(rec)}`);
      }
    }
    const generatedAtDay = new Date().toISOString().slice(0, 10);
    const todayArchiveEntries = needsPrediction && !force ? pastEntries.filter(e => e.date === generatedAtDay) : [];
    const genCtx = { pastEntries, factsByCountry, threadIdById, todayArchiveEntries, generatedAtDay, force, dryRun, plan: [], reads: {} };

    const outputs = [];
    const reused = [];
    let failed = 0;
    await mapWithConcurrency(filteredTopics, LLM_CONCURRENCY, async (topic) => {
      try {
        if (action === 'summary' || action === 'both') {
          const summary = await ensureStored(topic, 'summary', generationId, generatedDate, generatedYear, genCtx);
          if (summary) (summary.reused ? reused : outputs).push(summary.item);
        }
        if (action === 'trace_cause' || action === 'both') {
          const traceCause = await ensureStored(topic, 'trace_cause', generationId, generatedDate, generatedYear, genCtx);
          if (traceCause) (traceCause.reused ? reused : outputs).push(traceCause.item);
        }
        if (action === 'prediction' || action === 'both') {
          const prediction = await ensureStored(topic, 'prediction', generationId, generatedDate, generatedYear, genCtx);
          if (prediction) (prediction.reused ? reused : outputs).push(prediction.item);
        }
      } catch (topicErr) {
        failed++;
        console.error(`Generation failed for topic "${topic.title?.substring(0, 50)}":`, topicErr.message);
      }
    });

    if (dryRun) {
      const tally = {};
      for (const p of genCtx.plan) tally[`${p.decision}:${p.reason}`] = (tally[`${p.decision}:${p.reason}`] || 0) + 1;
      const models = {};
      for (const p of genCtx.plan) { const k = `${p.kind}=${p.model}`; models[k] = (models[k] || 0) + 1; }
      console.log(`DRY RUN (no LLM, no writes): ${filteredTopics.length} topics`, JSON.stringify(tally));
      return http(200, { dryRun: true, generationId, topics: filteredTopics.length, tally, models, predictionModel: modelFor('prediction'), plan: genCtx.plan });
    }

    const { usable, swap } = lib.runOutcome({ generated: outputs.length, reused: reused.length });
    console.log(`Generation complete: ${outputs.length} generated, ${reused.length} reused, ${failed} failed (generationId: ${generationId})`);

    if (outputs.length === 0) { await flushForecastsInbox(); return failedRun('zero-generated', generationId, { generated: 0, reused: reused.length, failed }); }
    const publicationReason = staleReason(stagingItem, await readFreshnessArchives());
    if (publicationReason) { await flushForecastsInbox(); return failedRun('stale-staging', generationId, { staleReason: publicationReason, generated: outputs.length, reused: reused.length, failed }); }

    if (usable > 0 && stagingItem && Array.isArray(stagingItem.topics)) {
      try {
        stagingItem.topics.forEach((raw, idx) => {
          const id = buildStableTopicId(raw, idx);
          const tid = threadIdById[id] || assignThreadId(raw, pastEntries);
          raw.threadId = tid;
          threadIdById[id] = tid;
        });
        console.log(`Assigned threadIds to ${stagingItem.topics.length} latest topics`);
      } catch (threadErr) {
        console.warn('threadId assignment for latest failed:', threadErr.message);
      }
      if (!readOnly) {
        try {
          await runStoryMatcher(stagingItem.topics);
        } catch (matchErr) {
          console.warn('[matcher] story-map build failed (non-fatal):', matchErr.message);
        }
      }
    }

    const swapped = swap
      ? await swapStagingToActive(stagingItem, generationId)
      : false;

    if (!readOnly && swapped) {
      try {
        const archived = await buildAndWriteArchive(filteredTopics, generationId, threadIdById);
        if (archived) await writeEntryNotes([...outputs, ...reused], archived, generationId);
        if (archived) await writeEntriesInbox(archived, stagingItem, generationId);
      } catch (archiveErr) {
        console.warn('Archive write encountered an issue:', archiveErr);
      }
      await writeThreadPointers(filteredTopics, threadIdById, generationId);
      await reconcilePredictionThreads(filteredTopics, threadIdById, generatedAtDay);
    }
    await flushForecastsInbox();

    if (!readOnly && CACHE_CLEANUP_ENABLED && swapped) {
      try {
        await pruneObsoleteEntries(generationId);
      } catch (cleanupErr) {
        console.warn('Cache cleanup encountered an issue:', cleanupErr);
      }
    }

    if (failed === 0 && !topicId && !readOnly && swapped && stagingItem?.id) {
      try {
        await ddb.send(new UpdateCommand({
          TableName: TOPICS_TABLE,
          Key: { id: stagingItem.id },
          UpdateExpression: 'SET agentProcessedAt = :n',
          ExpressionAttributeValues: { ':n': new Date().toISOString(), ':g': generationId },
          ConditionExpression: 'generationId = :g',
        }));
      } catch (markErr) {
        console.warn('Could not mark staging processed:', markErr.message);
      }
    }

    return http(200, {
      success: true,
      generated: outputs.length,
      reused: reused.length,
      generationId,
      swapped,
      items: outputs,
    });
  } catch (err) {
    console.error('NewsProjectInvokeAgentLambda error:', err);
    await flushForecastsInbox();
    if (err.rethrow) throw err;
    return http(500, { error: err.message || String(err) });
  }
};

function failedRun(reason, generationId, detail = {}) {
  const marker = { status: 'failed', reason, generationId, generated: 0, ...detail };
  console.error(`[pipeline-status] ${JSON.stringify(marker)}`);
  return http(503, { success: false, ...marker });
}

async function readFreshnessArchives() {
  const today = new Date();
  const yesterday = new Date(today); yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return reads.readBy({
    mode: ARCHIVE_READS, log: console, tag: 'archive-compare', label: 'freshness', diff: reads.diffFreshness,
    ddb: () => Promise.all([ARCHIVE_ITEM_ID, formatDateKey(today), formatDateKey(yesterday)].map(async id => {
      const { Item } = await ddb.send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id }, ConsistentRead: true }));
      return Item;
    })),
    inbox: () => Promise.all([today, yesterday].map(async d => reads.archiveOfLines(await readInboxDay('entries', isoDay(d))))),
  });
}

function parseEvent(event) {
  if (event && typeof event === 'object' && 'body' in event) {
    try {
      return typeof event.body === 'string' ? JSON.parse(event.body) : (event.body || {});
    } catch {
      return {};
    }
  }
  return event || {};
}

function normalizeAction(payload = {}) {
  const ordered = ['summary', 'prediction', 'trace_cause', 'both'];
  const rawAction = (payload.action || payload.mode || 'both').toString().toLowerCase();
  const action = ordered.includes(rawAction) ? rawAction : 'both';

  return {
    action,
    topicId: payload.topicId || payload.topic_id || null,
    readOnly: Boolean(payload.readOnly),
  };
}

function topicMatches(topic, topicId) {
  if (!topicId) return false;

  const normalizedTarget = slugify(topicId, topicId);
  const candidates = [
    topic.id,
    topic.topicId,
    slugify(topic.id, topic.id),
    slugify(topic.topicId, topic.topicId),
    slugify(topic.title, topic.title),
  ].filter(Boolean);

  return candidates.some((candidate) => {
    if (!candidate) return false;
    return candidate === topicId || slugify(candidate, candidate) === normalizedTarget;
  });
}

async function loadTopics() {
  if (!TOPICS_TABLE) {
    throw new Error('TOPICS_DDB_TABLE env var not set');
  }

  const { Item } = await ddb.send(
    new GetCommand({
      TableName: TOPICS_TABLE,
      Key: { id: STAGING_ITEM_ID },
    }),
  );

  const now = new Date();
  const fallbackDate = now.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const fallbackYear = now.getFullYear();

  if (!Item || !Array.isArray(Item.topics)) {
    console.warn('No staging topics found, checking active...');
    const { Item: activeItem } = await ddb.send(
      new GetCommand({
        TableName: TOPICS_TABLE,
        Key: { id: ACTIVE_ITEM_ID },
      }),
    );
    if (!activeItem || !Array.isArray(activeItem.topics)) {
      return { topics: [], generationId: null, generatedDate: null, generatedYear: null, item: null };
    }
    return {
      topics: activeItem.topics.map((t, idx) => buildTopic(t, idx)),
      generationId: activeItem.generationId || null,
      generatedDate: activeItem.generatedDate || fallbackDate,
      generatedYear: activeItem.generatedYear || fallbackYear,
      item: activeItem,
    };
  }

  return {
    topics: Item.topics.map((t, idx) => buildTopic(t, idx)),
    generationId: Item.generationId || `gen-${Date.now()}`,
    generatedDate: Item.generatedDate || fallbackDate,
    generatedYear: Item.generatedYear || fallbackYear,
    item: Item,
  };
}

const KIND_SK = (kind) => (kind === 'prediction' ? PREDICTION_SK : kind === 'trace_cause' ? 'TRACE_CAUSE' : SUMMARY_SK);

async function ensureStored(topic, kind, generationId, generatedDate, generatedYear, ctx = {}) {
  const pk = `${PK_PREFIX}${topic.id}`;
  const fingerprint = lib.sourceFingerprint(topic);
  const today = new Date().toISOString().slice(0, 10);
  let existing = null;
  let fromTopicId = null;
  let predictionLoggedToday = false;
  if (!ctx.force) {
    const got = await ddb.send(new GetCommand({ TableName: SUMMARY_TABLE, Key: { PK: pk, SK: KIND_SK(kind) } }));
    existing = got.Item || null;
    const wantToday = kind === 'prediction' && !lib.forecastedOn(existing, today);
    if (!existing || wantToday) {
      const threadIds = kind === 'prediction' ? lib.threadSiblingsToday(ctx.todayArchiveEntries, (ctx.threadIdById || {})[topic.id]) : [];
      const sib = await findSiblingItem(topic.id, KIND_SK(kind), threadIds);
      if (sib && (!existing || lib.forecastedOn(sib, today))) {
        existing = sib;
        fromTopicId = sib.topicId || sib.PK.slice(PK_PREFIX.length);
        if (fromTopicId === topic.id) fromTopicId = null;
      }
    }
    if (kind === 'prediction' && existing) {
      const logged = await ddb.send(new GetCommand({
        TableName: PREDICTION_LOG_TABLE,
        Key: { PK: `PRED#${fromTopicId || topic.id}`, SK: today },
      }));
      predictionLoggedToday = Boolean(logged.Item) || lib.forecastedOn(existing, today);
    }
  }
  let decision = lib.decideReuse({ kind, existing, fingerprint, predictionLoggedToday, force: ctx.force });
  const threadAttr = lib.threadAttr((ctx.threadIdById || {})[topic.id]);
  let forks;
  if (kind === 'prediction') {
    if (!decision.reuse && !ctx.force) forks = await readThreadForks(topic, threadAttr.threadId, today, ctx);
    const d = draw.drawDecision({ decision, existing, lastForkDay: forks ? draw.latestForkDay(forks) : null, today, force: ctx.force });
    if (!d.draw) {
      decision = d.reuse ? { reuse: true, reason: d.reason } : { reuse: false, skip: true, reason: d.reason };
    }
  }
  if (ctx.plan) ctx.plan.push({ topicId: topic.id, kind, decision: decision.skip ? 'skip' : decision.reuse ? 'reuse' : 'generate', reason: decision.reason, model: modelFor(kind), threadId: threadAttr.threadId || null });
  if (ctx.dryRun || decision.skip) return null;
  if (!decision.reuse) {
    const item = await generateAndStore(topic, kind, generationId, generatedDate, generatedYear, { ...ctx, fingerprint, forks });
    return { item, reused: false };
  }
  const ttlSeconds = kind === 'prediction' ? PREDICTION_TTL_SECONDS : SUMMARY_TTL_SECONDS;
  if (fromTopicId) {
    const item = { ...lib.restampFields(existing, generationId, ttlSeconds), PK: pk, topicId: topic.id, title: topic.title, reusedFromTopicId: fromTopicId, ...threadAttr };
    await ddb.send(new PutCommand({ TableName: SUMMARY_TABLE, Item: item }));
    console.log(`Reused ${kind} for ${topic.id} from sibling ${fromTopicId} (${decision.reason})`);
    return { item, reused: true };
  }
  await touchItem(pk, KIND_SK(kind), generationId, ttlSeconds, threadAttr.threadId);
  return { item: { ...lib.restampFields(existing, generationId, ttlSeconds), ...threadAttr }, reused: true };
}

async function reconcilePredictionThreads(topics, threadIdById, day) {
  let fixed = 0;
  await mapWithConcurrency(topics, 8, async (topic) => {
    try {
      const { Item } = await ddb.send(new GetCommand({ TableName: PREDICTION_LOG_TABLE, Key: { PK: `PRED#${topic.id}`, SK: day } }));
      const fix = lib.predThreadFix(Item, threadIdById[topic.id]);
      if (!fix) return;
      await ddb.send(new UpdateCommand({ TableName: PREDICTION_LOG_TABLE, ...fix }));
      fixed++;
      noteForecastLine(() => forecastsInbox.threadLine({ PK: Item.PK, SK: Item.SK, threadId: threadIdById[topic.id], was: Item.threadId, at: new Date().toISOString() }));
      console.log(`[pred-thread] ${topic.id} ${Item.threadId} -> ${threadIdById[topic.id]}`);
    } catch (e) { console.warn(`PRED# thread reconcile failed for ${topic.id}: ${e.message}`); }
  });
  if (fixed) console.log(`PRED# rows moved to the archive thread: ${fixed}`);
}

async function writeThreadPointers(topics, threadIdById, generationId) {
  if (!SUMMARY_TABLE) return;
  const nowIso = new Date().toISOString();
  const byThread = new Map();
  for (const topic of topics) {
    const threadId = threadIdById[topic.id];
    if (threadId) byThread.set(threadId, [...(byThread.get(threadId) || []), topic]);
  }
  let written = 0;
  await mapWithConcurrency([...byThread], 8, async ([threadId, threadTopics]) => {
    try {
      await ddb.send(new UpdateCommand({ TableName: SUMMARY_TABLE, ...lib.threadPointerUpdate(threadId, threadTopics, generationId, nowIso) }));
      written++;
    } catch (e) {
      console.warn(`thread pointer failed for ${threadId}: ${e.message}`);
    }
  });
  console.log(`Thread pointers written: ${written}/${byThread.size}`);
}

async function readThreadForks(topic, threadId, today, ctx = {}) {
  const from = lib.addDays(today, -draw.OPEN_LOOKBACK_DAYS);
  return reads.readBy({
    mode: FORKS_READS, log: console, tag: 'forks-compare', label: `${topic.id} ${threadId || '-'}`, diff: reads.diffForks(today),
    ddb: () => readThreadForksDdb(topic, threadId, from),
    inbox: async () => {
      const lines = await forecastInboxLines(ctx, from, today);
      return reads.forkRows(forecastsInbox.replay([...lines, ...pendingForecastLines]).rows, { topicId: topic.id, threadId, from });
    },
  });
}

async function readThreadForksDdb(topic, threadId, from) {
  const ids = new Set([topic.id]);
  if (threadId && SUMMARY_TABLE) {
    try {
      const got = await ddb.send(new GetCommand({ TableName: SUMMARY_TABLE, Key: { PK: `THREAD#${threadId}`, SK: lib.THREAD_POINTER_SK } }));
      const set = got.Item && got.Item.topicIds;
      for (const id of set ? [...set] : []) ids.add(id);
    } catch (e) { console.warn(`thread pointer read failed for ${threadId}: ${e.message}`); }
  }
  const rows = [];
  for (const id of ids) {
    try {
      const r = await ddb.send(new QueryCommand({
        TableName: PREDICTION_LOG_TABLE,
        KeyConditionExpression: 'PK = :pk AND SK >= :from',
        ExpressionAttributeValues: { ':pk': `PRED#${id}`, ':from': from },
        ProjectionExpression: 'PK, SK, scenarios',
      }));
      rows.push(...(r.Items || []));
    } catch (e) { console.warn(`thread forks read failed for ${id}: ${e.message}`); }
  }
  return rows;
}

function forecastInboxLines(ctx, from, today) {
  const cache = ctx.reads || {};
  const key = `forecasts ${from}..${today}`;
  if (!cache[key]) {
    const days = [];
    for (let d = from; d <= today; d = lib.addDays(d, 1)) days.push(d);
    cache[key] = mapWithConcurrency(days, 16, async (day) => {
      try { return await readInboxDay('forecasts', day); } catch (e) { console.warn(`[inbox] forecasts ${day} not read: ${e.message}`); return []; }
    }).then((perDay) => perDay.flat());
  }
  return cache[key];
}

async function findSiblingItem(topicId, sk, extraIds = []) {
  const keys = [...new Set([...lib.siblingTopicIds(topicId), ...extraIds.filter((id) => id !== topicId)])].map((id) => ({ PK: `${PK_PREFIX}${id}`, SK: sk }));
  if (!keys.length) return null;
  try {
    const r = await ddb.send(new BatchGetCommand({ RequestItems: { [SUMMARY_TABLE]: { Keys: keys } } }));
    return lib.newestItem((r.Responses && r.Responses[SUMMARY_TABLE]) || []);
  } catch (e) {
    console.warn(`sibling lookup failed for ${topicId}: ${e.message}`);
    return null;
  }
}

async function touchItem(pk, sk, generationId, ttlSeconds, threadId) {
  try {
    await ddb.send(new UpdateCommand({
      TableName: SUMMARY_TABLE,
      Key: { PK: pk, SK: sk },
      UpdateExpression: `SET generationId = :g, #ttl = :t, lastVerifiedAt = :n${threadId ? ', threadId = :th' : ''}`,
      ConditionExpression: 'attribute_exists(PK)',
      ExpressionAttributeNames: { '#ttl': 'ttl' },
      ExpressionAttributeValues: { ':g': generationId, ':t': Math.floor(Date.now() / 1000) + ttlSeconds, ':n': new Date().toISOString(), ...(threadId ? { ':th': threadId } : {}) },
    }));
  } catch (err) {
    if (err.name !== 'ConditionalCheckFailedException') throw err;
  }
}

async function generateAndStore(topic, kind, generationId, generatedDate, generatedYear, ctx = {}) {
  let prompt;
  let maxTokens = DEFAULT_MAX_TOKENS;
  let inputText = null;
  if (kind === 'summary' || kind === 'trace_cause') {
    prompt = textPrompt(kind, topic, generatedDate);
  } else {
    const v1 = {
      premiseBlock: buildPremiseBlock(topic, ctx.factsByCountry),
      arcDigest: buildArcDigest(topic, ctx.pastEntries),
    };
    inputText = draw.forecastInputText(topic, v1);
    prompt = draw.buildPredictionPrompt(topic, generatedDate, generatedYear, v1);
    maxTokens = PREDICTION_MAX_TOKENS;
  }

  let response = await invokeGrok(prompt, maxTokens, modelFor(kind), kind === 'prediction' ? 'forecast' : kind, kind === 'prediction' || kind === 'trace_cause', topic.id);

  response = finishText(kind, response);
  if (kind === 'prediction') {
    try { response.content = JSON.stringify(draw.outcomesToScenarios(JSON.parse(response.content))); } catch { /* JSON of another shape is stored as it came */ }
  }

  let groundRemoved = [];
  if (kind === 'prediction') {
    try {
      const g = lib.groundForecastContent(JSON.parse(response.content), inputText, ctx.generatedAtDay || new Date().toISOString().slice(0, 10));
      response.content = JSON.stringify(g.parsed);
      groundRemoved = g.removed;
    } catch { /* JSON of another shape is stored as it came */ }
  }

  const ttlSeconds = kind === 'prediction' ? PREDICTION_TTL_SECONDS : SUMMARY_TTL_SECONDS;
  const item = await writeCache(topic, kind, response, ttlSeconds, generationId, ctx.fingerprint, (ctx.threadIdById || {})[topic.id]);

  if (kind === 'prediction') {
    await logPredictionSnapshot(topic, response.content, response, generationId, generatedYear, { ...ctx, inputText, groundRemoved, forks: ctx.forks });
  }

  return item;
}

const modelFor = (kind) => lib.modelForKind(kind, { GROK_MODEL, PREDICTION_MODEL });

async function invokeGrok(prompt, maxTokens, model = GROK_MODEL, step = 'call', json = false, item) {
  return storyAnswer(await chat(storyChatOptions({ prompt, maxTokens: maxTokens || DEFAULT_MAX_TOKENS, model, step, json, temperature: DEFAULT_TEMPERATURE, topP: DEFAULT_TOP_P })), item);
}

async function readCache(topic, action) {
  if (!SUMMARY_TABLE) {
    throw new Error('SUMMARIZE_PREDICT_TABLE env var not set');
  }
  const pk = `${PK_PREFIX}${topic.id}`;
  const sks =
    action === 'prediction'
      ? [PREDICTION_SK]
      : action === 'trace_cause'
        ? ['TRACE_CAUSE']
        : action === 'summary'
          ? [SUMMARY_SK]
          : [SUMMARY_SK, PREDICTION_SK, 'TRACE_CAUSE'];

  const results = [];
  for (const sk of sks) {
    const { Item } = await ddb.send(
      new GetCommand({
        TableName: SUMMARY_TABLE,
        Key: { PK: pk, SK: sk },
      }),
    );
    if (Item) {
      results.push(Item);
    }
  }
  return { topicId: topic.id, items: results };
}

async function writeCache(topic, kind, response, ttlSeconds, generationId, fingerprint, threadId) {
  if (!SUMMARY_TABLE) {
    throw new Error('SUMMARIZE_PREDICT_TABLE env var not set');
  }

  const pk = `${PK_PREFIX}${topic.id}`;
  let sk = SUMMARY_SK;
  if (kind === 'prediction') sk = PREDICTION_SK;
  else if (kind === 'trace_cause') sk = 'TRACE_CAUSE';
  const item = buildCacheItem({ pk, sk, topic, kind, response, ttlSeconds, generationId, fingerprint, threadId, nowMs: Date.now() });

  await ddb.send(
    new PutCommand({
      TableName: SUMMARY_TABLE,
      Item: item,
    }),
  );

  console.log(`Cached ${kind} for ${topic.id} (generationId: ${generationId})`);
  return item;
}

function collectRegions(topics) {
  const set = new Set();
  for (const t of topics) for (const r of (t.regions || [])) if (r) set.add(String(r));
  return [...set];
}

const _factsCache = new Map();
async function loadFactsForRegions(regions) {
  const out = {};
  for (const country of regions) {
    if (!_factsCache.has(country)) {
      let rec = null;
      try {
        const { Item } = await ddb.send(new GetCommand({
          TableName: SUMMARY_TABLE,
          Key: { PK: `${FACTS_PK_PREFIX}${country}`, SK: FACTS_SK },
        }));
        if (Item) {
          const current = [Item.headOfState?.name, Item.headOfGovernment?.name].filter(Boolean);
          rec = { country, current, stale: [], leadershipString: Item.leadershipString || '' };
        }
      } catch (err) {
        console.warn(`FACTS load failed for ${country}: ${err.message}`);
      }
      _factsCache.set(country, rec);
    }
    const rec = _factsCache.get(country);
    if (rec) out[country] = rec;
  }
  return out;
}

function factsForTopic(topic, factsByCountry = {}) {
  return (topic.regions || []).map(r => factsByCountry[r]).filter(Boolean);
}

function buildPremiseBlock(topic, factsByCountry = {}) {
  const facts = factsForTopic(topic, factsByCountry);
  if (!facts.length) return '';
  const lines = facts
    .map(f => f.leadershipString || (f.current.length ? `${f.country}: ${f.current.join('; ')}` : ''))
    .filter(Boolean);
  if (!lines.length) return '';
  return `\nVERIFIED FACTS (authoritative — override anything you recall; do NOT name a different office-holder):\n${lines.map(l => `- ${l}`).join('\n')}\n`;
}

function buildArcDigest(topic, pastEntries = []) {
  if (!pastEntries.length) return '';
  const related = threading.relatedEntries(topic, pastEntries);
  const seen = new Set();
  const rows = [];
  for (const e of related) {
    const key = `${e.date || ''}|${e.title || ''}`;
    if (seen.has(key) || !e.title) continue;
    seen.add(key);
    rows.push({ date: e.date || '', title: e.title });
  }
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!rows.length) return '';
  return rows.slice(-ARC_DIGEST_MAX).map(r => `- ${r.date || '(undated)'}: ${r.title}`).join('\n');
}

async function logPredictionSnapshot(topic, contentStr, response, generationId, generatedYear, ctx = {}) {
  try {
    let parsed;
    try { parsed = JSON.parse(contentStr); } catch { return; }
    if (!parsed || !Array.isArray(parsed.scenarios)) return;

    const day = new Date().toISOString().slice(0, 10);
    const facts = factsForTopic(topic, ctx.factsByCountry);
    const pk = `PRED#${topic.id}`;
    const snippets = [topic.title, topic.description, ...((topic.sources || []).map(s => s && s.snippet))].filter(Boolean).map(String);
    const forks = ctx.forks || await readThreadForks(topic, (ctx.threadIdById || {})[topic.id], day, ctx);
    const priorTexts = draw.openBranchTexts(forks, day);
    const priorEntries = threading.relatedEntries(topic, ctx.pastEntries || []).filter((e) => e.title);
    const { scenarios, capture } = lib.buildGatedScenarios(parsed.scenarios, {
      generatedAtDay: (ctx.generatedAtDay || day),
      fallbackYear: generatedYear,
      facts,
      pk,
      sk: day,
      snippets,
      priorTexts,
      priorEntries,
      inputText: ctx.inputText,
      outcomeMode: parsed.unit === 'outcome',
    });
    capture.dropped.push(...(ctx.groundRemoved || []));
    let threadId = (ctx.threadIdById || {})[topic.id] || null;
    if (!threadId) { try { threadId = assignThreadId(topic, ctx.pastEntries || []) || null; } catch { /* deterministic founding id below remains available */ } }
    if (!threadId) threadId = threading.generateThreadId(topic);

    const item = {
      PK: `PRED#${topic.id}`,
      SK: day,
      topicId: topic.id,
      title: topic.title,
      category: (Array.isArray(topic.categories) ? topic.categories[0] : null) || topic.category || null,
      generatedAt: new Date().toISOString(),
      generationId,
      model: response.modelId,
      ...(response.usage ? { usage: response.usage } : {}),
      methodologyVersion: lib.METHODOLOGY_VERSION,
      promptVersion: lib.PROMPT_VERSION,
      questionSchema: 1,
      regions: Array.isArray(topic.regions) ? topic.regions : [],
      threadId,
      forkId: `${pk}|${day}`,
      scenarios: scenarios.map((scenario, scenarioIndex) => ({ ...scenario, scenarioIndex })),
      capture,
      winners: Array.isArray(parsed.winners) ? parsed.winners : [],
      losers: Array.isArray(parsed.losers) ? parsed.losers : [],
      status: 'open',
    };

    await ddb.send(new PutCommand({ TableName: PREDICTION_LOG_TABLE, Item: item, ConditionExpression: 'attribute_not_exists(PK)' }));
    noteForecastLine(() => forecastsInbox.drawnLine(item));
    console.log(`Logged prediction snapshot ${item.PK}/${day} v${lib.METHODOLOGY_VERSION}/p${lib.PROMPT_VERSION} (${capture.kept} triggers kept, ${capture.dropped.length} gated out)`);
  } catch (err) {
    if (err.name === 'ConditionalCheckFailedException') { console.log(`Prediction snapshot for ${topic.id} already logged today; first of the day stands`); return; }
    console.warn(`logPredictionSnapshot failed for ${topic.id}: ${err.message}`);
  }
}

async function swapStagingToActive(stagingItem, generationId) {
  if (!TOPICS_TABLE || !stagingItem) {
    console.warn('Cannot swap: missing table or staging item');
    return false;
  }

  try {
    const activeItem = {
      ...stagingItem,
      id: ACTIVE_ITEM_ID,
      status: 'active',
      activatedAt: new Date().toISOString(),
    };

    await ddb.send(
      new PutCommand({
        TableName: TOPICS_TABLE,
        Item: activeItem,
      }),
    );

    console.log(`Swapped staging -> active (generationId: ${generationId})`);
    return true;
  } catch (err) {
    console.error('Failed to swap staging to active:', err);
    return false;
  }
}

async function pruneObsoleteEntries(currentGenerationId) {
  if (!SUMMARY_TABLE || !currentGenerationId) {
    return;
  }

  let lastEvaluatedKey = undefined;
  const keysToDelete = [];

  do {
    const { Items, LastEvaluatedKey } = await ddb.send(
      new ScanCommand({
        TableName: SUMMARY_TABLE,
        ProjectionExpression: 'PK, SK, generationId',
        ExclusiveStartKey: lastEvaluatedKey,
      }),
    );

    keysToDelete.push(...lib.selectPruneKeys(Items, PK_PREFIX, currentGenerationId));

    lastEvaluatedKey = LastEvaluatedKey;
  } while (lastEvaluatedKey);

  if (!keysToDelete.length) {
    console.info('No obsolete entries to prune');
    return;
  }

  console.info(`Pruning ${keysToDelete.length} entries from old generations`);

  const chunks = [];
  for (let i = 0; i < keysToDelete.length; i += 25) {
    chunks.push(keysToDelete.slice(i, i + 25));
  }

  for (const chunk of chunks) {
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: {
          [SUMMARY_TABLE]: chunk.map(key => ({
            DeleteRequest: { Key: key },
          })),
        },
      }),
    );
  }
}

async function fetchAiContent(topicId) {
  const pk = `${PK_PREFIX}${topicId}`;
  const [summaryResult, predictionResult, traceResult] = await Promise.all([
    ddb.send(new GetCommand({ TableName: SUMMARY_TABLE, Key: { PK: pk, SK: SUMMARY_SK } })),
    ddb.send(new GetCommand({ TableName: SUMMARY_TABLE, Key: { PK: pk, SK: PREDICTION_SK } })),
    ddb.send(new GetCommand({ TableName: SUMMARY_TABLE, Key: { PK: pk, SK: 'TRACE_CAUSE' } })),
  ]);
  return {
    summary: summaryResult.Item?.content || null,
    prediction: predictionResult.Item?.content || null,
    trace_cause: traceResult.Item?.content || null,
  };
}

function isoDay(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
function formatDateKey(date) {
  return `archive#${isoDay(date)}`;
}

function assignThreadId(topic, pastEntries) {
  const rec = threading.joinRecord(topic, pastEntries);
  console.log(`[join] ${JSON.stringify(rec)}`);
  return rec.threadId;
}

async function readPastArchiveEntries(days) {
  const now = new Date();
  const dates = [];
  for (let i = 0; i <= days; i++) {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - i);
    dates.push(isoDay(date));
  }
  const entries = await reads.readBy({
    mode: ARCHIVE_READS, log: console, tag: 'archive-compare', label: `window ${dates[dates.length - 1]}..${dates[0]}`, diff: reads.diffWindow,
    ddb: async () => {
      if (!TOPICS_TABLE) return [];
      const out = [];
      for (const day of dates) {
        try {
          const { Item } = await ddb.send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id: `archive#${day}` } }));
          if (Item && Array.isArray(Item.entries)) out.push(...reads.pastEntriesOfDay(day, Item.entries));
        } catch (_) {}
      }
      return out;
    },
    inbox: async () => {
      const perDay = await Promise.all(dates.map(async (day) => {
        try {
          const item = reads.archiveOfLines(await readInboxDay('entries', day));
          return item ? reads.pastEntriesOfDay(day, item.entries) : [];
        } catch (e) {
          console.warn(`[inbox] entries ${day} not read: ${e.message}`);
          return [];
        }
      }));
      return perDay.flat();
    },
  });
  console.log(`Past archive entries for threading: ${entries.length} across ${days} days (${ARCHIVE_READS})`);
  return entries;
}

async function buildAndWriteArchive(topics, generationId, threadIdByTopicArg = {}) {
  if (!TOPICS_TABLE || !SUMMARY_TABLE) {
    console.warn('Cannot write archive: missing table config');
    return false;
  }

  try {
    const now = new Date();

    const [aiByTopic, pastEntries] = await Promise.all([
      (async () => {
        const result = {};
        for (const topic of topics) {
          result[topic.id] = await fetchAiContent(topic.id);
        }
        return result;
      })(),
      readPastArchiveEntries(7),
    ]);

    const threadIdByTopic = {};
    for (const topic of topics) {
      threadIdByTopic[topic.id] = threadIdByTopicArg[topic.id] || assignThreadId(topic, pastEntries);
    }

    const { Item: existingArchive } = await ddb.send(
      new GetCommand({ TableName: TOPICS_TABLE, Key: { id: ARCHIVE_ITEM_ID } }),
    );
    const existingEntries = Array.isArray(existingArchive?.entries)
      ? existingArchive.entries
      : [];

    const todayEntries = topics.map(t => buildArchiveEntry(t, aiByTopic[t.id], generationId, 3, threadIdByTopic[t.id]));
    const cutoff = Date.now() - (ARCHIVE_TTL_HOURS * 60 * 60 * 1000);
    const mergedToday = mergeArchiveDay(existingEntries, todayEntries, { keep: e => new Date(e.archivedAt).getTime() > cutoff });

    const todayTtl = Math.floor(now.getTime() / 1000) + (ARCHIVE_TTL_HOURS * 3600);
    await ddb.send(
      new PutCommand({
        TableName: TOPICS_TABLE,
        Item: {
          id: ARCHIVE_ITEM_ID,
          entries: mergedToday,
          updatedAt: now.toISOString(),
          ttl: todayTtl,
        },
      }),
    );
    console.log(`Today archive written: ${todayEntries.length} new + ${mergedToday.length - todayEntries.length} existing = ${mergedToday.length} total`);

    const dailyKey = formatDateKey(now);
    const { Item: existingDaily } = await ddb.send(
      new GetCommand({ TableName: TOPICS_TABLE, Key: { id: dailyKey } }),
    );
    const existingDailyEntries = Array.isArray(existingDaily?.entries)
      ? existingDaily.entries
      : [];

    const dailyEntries = topics.map(t => buildArchiveEntry(t, aiByTopic[t.id], generationId, DAILY_ARCHIVE_MAX_SOURCES, threadIdByTopic[t.id]));
    const mergedDaily = mergeArchiveDay(existingDailyEntries, dailyEntries);

    const dailyTtl = Math.floor(now.getTime() / 1000) + (DAILY_ARCHIVE_TTL_DAYS * 24 * 3600);
    await ddb.send(
      new PutCommand({
        TableName: TOPICS_TABLE,
        Item: {
          id: dailyKey,
          entries: mergedDaily,
          updatedAt: now.toISOString(),
          ttl: dailyTtl,
        },
      }),
    );
    console.log(`Daily archive written (${dailyKey}): ${dailyEntries.length} new + ${mergedDaily.length - dailyEntries.length} existing = ${mergedDaily.length} total`);

    return { dailyEntries, archiveDate: dailyKey.slice('archive#'.length), batch: now.toISOString() };
  } catch (err) {
    console.error('Failed to write archive:', err);
    return false;
  }
}

async function writeEntryNotes(items, { dailyEntries, archiveDate }, generationId) {
  try {
    const notes = require('./_shared/notes');
    const entryByTopic = new Map(dailyEntries.map((e) => [e.topicId, e]));
    const producer = { lambda: 'NewsProjectInvokeAgentLambda', runId: generationId };
    const built = items.map((item) => notes.entryNote({ item, topic: entryByTopic.get(item.topicId), archiveDate, producer })).filter(Boolean);
    const writer = notes.makeNoteWriter({ s3json: recordJson(), prefix: NOTES_PREFIX });
    const r = await writer.write('entry', built);
    console.log(`[notes] entry: ${built.length} built from ${items.length} items, ${r.appended} appended, ${r.skipped} already stored (${NOTES_PREFIX})`);
  } catch (e) {
    console.error(`[notes] entry notes not written: ${e.message}`);
  }
}

async function writeEntriesInbox({ dailyEntries, archiveDate, batch }, stagingItem, generationId) {
  if (!ENTRIES_INBOX_PREFIX) return;
  try {
    const raw = Array.isArray(stagingItem?.topics) ? stagingItem.topics : [];
    const topics = {};
    raw.forEach((t, idx) => { topics[buildStableTopicId(t, idx)] = t; });
    const run = {
      of: raw.length, model: stagingItem?.model ?? null, limit: stagingItem?.limit ?? null, updatedAt: stagingItem?.updatedAt ?? null,
      generatedDate: stagingItem?.generatedDate ?? null, generatedYear: stagingItem?.generatedYear ?? null, generationId,
    };
    const lines = inboxLines(dailyEntries, { batch, selection: { topics, run } });
    const r = await recordJson().appendLines(`${ENTRIES_INBOX_PREFIX}inbox/entries/${archiveDate}.jsonl`, lines, { idKey: 'inboxId' });
    console.log(`[inbox] entries: ${lines.length} lines, ${r.appended} appended, ${r.skipped} already stored (${ENTRIES_INBOX_PREFIX})`);
  } catch (e) {
    console.error(`[inbox] entries not written: ${e.message}`);
  }
}

function noteForecastLine(build) {
  if (!FORECASTS_INBOX_PREFIX) return;
  try { pendingForecastLines.push(build()); } catch (e) { console.error(`[inbox] forecast line not built: ${e.message}`); }
}

async function flushForecastsInbox() {
  const lines = pendingForecastLines;
  pendingForecastLines = [];
  if (!FORECASTS_INBOX_PREFIX || !lines.length) return;
  try {
    const s3json = recordJson();
    const byDay = new Map();
    for (const l of lines) (byDay.get(l.day) || byDay.set(l.day, []).get(l.day)).push(l);
    for (const [day, dayLines] of byDay) {
      const r = await s3json.appendLines(`${FORECASTS_INBOX_PREFIX}inbox/forecasts/${day}.jsonl`, dayLines, { idKey: 'inboxId' });
      console.log(`[inbox] forecasts: ${dayLines.length} lines for ${day}, ${r.appended} appended, ${r.skipped} already stored (${FORECASTS_INBOX_PREFIX})`);
    }
  } catch (e) {
    console.error(`[inbox] forecasts not written: ${e.message}`);
  }
}

function http(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify(body),
  };
}

exports._internal = {
  buildArchiveEntry, logPredictionSnapshot, writeEntriesInbox, flushForecastsInbox, reconcilePredictionThreads,
  buildAndWriteArchive, writeThreadPointers, readPastArchiveEntries, readFreshnessArchives, readThreadForks,
};
