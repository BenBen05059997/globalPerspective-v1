'use strict';

const archive = require('./_shared/archiveEntries');
const archiveReads = require('./_shared/archiveReads');
const { chat, failIfCutOff, stripCodeFence, providerKey } = require('./_shared/llm');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand } = require('@aws-sdk/lib-dynamodb');
const { normalizeDimensions, deriveRisk, clampScore } = require('./_shared/riskDimensions');
const policy = require('./threadPolicy');
const { writeStoryNote } = require('./recordNotes');

const REGION = process.env.AWS_REGION || 'ap-northeast-1';
const GROK_MODEL = process.env.GROK_MODEL || 'deepseek-flash'; // fallback only; the env sets the live model
const { varName: GROK_KEY_VAR, key: GROK_KEY } = providerKey(GROK_MODEL, { env: process.env });
const MAX_TOKENS = parseInt(process.env.MAX_TOKENS || '3500', 10);
const TEMPERATURE = Number(process.env.TEMPERATURE || '0.2');
const TOP_P = Number(process.env.TOP_P || '0.9');

const TOPICS_TABLE = process.env.TOPICS_DDB_TABLE;
const SUMMARY_TABLE = process.env.SUMMARIZE_PREDICT_TABLE;

const THREAD_PK_PREFIX = 'THREAD#';
const THREAD_SK = 'THREAD_ANALYSIS';
const THREAD_TTL_DAYS = 90;
const MAX_THREADS = parseInt(process.env.MAX_THREADS || '10', 10);
const ARCHIVE_DAYS = 30;
// Where the archive window is read from (decision 0035 step 5d): ddb (default) | inbox (record/inbox/entries/ under ENTRIES_INBOX_PREFIX) | compare.
const ENTRIES_INBOX_PREFIX = process.env.ENTRIES_INBOX_PREFIX || '';
const ARCHIVE_READS = process.env.ARCHIVE_READS;

const ddbClient = new DynamoDBClient({ region: REGION });
const ddb = DynamoDBDocumentClient.from(ddbClient, { marshallOptions: { removeUndefinedValues: true } });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const INTER_CALL_DELAY_MS = parseInt(process.env.INTER_CALL_DELAY_MS || '0', 10);

exports.handler = async (event = {}) => {
  const dryRun = Boolean(event && event.dryRun);
  const runId = new Date().toISOString();
  console.log(`Thread analysis started${dryRun ? ' (DRY RUN: no LLM, no writes)' : ''}`);

  if (!TOPICS_TABLE || !SUMMARY_TABLE) {
    console.error('Missing table configuration: TOPICS_DDB_TABLE or SUMMARIZE_PREDICT_TABLE');
    return { statusCode: 500, body: 'Missing table config' };
  }

  if (!GROK_KEY) {
    console.error(`Missing ${GROK_KEY_VAR}`);
    return { statusCode: 500, body: 'Missing API key' };
  }

  const entries = await readArchiveEntries(ARCHIVE_DAYS);
  console.log(`Loaded ${entries.length} archive entries across ${ARCHIVE_DAYS} days`);

  const threads = groupByThread(entries);
  console.log(`Found ${threads.length} threads with 2+ entries`);

  const existingByThread = {};
  for (const t of threads) existingByThread[t.threadId] = await readExistingAnalysis(t.threadId);
  const plan = policy.selectThreads({ threads, existingByThread, maxThreads: MAX_THREADS });
  for (const p of plan) console.log(`[thread] ${p.threadId} | ${p.entries} entries | newest ${p.newest} | ${p.run ? 'ANALYSE' : 'skip'} | ${p.reason}${p.detail ? ` (${p.detail})` : ''}`);

  if (dryRun) {
    const counts = plan.reduce((a, p) => { const k = `${p.run ? 'analyse' : 'skip'}:${p.reason}`; a[k] = (a[k] || 0) + 1; return a; }, {});
    return { statusCode: 200, dryRun: true, threads: threads.length, counts, plan };
  }

  const byId = Object.fromEntries(threads.map((t) => [t.threadId, t]));
  let generated = 0;
  let skipped = plan.filter((p) => !p.run).length;
  let failed = 0;

  for (const p of plan.filter((x) => x.run)) {
    const thread = byId[p.threadId];
    try {
      if (INTER_CALL_DELAY_MS > 0 && generated + failed > 0) await sleep(INTER_CALL_DELAY_MS);
      const analysis = await generateThreadAnalysis(thread, existingByThread[thread.threadId]);
      const item = await writeAnalysis(thread.threadId, analysis, thread.entries.length, policy.entryIds(thread), policy.threadIso3(thread.entries));
      await writeStoryNote({ item, entries: thread.entries, runId });
      generated++;
      console.log(`Generated analysis for ${thread.threadId} [${p.reason}] (${thread.entries.length} entries, ${analysis.modelId})`);
    } catch (err) {
      failed++;
      console.error(`Failed to analyze ${thread.threadId}:`, err.message);
    }
  }

  const summary = `Thread analysis complete: ${generated} generated, ${skipped} skipped (no new events / over cap), ${failed} failed`;
  console.log(summary);
  return { statusCode: 200, body: summary };
};

function readArchiveEntries(days) {
  return archive.readArchiveEntries({
    days,
    getRow: archiveReads.archiveRowReader({
      mode: ARCHIVE_READS, prefix: ENTRIES_INBOX_PREFIX, readDay: archiveReads.s3EntriesDay(ENTRIES_INBOX_PREFIX),
      ddbGetRow: (key) => ddb.send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id: key } })),
    }),
    project: (e, date) => (e.threadId ? {
      topicId: e.topicId,
      threadId: e.threadId,
      title: e.title,
      date,
      regions: e.regions || [],
      category: e.category || '',
      sources: e.sources || [],
      ai: e.ai || {},
    } : null),
  });
}

function groupByThread(entries) {
  const map = {};
  for (const e of entries) {
    if (!map[e.threadId]) map[e.threadId] = [];
    map[e.threadId].push(e);
  }

  return Object.entries(map)
    .filter(([, arr]) => arr.length >= 2)
    .map(([threadId, arr]) => {
      arr.sort((a, b) => a.date.localeCompare(b.date));
      return { threadId, entries: arr };
    })
    .sort((a, b) => b.entries.length - a.entries.length);
}

async function readExistingAnalysis(threadId) {
  try {
    const { Item } = await ddb.send(new GetCommand({
      TableName: SUMMARY_TABLE,
      Key: { PK: `${THREAD_PK_PREFIX}${threadId}`, SK: THREAD_SK },
    }));
    return Item || null;
  } catch {
    return null;
  }
}

/** `existing` = the stored THREAD_ANALYSIS item or null: its short titles are kept, the model writes only the missing ones (threadPolicy). */
async function generateThreadAnalysis(thread, existing = null) {
  const toTitle = policy.entriesToTitle(thread, existing);
  const titleIds = toTitle.map((e) => `"${e.topicId}"`).join(', ');
  // Build rich entry context: full summaries, individual AI insights, source outlets
  const entryLines = thread.entries.map((e, i) => {
    const regions = (e.regions || []).join(', ') || 'Unknown';
    const outlets = (e.sources || [])
      .map(s => s.source || s.title || '').filter(Boolean).slice(0, 5).join(', ');
    const summary = e.ai?.summary
      ? `\n  Summary: ${e.ai.summary}`
      : '';
    const prediction = e.ai?.prediction
      ? `\n  Initial prediction: ${e.ai.prediction.slice(0, 250)}`
      : '';
    const trace = e.ai?.trace_cause
      ? `\n  Root cause note: ${e.ai.trace_cause.slice(0, 200)}`
      : '';
    const sourceStr = outlets ? `\n  Covered by: ${outlets}` : '';
    return `Entry ${i + 1} (${e.date}):\n  Title: ${e.title}\n  Regions: ${regions}${sourceStr}${summary}${prediction}${trace}`;
  }).join('\n\n');

  const prompt = `You are a narrative intelligence analyst writing for a sophisticated global news platform. Below are entries from a multi-day news thread, listed chronologically.

=== THREAD ENTRIES ===
${entryLines}

Generate a JSON object with exactly these fields:

1. "threadTitle": A sharp, journalistic title for the overall thread (6-10 words, no clickbait, no colons).

2. "entryShortTitles": ${toTitle.length
    ? `Array of objects {topicId, shortTitle}, one for each of these ${toTitle.length} entries and no others, where shortTitle is a 6-10 word micro-headline capturing that entry's specific new development. A topicId is the entry's title plus a number. Use these topicIds: ${titleIds}`
    : 'An empty array [].'}

3. "storyArc": 2-3 paragraphs in analytical journalism style explaining how this story evolved. Include specific dates, key turning points, and the progression from the initial trigger to the latest development. Show the arc — how intensity, scope, or actors changed over time. Write in past tense like a coherent story, not a bullet list.

4. "trajectory": 2 paragraphs on where this story is concretely heading. Name specific actors, institutions, or regions to watch next. Identify 2-3 scenarios (most likely first) with rough timeframes (days/weeks/months). Ground predictions in the entry pattern — avoid vague language like "tensions may rise."

5. "rootCauseChain": 2 paragraphs tracing the story back through three layers: (a) the immediate trigger in the first entry, (b) the medium-term political/economic/social condition that enabled it, and (c) the deeper structural or historical factor. Name specific actors, policies, or events at each layer.

6. "watchQuestions": Array of exactly 3 strings — specific, actionable questions a reader should watch for in the coming days or weeks. Name specific actors, countries, institutions, or upcoming deadlines. Avoid vague questions like "Will tensions rise?". Good example: "Will the ECB raise rates at its June meeting given this inflation data?" Each string must end with "?".

7. "inflectionTopicId": The topicId of the single entry that represents the narrative inflection point — the event that most clearly changed the story's direction, confirmed a hypothesis, or crossed a threshold. If no clear inflection exists, return null. Must be one of these topicIds or null: ${thread.entries.map(e => `"${e.topicId}"`).join(', ')}

8. "dimensions": Object scoring THIS thread's current risk across four INDEPENDENT axes. For each axis provide {"score": integer 0-100, "why": ONE sentence citing the specific development in this thread that justifies the score} — or null when the thread gives genuinely no signal for that axis. Be sparing — use null rather than a filler mid-number. Axes: "conflict" (armed violence, military operations, armed-actor intensity), "political" (institutional stability, governance, legitimacy, unrest), "economic" (financial stress, sanctions, market disruption), "humanitarian" (displacement, civilian harm, disaster). Per-axis calibration: 0-24 = low, 25-49 = moderate, 50-74 = elevated, 75-100 = severe. (riskScore is derived from these — do NOT output it separately.)

9. "sentiment": Float from -1.0 to 1.0 measuring the overall emotional valence of coverage. -1.0 = highly alarming/negative (war, atrocity, collapse), 0.0 = neutral/factual reporting, +1.0 = highly positive (resolution, breakthrough, recovery). One decimal place. Most geopolitical threads will be in -0.8 to 0.0 range.

10. "keyActors": Array of up to 5 objects — the most frequently mentioned named individuals or institutions across all entries. Each object: {"name": full name, "role": their institutional role and country (e.g. "Argentina · Economy Minister"), "mentionCount": approximate number of times they appear across all entries combined}. Sort by mentionCount descending. Do NOT include country names as actors — only named people or named institutions.

Return ONLY valid JSON. No markdown fences, no commentary, no extra keys.`;

  const r = await chat({ step: 'thread_analysis', model: GROK_MODEL, user: prompt, maxTokens: MAX_TOKENS, temperature: TEMPERATURE, topP: TOP_P, json: true });
  // A cut-off answer is half a JSON object: say so, instead of the parse error it would end in.
  failIfCutOff(r, thread.threadId, `${r.usage?.completion_tokens ?? '?'} of ${MAX_TOKENS} tokens, ${thread.entries.length} entries, ${toTitle.length} short titles asked`);
  const cleaned = stripCodeFence(r.content, { trailingCommas: true });

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Failed to parse Grok response as JSON: ${err.message}\nRaw: ${cleaned.slice(0, 200)}`);
  }

  if (!parsed.threadTitle || !parsed.storyArc) {
    throw new Error(`Missing required fields in response: ${Object.keys(parsed).join(', ')}`);
  }

  return { ...parsed, entryShortTitles: policy.mergeShortTitles(thread, existing, toTitle, parsed.entryShortTitles), modelId: r.model, latencyMs: r.latencyMs };
}

async function writeAnalysis(threadId, analysis, entryCount, entryTopicIds = [], iso3 = []) {
  const ttl = Math.floor(Date.now() / 1000) + THREAD_TTL_DAYS * 86400;

  // Scoring v2: derive riskScore from the dimensions vector (worst axis); fall
  // back to a legacy riskScore if a transitional response omits dimensions.
  const dimensions = normalizeDimensions(analysis.dimensions);
  let { riskScore, lead } = deriveRisk(dimensions);
  if (riskScore == null && typeof analysis.riskScore === 'number') {
    riskScore = clampScore(analysis.riskScore);
  }

  const item = {
      PK: `${THREAD_PK_PREFIX}${threadId}`,
      SK: THREAD_SK,
      threadId,
      threadTitle: analysis.threadTitle,
      entryShortTitles: analysis.entryShortTitles,
      storyArc: analysis.storyArc,
      trajectory: analysis.trajectory || null,
      rootCauseChain: analysis.rootCauseChain || null,
      watchQuestions: Array.isArray(analysis.watchQuestions) ? analysis.watchQuestions.slice(0, 3) : [],
      inflectionTopicId: analysis.inflectionTopicId || null,
      riskScore,
      dimensions,
      lead,
      sentiment: typeof analysis.sentiment === 'number' ? Math.max(-1, Math.min(1, analysis.sentiment)) : null,
      keyActors: Array.isArray(analysis.keyActors) ? analysis.keyActors.slice(0, 5) : [],
      entryCount,
      entryTopicIds,
      iso3,
      generatedAt: new Date().toISOString(),
      model: analysis.modelId || GROK_MODEL,
      latencyMs: analysis.latencyMs || 0,
      ttl,
  };
  await ddb.send(new PutCommand({ TableName: SUMMARY_TABLE, Item: item }));

  // Point-in-time snapshot for the living-analysis loop (THREAD_HISTORY#<date>): lets
  // newsDriftCorrector diff a thread's read over time. Scalars only (title/trajectory/risk),
  // shorter TTL — mirrors the country HISTORY# pattern.
  const dateKey = new Date().toISOString().slice(0, 10);
  await ddb.send(new PutCommand({
    TableName: SUMMARY_TABLE,
    Item: {
      PK: `${THREAD_PK_PREFIX}${threadId}`,
      SK: `THREAD_HISTORY#${dateKey}`,
      threadId, dateKey,
      threadTitle: analysis.threadTitle,
      trajectory: analysis.trajectory || null,
      riskScore,
      dimensions,
      lead,
      entryCount,
      generatedAt: new Date().toISOString(),
      ttl: Math.floor(Date.now() / 1000) + 60 * 86400,
    },
  }));
  return item;
}
