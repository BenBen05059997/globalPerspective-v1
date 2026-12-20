'use strict';

const R = require('./recover');
const { makeS3Json } = require('./_shared/s3json');

const BUCKET = process.env.WORLD_BUCKET || 'globalperspective-world-280362093938';
const INBOX = 'record/inbox/articles';
const RESULT = 'monitoring/heal/recover';
const LOOKBACK_DAYS = 14;
const WAYBACK_BUDGET_MS = 600000;
const SAFETY_MS = 90000;

const today = (now) => new Date(now).toISOString().slice(0, 10);

function refuse(day, now) {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? Date.parse(day) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== day) return 'day must be YYYY-MM-DD';
  if (day >= today(now)) return 'the day is not closed yet (UTC)';
  if (Date.parse(day) < Date.parse(today(now)) - LOOKBACK_DAYS * 86400000) return `older than ${LOOKBACK_DAYS} days`;
  return null;
}

function makeDeps() {
  const sdk = require('@aws-sdk/client-s3');
  const client = new sdk.S3Client({ region: process.env.AWS_REGION || 'ap-northeast-1' });
  return { s3: makeS3Json({ client, GetObjectCommand: sdk.GetObjectCommand, PutObjectCommand: sdk.PutObjectCommand, bucket: BUCKET }) };
}

async function recoverDay({ day, dryRun = false, noWayback = false }, deps) {
  const { s3, now = Date.now(), log = console } = deps;
  const startedAt = new Date(now).toISOString();
  const base = { schemaVersion: 1, producer: 'newsRecover', day, startedAt, dryRun };
  const why = refuse(day, now);
  if (why) return { ...base, finishedAt: new Date().toISOString(), status: 'refused', error: why };

  const fetchText = deps.fetchText || R.makeFetcher({ gapMs: { 'data.gdeltproject.org': 0 }, defaultGapMs: 1000, retries: 2 });
  const feeds = deps.feeds || R.readFeeds();
  const targets = R.gdeltTargets(feeds);
  const nowIso = startedAt;
  const deadline = now + (deps.budgetMs != null ? deps.budgetMs : WAYBACK_BUDGET_MS);

  const gk = await R.recoverGkg({ targets, day, fetchBuf: fetchText, now: nowIso, log });
  const w = noWayback ? { lines: [], failures: [], perFeed: {} } : await R.recoverWayback({ feeds, day, fetchText, now: nowIso, log, deadline });
  const existing = (await s3.getLines(`${INBOX}/${day}.jsonl`)).lines;
  const onDay = (l) => !l.publishedAt || l.publishedAt.slice(0, 10) === day;
  const { lines, dupes } = R.dedupeLines([w.lines.filter(onDay), gk.lines.filter(onDay)], existing);
  let appended = 0; let alreadyThere = 0;
  if (lines.length && !dryRun) {
    const res = await s3.appendLines(`${INBOX}/${day}.jsonl`, lines, { idKey: 'rawId' });
    appended = res.appended; alreadyThere = res.skipped;
  }
  const failures = [...gk.failures, ...w.failures];
  const inboxLines = existing.length + appended;
  const status = gk.gkg.status === 'failed' && lines.length === 0 ? 'failed' : gk.gkg.status === 'ok' ? 'ok' : 'partial';
  const result = {
    ...base, finishedAt: new Date().toISOString(), status, error: null,
    gkg: gk.gkg,
    wayback: { feeds: Object.keys(w.perFeed).length, lines: w.lines.length, skipped: noWayback },
    counts: { found: lines.length, appended, alreadyThere, existingBefore: existing.length, inboxLines, duplicatesDropped: dupes, ...R.tally(lines) },
    failures: failures.slice(0, 20), failureCount: failures.length,
  };
  if (!dryRun) await s3.putLatest(`${RESULT}/${day}.json`, result);
  log.log(`[newsRecover] ${JSON.stringify({ day, status, gkg: gk.gkg.status, appended, inboxLines, failures: failures.length })}`);
  return result;
}

exports.handler = async (event = {}, context = {}) => {
  const deps = makeDeps();
  const left = typeof context.getRemainingTimeInMillis === 'function' ? context.getRemainingTimeInMillis() : null;
  const budgetMs = left == null ? WAYBACK_BUDGET_MS : Math.max(0, Math.min(WAYBACK_BUDGET_MS, left - SAFETY_MS - 300000));
  try {
    return await recoverDay({ day: event.day, dryRun: Boolean(event.dryRun), noWayback: Boolean(event.noWayback) }, { ...deps, budgetMs });
  } catch (e) {
    const result = { schemaVersion: 1, producer: 'newsRecover', day: event.day, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), status: 'error', error: String((e && e.message) || e).slice(0, 300) };
    if (!event.dryRun && !refuse(event.day, Date.now())) { try { await deps.s3.putLatest(`${RESULT}/${event.day}.json`, result); } catch (_) { /* the invoke error below still shows */ } }
    throw e;
  }
};

exports.recoverDay = recoverDay;
exports.refuse = refuse;
