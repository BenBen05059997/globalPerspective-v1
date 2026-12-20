import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { requireSdk, REGION } from './sdk.mjs';

const require = createRequire(import.meta.url);
const world = require('../../shared/src/world');
const forecasts = require('../../shared/src/forecastsInbox.js');
const { forecastFactsFor } = require('../newsStoryRecord/src/facts.js');
const { makeStore } = require('../newsStoryRecord/src/store.js');
const { readForecastDays, snapshotsOfDays, compareSnapshots } = require('../newsStoryRecord/src/inboxForecasts.js');

const PREFIX = 'record/';
const PREDICTIONS = 'GlobalPerspectivePredictionLog';

export function inboxFromRows(rows) {
  const out = new Map();
  const byDay = new Map();
  for (const r of rows) {
    if (!r || typeof r.PK !== 'string' || !r.PK.startsWith('PRED#') || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.SK))) continue;
    (byDay.get(r.SK) || byDay.set(r.SK, []).get(r.SK)).push(r);
  }
  for (const [day, list] of byDay) {
    const sorted = [...list].sort((a, b) => String(a.generatedAt || '').localeCompare(String(b.generatedAt || '')) || (a.PK < b.PK ? -1 : 1));
    const drawn = sorted.map((r) => {
      const { drawnThreadId, ...rest } = r;
      if (drawnThreadId === undefined) return forecasts.drawnLine(r);
      return forecasts.drawnLine(drawnThreadId === 'none' ? (({ threadId, ...x }) => x)(rest) : { ...rest, threadId: drawnThreadId });
    });
    const moved = sorted.filter((r) => r.drawnThreadId !== undefined && r.threadId).map((r) => ({ ...forecasts.threadLine({ PK: r.PK, SK: r.SK, threadId: r.threadId, was: r.drawnThreadId, at: r.generatedAt || `${day}T00:00:00.000Z` }), from: 'backfill' }));
    out.set(day, [...drawn.map((l) => ({ ...l, from: 'backfill' })), ...moved]);
  }
  return out;
}

export function localLines(dir) {
  return {
    async getLines(key) {
      const file = path.join(dir, key);
      if (!existsSync(file)) return { lines: [], etag: null };
      return { lines: readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)), etag: null };
    },
  };
}

export function writeInbox(dir, days) {
  for (const [date, lines] of days) {
    const file = path.join(dir, PREFIX, 'inbox/forecasts', `${date}.jsonl`);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  }
}

export function prove({ log, fromInbox, days, entriesByDay, threadOfTopic, runId = 'proof' }) {
  const diff = compareSnapshots(log, fromInbox);
  let facts = 0;
  let bytes = 0;
  const mismatched = [];
  for (const day of days) {
    const entries = entriesByDay.get(day) || [];
    const a = forecastFactsFor({ snapshots: log, entries, threadOfTopic }, runId).map((f) => JSON.stringify(f));
    const b = forecastFactsFor({ snapshots: fromInbox, entries, threadOfTopic }, runId).map((f) => JSON.stringify(f));
    facts += a.length;
    bytes += a.reduce((n, s) => n + Buffer.byteLength(s), 0);
    if (a.length !== b.length || a.some((s, i) => s !== b[i])) mismatched.push({ day, log: a.length, inbox: b.length });
  }
  const questions = log.flatMap((s) => s.scenarios.flatMap((x) => x.triggers.filter((t) => t.question === true && t.qid)));
  return {
    snapshots: log.length, snapshotsDiffering: diff.differing, differences: diff.differences.slice(0, 20), factsCompared: facts, factBytesCompared: bytes, questionBranches: questions.length,
    identical: !diff.differing && !mismatched.length, mismatched,
  };
}

async function main() {
  const { values } = parseArgs({ options: { days: { type: 'string' }, to: { type: 'string' }, out: { type: 'string' } } });
  const to = values.to || new Date().toISOString().slice(0, 10);
  const n = Number(values.days || 30);
  const from = world.addDays(to, 1 - n);
  const out = path.resolve(values.out || 'forecasts-inbox-out');
  const { DynamoDBClient } = requireSdk('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, GetCommand, ScanCommand } = requireSdk('@aws-sdk/lib-dynamodb');
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
  const client = world.makeDynamoClient({ client: ddb, GetCommand, ScanCommand });
  const nowMs = Date.parse(`${to}T12:00:00Z`);

  const rawRows = await client.scan(PREDICTIONS, { expression: 'begins_with(PK, :p) AND SK BETWEEN :f AND :t', values: { ':p': 'PRED#', ':f': from, ':t': to } });
  const log = world.snapshotsOfRows(rawRows, { from, to });
  const days = inboxFromRows(rawRows);
  writeInbox(out, days);

  const shim = localLines(out);
  const read = snapshotsOfDays(await readForecastDays(shim, PREFIX, from, to), { from, to });

  const archive = await world.archiveRange(client, from, to, { env: {}, nowMs });
  const entriesByDay = new Map(archive.days.map((d) => [d.date, d.entries]));
  const threadOfTopic = new Map();
  for (const d of archive.days) for (const e of d.entries) if (e.topicId && e.threadId) threadOfTopic.set(e.topicId, e.threadId);
  const proof = prove({ log, fromInbox: read.snapshots, days: world.eachDay(from, to), entriesByDay, threadOfTopic });

  const viaLog = await makeStore(client, { env: {} }).load(to, { prefix: PREFIX });
  const viaInbox = await makeStore(client, { env: { FORECASTS_SOURCE: 'inbox' }, s3json: shim }).load(to, { prefix: PREFIX });
  const factsOf = (input) => JSON.stringify(forecastFactsFor(input, 'proof'));
  const nightlySame = factsOf(viaLog) === factsOf(viaInbox);
  const nightlyFacts = forecastFactsFor(viaInbox, 'proof').length;

  const moved = rawRows.filter((r) => r.drawnThreadId !== undefined).length;
  console.log(JSON.stringify({
    window: { from, to }, inboxPath: path.join(out, PREFIX, 'inbox/forecasts'), inboxFiles: days.size, inboxLines: [...days.values()].reduce((s, l) => s + l.length, 0),
    rows: rawRows.length, rowsMovedByReconcile: moved, orphanThreadLines: read.orphans, ...proof, nightly: { day: to, snapshots: viaLog.snapshots.length, forecastFacts: nightlyFacts, factsIdentical: nightlySame },
  }, null, 2));
  return proof.identical && nightlySame && !read.orphans ? 0 : 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((code) => process.exit(code)).catch((e) => { console.error(e.message); process.exit(1); });
