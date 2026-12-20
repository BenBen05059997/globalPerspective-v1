import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { requireSdk, REGION } from './sdk.mjs';

const require = createRequire(import.meta.url);
const world = require('../../shared/src/world');
const pool = require('../../shared/src/questionPool.js');
const lib = require('../../predictions/newsPredictionResolver/src/lib.js');
const watch = require('../../predictions/newsPredictionResolver/src/watch.js');
const Q = require('../../predictions/newsPredictionResolver/src/questions.js');

const BUCKET = process.env.WORLD_BUCKET || 'globalperspective-world-280362093938';
const TABLE = process.env.PREDICTION_LOG_TABLE || 'GlobalPerspectivePredictionLog';
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function check({ rows, facts, runs, draws, today }) {
  const out = { watch: null, weeks: [], drawn: [] };
  const questionRows = rows.filter((r) => r.questionSchema && r.SK < today);
  const factRows = pool.rowsOfFacts(facts).filter((r) => r.SK < today);
  out.watch = Q.compareQuestions(watch.questionsFromPreds(questionRows), watch.questionsFromPreds(factRows));
  const commits = facts.filter((f) => f.kind === 'question_commit').map((f) => f.payload.weekId).sort();
  const drawFacts = new Map(facts.filter((f) => f.kind === 'question_draw').map((f) => [f.payload.weekId, f]));
  for (const wk of commits) {
    const start = pool.weekStart(wk);
    const end = pool.weekEnd(wk);
    const a = lib.eligibleQuestions(questionRows.filter((r) => r.SK >= start && r.SK <= end), wk);
    const b = lib.eligibleQuestions(factRows.filter((r) => r.SK >= start && r.SK <= end), wk);
    const days = [];
    for (let d = start; d <= end; d = pool.addDays(d, 1)) days.push(d);
    const notComplete = days.filter((d) => !runs.has(d) || !['ok', 'partial'].includes(runs.get(d)));
    out.weeks.push({ weekId: wk, ...Q.compareQuestions(a, b), runGuard: notComplete.length ? { incomplete: notComplete } : 'ok', drawn: drawFacts.has(wk) });
    const draw = draws.get(wk);
    if (draw) {
      const stored = (draw.pool || []).map((p) => ({ q: p.q, c: p.c })).sort((x, y) => (x.q < y.q ? -1 : 1));
      const fact = drawFacts.get(wk);
      const rebuilt = fact ? pool.poolOfDraw(factRows.filter((r) => r.SK >= start && r.SK <= end), wk, fact.payload) : null;
      const loose = rebuilt || (fact ? pool.poolOfDraw(factRows.filter((r) => r.SK >= start && r.SK <= end), wk, fact.payload, { exactClusters: false }) : null);
      const derived = rebuilt ? rebuilt.pool.map((q) => ({ q: q.qid, c: q.clusterKey })).sort((x, y) => (x.q < y.q ? -1 : 1)) : [];
      out.drawn.push({
        weekId: wk, storedEligible: draw.eligible, storedPool: stored.length, derivedPool: derived.length, leadMaxThatReproducesTheDraw: rebuilt ? rebuilt.leadMax : null,
        poolEqual: Boolean(rebuilt) && sameJson(stored, derived), picksReproduced: Boolean(rebuilt),
        ...(!rebuilt ? { picksReproducedIgnoringClusterKeys: Boolean(loose) } : {}),
      });
    }
  }
  out.identical = !out.watch.differing && out.weeks.every((w) => !w.differing) && out.drawn.every((d) => d.poolEqual || d.picksReproducedIgnoringClusterKeys);
  return out;
}

async function main() {
  const { values } = parseArgs({ options: { days: { type: 'string' }, 'facts-dir': { type: 'string' } } });
  const today = new Date().toISOString().slice(0, 10);
  const days = world.eachDay(world.addDays(today, 1 - Number(values.days || 120)), today);
  const { DynamoDBClient } = requireSdk('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, ScanCommand, GetCommand } = requireSdk('@aws-sdk/lib-dynamodb');
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));

  const rows = [];
  let ExclusiveStartKey;
  do {
    const r = await ddb.send(new ScanCommand({ TableName: TABLE, FilterExpression: 'begins_with(PK, :p) AND attribute_exists(questionSchema)', ExpressionAttributeValues: { ':p': 'PRED#' }, ExclusiveStartKey }));
    rows.push(...(r.Items || []));
    ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  let readLines;
  let readRun;
  if (values['facts-dir']) {
    const dir = values['facts-dir'];
    readLines = async (d) => { const f = path.join(dir, 'record/facts', `${d}.jsonl`); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; };
    readRun = async (d) => { const f = path.join(dir, 'record/runs', `${d}.json`); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; };
  } else {
    const s3sdk = requireSdk('@aws-sdk/client-s3');
    const { makeS3Json } = require('../../shared/src/s3json.js');
    const s3json = makeS3Json({ client: new s3sdk.S3Client({ region: REGION }), GetObjectCommand: s3sdk.GetObjectCommand, PutObjectCommand: s3sdk.PutObjectCommand, bucket: BUCKET });
    readLines = async (d) => (await s3json.getLines(`record/facts/${d}.jsonl`)).lines;
    readRun = (d) => s3json.getJson(`record/runs/${d}.json`);
  }
  const facts = [];
  const runs = new Map();
  for (const d of days) {
    facts.push(...(await readLines(d)));
    const run = await readRun(d);
    if (run) runs.set(d, run.status);
  }
  const draws = new Map();
  for (const wk of facts.filter((f) => f.kind === 'question_draw').map((f) => f.payload.weekId)) {
    const r = await ddb.send(new GetCommand({ TableName: TABLE, Key: { PK: `SAMPLE#${wk}`, SK: 'DRAW' } }));
    if (r.Item) draws.set(wk, r.Item);
  }
  const result = check({ rows, facts, runs, draws, today });
  console.log(JSON.stringify({ today, predRowsWithQuestions: rows.length, forecastFacts: facts.filter((f) => f.kind === 'forecast_drawn').length, ...result }, null, 2));
  return result.identical ? 0 : 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((code) => process.exit(code)).catch((e) => { console.error(e.message); process.exit(1); });
