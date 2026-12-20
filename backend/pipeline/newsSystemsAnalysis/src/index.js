'use strict';

const archive = require('./_shared/archiveEntries');
const archiveReads = require('./_shared/archiveReads');
const { isCountryName } = require('./_shared/placeFilter');
const { chat, failIfCutOff, stripCodeFence, providerKey } = require('./_shared/llm');
const { pickSpreadEntries } = require('./spreadEntries');
const { buildWebIndex } = require('./webRecords');
const { writeLinkNotes } = require('./recordNotes');
const NR = require('./_shared/noteReads');
const src = NR.lambdaSource();
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand } = require('@aws-sdk/lib-dynamodb');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');

const REGION = process.env.AWS_REGION || 'ap-northeast-1';
const GROK_MODEL = process.env.GROK_MODEL || 'deepseek-v4-pro';
const { varName: GROK_KEY_VAR, key: GROK_KEY } = providerKey(GROK_MODEL, { env: process.env });
const MAX_TOKENS = parseInt(process.env.MAX_TOKENS || '3000', 10);
const TEMPERATURE = Number(process.env.TEMPERATURE || '0.3');

const WORLD_BUCKET = process.env.WORLD_BUCKET || 'globalperspective-world-280362093938';
const TOPICS_TABLE = process.env.TOPICS_DDB_TABLE;
const SUMMARY_TABLE = process.env.SUMMARIZE_PREDICT_TABLE;

const TEST_COUNTRIES = process.env.SYSTEMS_TEST_COUNTRIES
  ? process.env.SYSTEMS_TEST_COUNTRIES.split(',').map(s => s.trim()).filter(Boolean)
  : null;

const SYSTEMS_PK_PREFIX = 'SYSTEMS#';
const SYSTEMS_SK = 'SYSTEMS_ANALYSIS';
const THREAD_PK_PREFIX = 'THREAD#';
const THREAD_SK = 'THREAD_ANALYSIS';
const SYSTEMS_TTL_DAYS = 14;
const MAX_COUNTRIES = parseInt(process.env.SYSTEMS_TOP_N || '5', 10);
const ARCHIVE_DAYS = 30;
const ENTRIES_INBOX_PREFIX = process.env.ENTRIES_INBOX_PREFIX || '';
const ARCHIVE_READS = process.env.ARCHIVE_READS;
const MAX_THREADS_PER_COUNTRY = 15;
const MAX_EDGES_PER_NODE = 3;

const ddbClient = new DynamoDBClient({ region: REGION });
const ddb = DynamoDBDocumentClient.from(ddbClient, { marshallOptions: { removeUndefinedValues: true } });
const s3 = new S3Client({ region: REGION });

exports.handler = async (event = {}) => {
  src.reset();
  const runStart = new Date().toISOString();
  const RUN_ID = runStart;
  console.log('Systems analysis started');

  if (!TOPICS_TABLE || !SUMMARY_TABLE) {
    console.error('Missing table configuration');
    return { statusCode: 500, body: 'Missing table config' };
  }
  if (!GROK_KEY) {
    console.error(`Missing ${GROK_KEY_VAR}`);
    return { statusCode: 500, body: 'Missing API key' };
  }

  const entries = await readArchiveEntries(ARCHIVE_DAYS);
  console.log(`Loaded ${entries.length} archive entries across ${ARCHIVE_DAYS} days`);

  const threadAnalyses = await loadThreadAnalyses(entries);
  console.log(`Loaded ${Object.keys(threadAnalyses).length} thread analyses`);

  const countries = groupByCountry(entries, threadAnalyses);
  console.log(`Found ${countries.length} eligible countries`);

  const only = Array.isArray(event && event.countries) && event.countries.length ? event.countries : TEST_COUNTRIES;
  const targets = only
    ? countries.filter(c => only.includes(c.countryName))
    : countries.slice(0, MAX_COUNTRIES);

  console.log(`Analyzing: ${targets.map(c => c.countryName).join(', ')}`);

  const excluded = [...new Set(entries.flatMap(e => e.regions || []))].filter(n => !isCountryName(n));
  if (excluded.length) console.log(`Excluded (not real countries): ${excluded.join(', ')}`);
  if (event && event.dryRun) {
    console.log('DRY RUN (no LLM, no writes)');
    const prompts = targets.map(c => { const p = buildSystemsPrompt(c); return { country: c.countryName, threads: c.threads.length, chars: p.length, approxTokens: Math.round(p.length / 4), shownEntries: c.threads.reduce((n, t) => n + t.shown.length, 0) }; });
    const rows = await readAllSystemsRows();
    const { index } = buildWebIndex({ rows, entries, now: new Date(), targets: targets.map(c => c.countryName), runId: 'dry-run', isCountry: isCountryName });
    return { statusCode: 200, dryRun: true, eligible: countries.length, targets: targets.map(c => c.countryName), excluded, prompts, coverage: index.coverage, websUsed: index.websUsed, webHistoryKey: webHistoryKey(new Date()) };
  }

  let generated = 0;
  let failed = 0;
  const written = new Set();

  for (const country of targets) {
    try {
      const graph = await generateSystemsAnalysis(country);
      await writeAnalysis(country.countryName, graph, country);
      written.add(country.countryName);
      generated++;
      console.log(`Systems analysis done for ${country.countryName}: ${graph.nodes.length} nodes, ${graph.edges.length} edges`);
    } catch (err) {
      failed++;
      console.error(`Failed for ${country.countryName}:`, err.message);
    }
  }

  let coverage = null;
  try {
    const rows = await readAllSystemsRows();
    const now = new Date();
    const runId = `web-${now.toISOString()}`;
    await writeLinkNotes({ rows: rows.filter(r => written.has(r.countryName) && r.generatedAt >= runStart), entries, model: GROK_MODEL, runId: RUN_ID });
    const { index, records } = buildWebIndex({ rows, entries, now, targets: targets.map(c => c.countryName), runId, isCountry: isCountryName });
    await writeWebRecords(index, records);
    coverage = index.coverage;
    try {
      await writeWebHistory(now, JSON.stringify({ runId, generatedAt: now.toISOString(), index, records, webs: rows }));
    } catch (err) {
      console.error('Web history write failed:', err.message);
    }
    console.log(`WEB coverage ${JSON.stringify(coverage)}; ${records.length} story records, ${index.links.length} causal links, ${index.shared.length} shared-actor links`);
  } catch (err) {
    console.error('Web index build failed (the country webs themselves were written):', err.message);
  }

  const summary = `Systems analysis complete: ${generated} generated, ${failed} failed`;
  console.log(summary);
  return { statusCode: 200, body: summary, coverage };
};

function utcDateParts(date) {
  return {
    y: date.getUTCFullYear(),
    m: String(date.getUTCMonth() + 1).padStart(2, '0'),
    d: String(date.getUTCDate()).padStart(2, '0'),
  };
}

function webHistoryKey(date) {
  const { y, m, d } = utcDateParts(date);
  return `web/${y}/${m}/${d}.json`;
}

function readArchiveEntries(days) {
  return archive.readArchiveEntries({
    days,
    getRow: archiveReads.archiveRowReader({
      mode: ARCHIVE_READS, prefix: ENTRIES_INBOX_PREFIX, readDay: archiveReads.s3EntriesDay(ENTRIES_INBOX_PREFIX),
      ddbGetRow: (key) => ddb.send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id: key } })),
    }),
    project: (e, date) => ({
      topicId: e.topicId,
      threadId: e.threadId || null,
      title: e.title,
      date,
      regions: e.regions || [],
      sources: (e.sources || []).map(s => ({ url: s && s.url })),
      category: (e.category || 'other').toLowerCase(),
    }),
  });
}

async function loadThreadAnalyses(entries) {
  const threadIds = [...new Set(entries.map(e => e.threadId).filter(Boolean))];
  const analyses = {};

  await Promise.all(threadIds.map(async (threadId) => {
    try {
      const Item = await src.via(`threadAnalysis ${threadId}`, async () => {
        const { Item: row } = await ddb.send(new GetCommand({
          TableName: SUMMARY_TABLE,
          Key: { PK: `${THREAD_PK_PREFIX}${threadId}`, SK: THREAD_SK },
        }));
        return row || null;
      }, async () => {
        const row = NR.storyAnalysis(await src.notes.all('story_analysis'), threadId);
        return row ? { PK: `${THREAD_PK_PREFIX}${threadId}`, SK: THREAD_SK, ...row } : null;
      });
      if (Item) analyses[threadId] = Item;
    } catch {}
  }));

  return analyses;
}

function groupByCountry(entries, threadAnalyses) {
  const countryMap = {};

  for (const entry of entries) {
    for (const region of (entry.regions || [])) {
      if (!countryMap[region]) {
        countryMap[region] = { countryName: region, entries: [], threadIds: new Set() };
      }
      countryMap[region].entries.push(entry);
      if (entry.threadId) countryMap[region].threadIds.add(entry.threadId);
    }
  }

  return Object.values(countryMap)
    .filter(c => isCountryName(c.countryName))
    .filter(c => c.entries.length >= 4)
    .map(c => {
      const threadIds = [...c.threadIds];

      const threads = threadIds
        .map(tid => {
          const threadEntries = c.entries.filter(e => e.threadId === tid);
          if (threadEntries.length < 2) return null;
          const analysis = threadAnalyses[tid] || null;

          const dateCounts = {};
          for (const e of threadEntries) dateCounts[e.date] = (dateCounts[e.date] || 0) + 1;
          const peakDate = Object.entries(dateCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || threadEntries[0].date;

          return {
            threadId: tid,
            category: threadEntries[0].category,
            peakDate,
            entryCount: threadEntries.length,
            title: analysis?.threadTitle || threadEntries[threadEntries.length - 1]?.title || 'Unknown',
            topicIds: threadEntries.map(e => e.topicId).filter(Boolean),
            shown: pickSpreadEntries(threadEntries),
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.entryCount - a.entryCount)
        .slice(0, MAX_THREADS_PER_COUNTRY);

      const allTopicIds = new Set(c.entries.map(e => e.topicId).filter(Boolean));

      const shownById = {};
      const aliasToId = {};
      let n = 0;
      for (const t of threads) {
        for (const e of t.shown) {
          n++;
          e.code = `E${n}`;
          shownById[e.topicId] = e;
          aliasToId[e.code] = e.topicId;
        }
      }
      return {
        countryName: c.countryName,
        totalArticles: c.entries.length,
        threads,
        allTopicIds: [...allTopicIds],
        shownById,
        aliasToId,
      };
    })
    .filter(c => c.threads.length >= 2)
    .sort((a, b) => b.totalArticles - a.totalArticles);
}

function buildSystemsPrompt(country) {
  const threadList = country.threads.map((t, i) =>
    `[${i + 1}] threadId: "${t.threadId}"
     category: ${t.category}
     peakDate: ${t.peakDate}
     entryCount: ${t.entryCount}
     title: "${t.title}"
     dated entries (${t.shown.length} of ${t.entryCount}, spread over the story, oldest to newest; cite ONLY these codes):
${t.shown.map(e => `       ${e.code} | ${e.date} | ${e.title}`).join('\n')}`
  ).join('\n\n');

  const todayStr = new Date().toISOString().slice(0, 10);

  return `You are analyzing causal relationships between news story threads in ${country.countryName} over the past 30 days (today: ${todayStr}).

You will receive a list of story threads. Your job: identify CAUSAL LINKS where one story plausibly caused, accelerated, or shaped another.

Think about second-order effects: economic shocks → social unrest → political change. Climate events → food prices → migration. Military escalation → economic sanctions → business disruption. These cross-category links are the most valuable to find.

=== STORY THREADS IN ${country.countryName.toUpperCase()} ===

${threadList}

=== END OF THREADS ===

HARD RULES — VIOLATIONS WILL BE REJECTED:
1. "nodes" must include ONLY threadIds listed above. Do not add, rename, or invent threadIds.
2. "edges.from" and "edges.to" must BOTH be threadIds from your nodes list.
3. "edges.citedEntries" must contain ONLY the entry codes (like "E12", the first column) shown in the dated entries lists above; write the code alone, nothing else. Use the dates to judge order and lag. No invented codes.
4. Every edge MUST have at least 1 cited entry. Edges without citations will be deleted.
5. Do NOT cite external knowledge. Every claim must trace back to the threads provided.
6. If you see no genuine causal relationship, return an empty edges array. That is better than inventing links.

CONFIDENCE LEVELS (use these exactly):
- "weak"   = plausible connection, inferential, less than 2 cited entries supporting it
- "medium" = named mechanism + at least 2 cited entries spanning at least 7 days
- "strong" = named mechanism + at least 3 cited entries + observable transmission (prices, protests, votes, statements)

CAUSAL DIRECTION: "from" = cause, "to" = effect. lagDays = days from cause's peakDate to effect's peakDate (can be negative if effect preceded cause in the archive, indicating reverse causation or co-movement). Must be between -90 and 90.

ACTORS: for EVERY node, list 3-8 canonical named entities central to that thread — countries, leaders, organizations, armed groups, chokepoints/places, or key commodities (e.g. "Israel", "Hezbollah", "Strait of Hormuz", "Benjamin Netanyahu", "crude oil"). Use canonical names (no abbreviations, no duplicates). Be SPECIFIC — these are used to link related stories, so prefer "Strait of Hormuz" over "the region". It is fine (expected) to include ${country.countryName} itself, but always add the other specific actors too.

Return ONLY this JSON structure — no commentary, no markdown:

{
  "nodes": [
    {
      "threadId": "<exact threadId from above>",
      "category": "<category>",
      "peakDate": "<YYYY-MM-DD>",
      "actors": ["<canonical entity>", "<canonical entity>", "..."],
      "summary": "<1 sentence describing the thread's core development>"
    }
  ],
  "edges": [
    {
      "from": "<threadId>",
      "to": "<threadId>",
      "lagDays": <integer -90 to 90>,
      "mechanism": "<1-2 sentences describing the transmission channel — be specific about actors, prices, or events>",
      "confidence": "weak|medium|strong",
      "citedEntries": ["<entry code such as E12>", ...]
    }
  ]
}`;
}

const MAX_ACTORS_PER_NODE = 8;
function normalizeActors(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const a of raw) {
    if (typeof a !== 'string') continue;
    const disp = a.replace(/\s+/g, ' ').trim();
    if (!disp) continue;
    const key = disp.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(disp);
    if (out.length >= MAX_ACTORS_PER_NODE) break;
  }
  return out;
}

function validateGraph(parsed, country) {
  const validThreadIds = new Set(country.threads.map(t => t.threadId));
  const shownById = country.shownById || null;
  const aliasToId = country.aliasToId || null;
  const validTopicIds = new Set(shownById ? Object.keys(shownById) : country.allTopicIds);

  const nodes = (parsed.nodes || []).filter(n => {
    if (!validThreadIds.has(n.threadId)) {
      console.warn(`Dropping node with unknown threadId: ${n.threadId}`);
      return false;
    }
    return true;
  });
  for (const n of nodes) n.actors = normalizeActors(n.actors);
  const validNodeIds = new Set(nodes.map(n => n.threadId));

  const edgesPerNode = {};
  const edges = (parsed.edges || []).filter(e => {
    if (!validNodeIds.has(e.from)) { console.warn(`Edge dropped: unknown from=${e.from}`); return false; }
    if (!validNodeIds.has(e.to))   { console.warn(`Edge dropped: unknown to=${e.to}`); return false; }
    if (e.from === e.to)           { console.warn(`Edge dropped: self-loop on ${e.from}`); return false; }

    const toId = (raw) => {
      const str = String(raw == null ? '' : raw).trim();
      const m = /^E\d+/.exec(str);
      if (aliasToId && m && aliasToId[m[0]]) return aliasToId[m[0]];
      return str;
    };
    const validCited = [...new Set((e.citedEntries || []).map(toId))].filter(id => {
      if (!validTopicIds.has(id)) { console.warn(`Dropping unknown citedEntry: ${id}`); return false; }
      return true;
    });
    if (validCited.length === 0) { console.warn(`Edge dropped: no valid citations for ${e.from}→${e.to}`); return false; }
    e.citedEntries = validCited;
    if (shownById) e.cited = validCited.map(id => ({ topicId: id, date: shownById[id].date, title: shownById[id].title }));

    e.lagDays = Math.max(-90, Math.min(90, parseInt(e.lagDays) || 0));

    if (e.confidence === 'strong' && validCited.length < 3) e.confidence = 'medium';
    if (e.confidence === 'medium' && validCited.length < 2) e.confidence = 'weak';

    e.class = 'causal';
    e.relation = 'inferred_influence';

    edgesPerNode[e.from] = (edgesPerNode[e.from] || 0) + 1;
    if (edgesPerNode[e.from] > MAX_EDGES_PER_NODE) {
      console.warn(`Edge dropped: node ${e.from} exceeded max edges`);
      return false;
    }

    return true;
  });

  return { nodes, edges };
}

const BACKBONE_MAX_DEGREE = 4;
const AMBIENT_FRACTION = 0.6;

function buildBackboneEdges(nodes, countryName) {
  const n = nodes.length;
  if (n < 2) return [];

  const df = {};
  const actorSets = nodes.map(nd => {
    const m = new Map();
    for (const a of (nd.actors || [])) m.set(a.toLowerCase(), a);
    for (const key of m.keys()) df[key] = (df[key] || 0) + 1;
    return m;
  });

  const ambientThreshold = Math.max(2, Math.ceil(AMBIENT_FRACTION * n));
  const countryKey = (countryName || '').toLowerCase();
  const isAmbient = (key) => key === countryKey || df[key] >= ambientThreshold;

  const candidates = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const shared = [];
      for (const [key, disp] of actorSets[i]) {
        if (actorSets[j].has(key) && !isAmbient(key)) shared.push(disp);
      }
      if (shared.length === 0) continue;
      const a = nodes[i], b = nodes[j];
      const [from, to] = (a.peakDate || '') <= (b.peakDate || '') ? [a, b] : [b, a];
      candidates.push({
        from: from.threadId,
        to: to.threadId,
        class: 'backbone',
        relation: 'shared_actor',
        sharedActors: shared,
        weight: shared.length,
        directed: false,
      });
    }
  }

  candidates.sort((x, y) => y.weight - x.weight);
  const deg = {};
  const kept = [];
  for (const e of candidates) {
    if ((deg[e.from] || 0) >= BACKBONE_MAX_DEGREE || (deg[e.to] || 0) >= BACKBONE_MAX_DEGREE) continue;
    kept.push(e);
    deg[e.from] = (deg[e.from] || 0) + 1;
    deg[e.to] = (deg[e.to] || 0) + 1;
  }
  return kept;
}

async function generateSystemsAnalysis(country) {
  const prompt = buildSystemsPrompt(country);
  const { content } = await invokeGrok(prompt, country.countryName);
  const cleaned = stripCodeFence(content);

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Failed to parse Grok response: ${err.message}\nRaw: ${cleaned.slice(0, 300)}`);
  }

  const graph = validateGraph(parsed, country);

  graph.backbone = buildBackboneEdges(graph.nodes, country.countryName);

  console.log(`  Raw: ${parsed.nodes?.length || 0} nodes, ${parsed.edges?.length || 0} edges → Valid: ${graph.nodes.length} nodes, ${graph.edges.length} causal edges, ${graph.backbone.length} backbone edges`);

  return graph;
}

async function readAllSystemsRows() {
  const rows = [];
  let ExclusiveStartKey;
  do {
    const r = await ddb.send(new ScanCommand({
      TableName: SUMMARY_TABLE,
      FilterExpression: 'begins_with(PK, :p) AND SK = :s',
      ExpressionAttributeValues: { ':p': SYSTEMS_PK_PREFIX, ':s': SYSTEMS_SK },
      ProjectionExpression: 'countryName, nodes, edges, backbone, generatedAt',
      ExclusiveStartKey,
    }));
    rows.push(...(r.Items || []));
    ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return rows;
}

async function writeWebRecords(index, records) {
  await ddb.send(new PutCommand({ TableName: SUMMARY_TABLE, Item: { PK: 'WEB#INDEX', SK: 'LATEST', ...index } }));
  for (const r of records) {
    await ddb.send(new PutCommand({ TableName: SUMMARY_TABLE, Item: { PK: `${THREAD_PK_PREFIX}${r.threadId}`, SK: 'WEB', ...r } }));
  }
}

async function writeWebHistory(now, body) {
  for (const Key of [webHistoryKey(now), 'web/latest.json']) {
    await s3.send(new PutObjectCommand({ Bucket: WORLD_BUCKET, Key, Body: body, ContentType: 'application/json' }));
  }
}

async function writeAnalysis(countryName, graph, country) {
  const ttl = Math.floor(Date.now() / 1000) + SYSTEMS_TTL_DAYS * 86400;

  await ddb.send(new PutCommand({
    TableName: SUMMARY_TABLE,
    Item: {
      PK: `${SYSTEMS_PK_PREFIX}${countryName}`,
      SK: SYSTEMS_SK,
      countryName,
      nodes: graph.nodes,
      edges: graph.edges,
      backbone: graph.backbone || [],
      totalArticles: country.totalArticles,
      threadCount: country.threads.length,
      generatedAt: new Date().toISOString(),
      model: GROK_MODEL,
      ttl,
    },
  }));
}

async function invokeGrok(prompt, item) {
  const r = await chat({
    step: 'systems_web',
    model: GROK_MODEL,
    system: 'You are a causal analysis engine. Return only valid JSON. No markdown, no commentary.',
    user: prompt,
    maxTokens: MAX_TOKENS,
    temperature: TEMPERATURE,
    json: true,
  });
  failIfCutOff(r, item);
  return r;
}

module.exports.groupByCountry = groupByCountry;
module.exports.buildBackboneEdges = buildBackboneEdges;
module.exports.normalizeActors = normalizeActors;
module.exports.buildSystemsPrompt = buildSystemsPrompt;
module.exports.validateGraph = validateGraph;
module.exports.webHistoryKey = webHistoryKey;
module.exports.loadThreadAnalyses = loadThreadAnalyses;
