import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { requireSdk, REGION } from './sdk.mjs';

const require = createRequire(import.meta.url);
const { makeS3Json } = require('../../shared/src/s3json.js');
const { makeManifest } = require('../../shared/src/manifest.js');
const world = require('../../shared/src/world');
const { forecastFact } = require('../newsStoryRecord/src/facts.js');

const isQuestion = (b) => b.question === true && Boolean(b.qid);

const TITLE_DAYS = 3;
const normTitle = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dayMs = (d) => Date.parse(`${d}T00:00:00Z`);

export function planForecastGaps({ snapshots, facts, firstDay, runId }) {
  const have = new Set(facts.filter((f) => f.kind === 'forecast_drawn').map((f) => f.sourceKey));
  const byTopic = new Map();
  const byTitle = new Map();
  for (const f of facts) {
    if (f.kind !== 'entry' || !f.threadId || !f.payload) continue;
    if (f.payload.topicId) (byTopic.get(f.payload.topicId) || byTopic.set(f.payload.topicId, []).get(f.payload.topicId)).push(f);
    const t = normTitle(f.payload.title);
    if (t) (byTitle.get(t) || byTitle.set(t, []).get(t)).push(f);
  }
  const nearest = (list, date, within = Infinity) => {
    let best = null;
    let gap = Infinity;
    for (const f of list || []) {
      const g = Math.abs(dayMs(f.date || String(f.at).slice(0, 10)) - dayMs(date)) / 86400000;
      if (g <= within && (g < gap || (g === gap && f.at > best.at))) { best = f; gap = g; }
    }
    return best;
  };
  const out = [];
  const unresolved = [];
  const byRule = { thread: 0, topic: 0, title: 0 };
  let beforeRecord = 0;
  for (const snap of snapshots) {
    if (have.has(snap.sourceKey)) continue;
    if (snap.date < firstDay) { beforeRecord += 1; continue; }
    let threadId = snap.threadId;
    let rule = 'thread';
    if (!threadId) {
      const topic = nearest(byTopic.get(snap.topicId), snap.date);
      if (topic) { threadId = topic.threadId; rule = 'topic'; }
    }
    if (!threadId) {
      const title = nearest(byTitle.get(normTitle(snap.title || String(snap.topicId).replace(/-\d+$/, ''))), snap.date, TITLE_DAYS);
      if (title) { threadId = title.threadId; rule = 'title'; }
    }
    if (!threadId) { unresolved.push({ pk: snap.pk, date: snap.date }); continue; }
    byRule[rule] += 1;
    out.push(forecastFact(snap, threadId, [], runId, rule === 'title' ? 'title' : null));
  }
  const byDay = {};
  for (const f of out) (byDay[f.date] ||= []).push(f);
  const branches = out.flatMap((f) => f.payload.branches);
  return {
    facts: out, byDay, unresolved,
    counts: { snapshots: snapshots.length, beforeRecord, unresolved: unresolved.length, facts: out.length, byRule, questionBranches: branches.filter(isQuestion).length, otherBranches: branches.filter((b) => !isQuestion(b)).length },
  };
}

async function main() {
  const { values } = parseArgs({ options: { from: { type: 'string' }, write: { type: 'boolean' }, prefix: { type: 'string' }, bucket: { type: 'string' }, table: { type: 'string' } } });
  const bucket = values.bucket || process.env.WORLD_BUCKET || 'globalperspective-world-280362093938';
  const prefix = values.prefix || 'record/';
  const table = values.table || process.env.PREDICTION_LOG_TABLE || 'GlobalPerspectivePredictionLog';
  const s3sdk = requireSdk('@aws-sdk/client-s3');
  const { DynamoDBClient } = requireSdk('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, ScanCommand } = requireSdk('@aws-sdk/lib-dynamodb');
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
  const s3json = makeS3Json({ client: new s3sdk.S3Client({ region: REGION }), GetObjectCommand: s3sdk.GetObjectCommand, PutObjectCommand: s3sdk.PutObjectCommand, bucket });

  const days = ((await s3json.getJson(`${prefix}facts/manifest.json`)) || { days: [] }).days;
  if (!days.length) throw new Error(`no fact days under ${prefix}facts/manifest.json`);
  const facts = [];
  for (const d of days) facts.push(...(await s3json.getLines(`${prefix}facts/${d}.jsonl`)).lines);
  const to = new Date().toISOString().slice(0, 10);
  const client = world.makeDynamoClient({ client: ddb, ScanCommand });
  const firstDay = values.from || days[0];
  const snapshots = await world.scenarios(client, { from: firstDay, to }, { tables: { predictions: table } });
  const plan = planForecastGaps({ snapshots, facts, firstDay, runId: `forecasts-backfill-${to}` });

  const factDays = Object.keys(plan.byDay).sort();
  let appended = 0;
  if (values.write) {
    await makeManifest(s3json).addDays(`${prefix}facts/manifest.json`, factDays);
    for (const d of factDays) appended += (await s3json.appendLines(`${prefix}facts/${d}.jsonl`, plan.byDay[d])).appended;
  }
  console.log(JSON.stringify({ prefix, write: Boolean(values.write), ...plan.counts, days: factDays.length, appended }));
  console.log('byDay', JSON.stringify(Object.fromEntries(factDays.map((d) => [d, plan.byDay[d].length]))));
  for (const u of plan.unresolved) console.log('unresolved', JSON.stringify(u));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((code) => process.exit(code)).catch((e) => { console.error(e.message); process.exit(1); });
