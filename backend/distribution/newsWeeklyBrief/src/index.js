'use strict';

// newsWeeklyBrief — generates a professional, analyst-grade WEEKLY INTELLIGENCE BRIEF
// by synthesizing the week's already-generated, already-cited analysis (THREAD_ANALYSIS,
// COUNTRY_INTELLIGENCE). The LLM connects + elevates grounded analysis;
// it never mints new facts. Writes the `WEEKLY_BRIEF#<weekKey>` record with `status:'published'`
// (served at once). Runs on the EventBridge rule TriggerWeeklyBrief (Sundays 06:00 UTC).
// To hold a bad brief back, set its status to 'draft' by hand; cli/weekly/review.js then publishes or rejects it.

const archive = require('./_shared/archiveEntries');
const archiveReads = require('./_shared/archiveReads');
const { isCountryName, usableCountryRecord } = require('./_shared/placeFilter');
const { chat, failIfCutOff, stripCodeFence, providerKey } = require('./_shared/llm');
const { iso3List, resolveIso3 } = require('./_shared/resolveIso3');
const { writeBriefNote } = require('./_shared/briefNotes');
const NR = require('./_shared/noteReads');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand } = require('@aws-sdk/lib-dynamodb');

const REGION = process.env.AWS_REGION || 'ap-northeast-1';
// Legacy GROK_* names hold the model id (live: Claude Haiku since 2026-11-16); the fallback is the DeepSeek way back.
const LLM_MODEL = process.env.GROK_MODEL || 'deepseek-v4-pro'; // fallback only; the live env sets GROK_MODEL
const { varName: LLM_KEY_VAR, key: LLM_KEY } = providerKey(LLM_MODEL, { env: process.env });
const MAX_TOKENS = parseInt(process.env.MAX_TOKENS || '3500', 10);
const TEMPERATURE = Number(process.env.TEMPERATURE || '0.3');

const TOPICS_TABLE = process.env.TOPICS_DDB_TABLE;
const SUMMARY_TABLE = process.env.SUMMARIZE_PREDICT_TABLE;

const WEEK_DAYS = 7;
// Where the archive window is read from (decision 0035 step 5d): ddb (default) | inbox (record/inbox/entries/ under ENTRIES_INBOX_PREFIX) | compare.
const ENTRIES_INBOX_PREFIX = process.env.ENTRIES_INBOX_PREFIX || '';
const ARCHIVE_READS = process.env.ARCHIVE_READS;
const TOP_THREADS = parseInt(process.env.WEEKLY_TOP_THREADS || '6', 10);
const TOP_COUNTRIES = parseInt(process.env.WEEKLY_TOP_COUNTRIES || '6', 10);
const BRIEF_TTL_DAYS = 180;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), {
  marshallOptions: { removeUndefinedValues: true },
});

// NOTES_READS (decision 0053): the story analyses and country briefings are read from SummarizeAndPredict (ddb, default), the
// record's notes (notes), or DynamoDB with differences logged [notes-compare] (compare). A failed read still fails the run.
const src = NR.lambdaSource();
const rows = NR.rowReaders(src, (pk, sk) => getRecord(pk, sk));

const generateBrief = async (event = {}) => {
  if (!TOPICS_TABLE || !SUMMARY_TABLE) return fail('Missing table config');
  if (!LLM_KEY) return fail(`Missing LLM key (${LLM_KEY_VAR})`);

  const weekKey = (event.weekKey || new Date().toISOString().slice(0, 10));
  // {mode:'grounded'} or the default 'free' is only logged: both send the same prompt.
  const mode = event.mode === 'grounded' ? 'grounded' : 'free';
  const SK = 'WEEKLY_BRIEF'; // canonical record the serving layer reads
  console.log(`[weekly] generating ${mode} brief for week ending ${weekKey}`);

  const entries = await readArchiveEntries(WEEK_DAYS);
  console.log(`[weekly] ${entries.length} archive entries over ${WEEK_DAYS}d`);
  if (entries.length === 0) return { ok: true, skipped: 'no-archive-entries', weekKey };

  // Top threads this week (by entry count = a coverage/significance proxy).
  const threads = groupByThread(entries).slice(0, TOP_THREADS);
  const threadCtx = [];
  for (const t of threads) {
    const ta = await rows.thread(t.threadId);
    threadCtx.push({ ...t, analysis: ta });
  }

  // Top countries this week (by article volume), enriched with country intelligence.
  const countryCtx = [];
  for (const name of topCountries(entries, TOP_COUNTRIES)) {
    const ci = await rows.country(name);
    if (ci && usableCountryRecord(name, ci)) countryCtx.push({ name, ...ci }); // Batch 3 / F: real + < 30 days old
  }

  // Deterministic risk per thread: thread analysis risk, else max risk of its regions.
  const countryRisk = {};
  for (const c of countryCtx) if (Number.isFinite(Number(c.riskScore))) countryRisk[c.name] = Number(c.riskScore);
  for (const t of threadCtx) {
    const a = t.analysis || {};
    const regionMax = Math.max(0, ...t.regions.map((r) => countryRisk[resolveIso3(r)?.name || r] || 0));
    const score = Number.isFinite(Number(a.riskScore)) ? Number(a.riskScore) : (regionMax > 0 ? regionMax : null);
    t.riskScore = score;
    t.riskLevel = riskLevelFromScore(score);
  }

  const prompt = buildSignalsPrompt(weekKey, threadCtx);
  const { content, modelId } = await invokeLLM(prompt, weekKey);
  const parsed = parseJson(content);

  // Join the LLM's per-signal TEXT with the DETERMINISTIC data (risk, region, sources,
  // as-of). The model never supplies risk levels, sources, or dates — those are our data.
  const byId = {};
  for (const s of (parsed.signals || [])) if (s && s.threadId) byId[s.threadId] = s;
  const signals = threadCtx
    .map((t) => {
      const s = byId[t.threadId];
      if (!s || !s.lede || !s.fact) return null;
      return {
        threadId: t.threadId,
        kind: s.kind === 'development' ? 'development' : 'threat', // default threat (shows risk chip)
        lede: String(s.lede).trim(),
        fact: String(s.fact).trim(),
        soWhat: s.soWhat ? String(s.soWhat).trim() : '',
        related: s.related ? String(s.related).trim() : null,
        riskLevel: t.riskLevel,        // deterministic
        riskScore: t.riskScore,        // deterministic
        region: t.regions.slice(0, 3).join(' · '),
        iso3: iso3List(t.regions),     // deterministic: the resolver, not the model's iso3
        asOf: t.latestDate,            // deterministic
        sources: t.sources,            // real article links, deterministic
      };
    })
    .filter(Boolean)
    .sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0)); // most significant first

  if (signals.length === 0) return fail('No usable signals produced — failing empty (honest).');
  linkRelated(signals, await getRecord('WEB#INDEX', 'LATEST'));

  const watch = Array.isArray(parsed.watch)
    ? parsed.watch.filter((w) => w && w.event).map((w) => ({
        event: String(w.event).trim(),
        date: w.date ? String(w.date).trim() : '',
        stake: w.stake ? String(w.stake).trim() : '',
      })).slice(0, 6)
    : [];

  const item = {
    PK: `WEEKLY_BRIEF#${weekKey}`,
    SK,
    format: 'signals', // distinguishes from the old prose shape
    weekOf: weekKey,
    asOf: new Date().toISOString().slice(0, 10),
    // Auto-publish: the synthesis prompt is strictly grounded (uses only facts
    // present in each signal's material, VERB-MARKs unconfirmed claims), so the
    // launch-time human-approval gate was training wheels that went stale and
    // left the page empty. To hold a bad brief back, set its status to 'draft'
    // (the serving action only serves 'published').
    status: 'published',
    signals,
    watch,
    threadIds: threads.map((t) => t.threadId),
    generatedAt: new Date().toISOString(),
    model: modelId || LLM_MODEL,
    ttl: Math.floor(Date.now() / 1000) + BRIEF_TTL_DAYS * 86400,
  };
  await ddb.send(new PutCommand({ TableName: SUMMARY_TABLE, Item: item }));
  await writeBriefNote({ subtype: 'weekly_brief', item, lambda: 'newsWeeklyBrief', runId: item.generatedAt }); // the record's copy (decision 0048); no-op unless NOTES_PREFIX is set

  console.log(`[weekly] published: WEEKLY_BRIEF#${weekKey} (${signals.length} signals, ${watch.length} watch).`);
  return { ok: true, weekKey, status: 'published', signals: signals.length, watch: watch.length };
};

exports.handler = async (event = {}) => {
  src.reset();
  try { return await generateBrief(event); }
  catch (error) {
    console.error('[pipeline-status] ' + JSON.stringify({ status: 'failed', reason: 'weekly-brief-failed', error: error.message }));
    throw error;
  }
};

function fail(msg) {
  console.error('[weekly] ' + msg);
  throw new Error(msg);
}

// ── Data gather (mirrors newsThreadAnalysis) ───────────────────────────────────
function readArchiveEntries(days) {
  return archive.readArchiveEntries({
    days,
    getRow: archiveReads.archiveRowReader({
      mode: ARCHIVE_READS, prefix: ENTRIES_INBOX_PREFIX, readDay: archiveReads.s3EntriesDay(ENTRIES_INBOX_PREFIX),
      ddbGetRow: (key) => ddb.send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id: key } })),
    }),
    project: (e, date) => (e.threadId ? {
      topicId: e.topicId, threadId: e.threadId, title: e.title, date,
      regions: e.regions || [], category: e.category || '', ai: e.ai || {},
      sources: Array.isArray(e.sources) ? e.sources : [],
    } : null),
    onError: (key, err) => { throw new Error(`[weekly] read ${key} failed: ${err.message}`, { cause: err }); },
  });
}

function groupByThread(entries) {
  const map = {};
  for (const e of entries) {
    if (!map[e.threadId]) map[e.threadId] = [];
    map[e.threadId].push(e);
  }
  return Object.entries(map)
    .map(([threadId, arr]) => {
      arr.sort((a, b) => a.date.localeCompare(b.date));
      const regions = [...new Set(arr.flatMap((e) => e.regions || []))];
      const seen = new Set();
      const sources = [];
      for (const e of arr) {
        for (const s of e.sources || []) {
          if (s && s.url && !seen.has(s.url)) { seen.add(s.url); sources.push({ title: s.title || s.source || '', url: s.url, source: s.source || '' }); }
        }
      }
      return {
        threadId, entries: arr, regions,
        latestTitle: arr[arr.length - 1].title, category: arr[0].category,
        latestDate: arr[arr.length - 1].date, sources: sources.slice(0, 4),
      };
    })
    .sort((a, b) => b.entries.length - a.entries.length);
}

// Map a 0–100 risk score to the site's four-tier level (null when unknown — honest, no chip).
function riskLevelFromScore(score) {
  if (!Number.isFinite(score)) return null;
  if (score < 25) return 'low';
  if (score < 50) return 'moderate';
  if (score < 75) return 'elevated';
  return 'high';
}

// Related signals come from the story web (WEB#INDEX: cited links + shared actors between threads), not
// the model: relatedThreadIds lists this week's other signals linked to this one, and `related` (shown as
// text) names the first of them when the model left it empty.
function linkRelated(signals, web) {
  const pairs = new Set();
  for (const l of web?.links || []) pairs.add(`${l.from}|${l.to}`).add(`${l.to}|${l.from}`);
  for (const l of web?.shared || []) pairs.add(`${l.a}|${l.b}`).add(`${l.b}|${l.a}`);
  for (const s of signals) {
    const rel = signals.filter((o) => o !== s && pairs.has(`${s.threadId}|${o.threadId}`));
    s.relatedThreadIds = rel.map((o) => o.threadId);
    if (!s.related && rel.length) s.related = rel[0].lede;
  }
  return signals;
}

function topCountries(entries, n) {
  const counts = {};
  for (const e of entries) {
    // canonical names = the COUNTRY# record keys (USA and United States count as one)
    for (const r of new Set((e.regions || []).map((x) => resolveIso3(x)?.name || x))) counts[r] = (counts[r] || 0) + 1;
  }
  // Batch 3 / F: aggregates (Europe, Middle East ...) must not take the top-N slots
  return Object.entries(counts).filter(([name]) => isCountryName(name)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name]) => name);
}

async function getRecord(pk, sk) {
  try {
    const { Item } = await ddb.send(new GetCommand({ TableName: SUMMARY_TABLE, Key: { PK: pk, SK: sk } }));
    return Item || null;
  } catch (error) { throw new Error(`[weekly] read ${pk}/${sk} failed: ${error.message}`, { cause: error }); }
}

// ── Prompt — SIGNALS digest (not a synthesized essay) ──────────────────────────
// Distilled from how rigorous weeklies actually work (Economist "world this week",
// ISW assessments, Semafor "Semaform"): surface discrete signals, separate fact from
// judgment, verb-mark every claim, calibrate, and DO NOT manufacture a grand thesis or
// force connections. The LLM writes only per-signal TEXT; we attach risk/sources/dates.
function buildSignalsPrompt(weekKey, threadCtx) {
  const threadBlock = threadCtx.map((t, i) => {
    const a = t.analysis || {};
    const outlets = (t.sources || []).map((s) => s.source || s.title).filter(Boolean).slice(0, 5).join(', ');
    return [
      `SIGNAL ${i + 1} [threadId: ${t.threadId}] — ${a.threadTitle || t.latestTitle}`,
      `  Latest development: ${t.latestTitle} (as of ${t.latestDate})`,
      a.storyArc ? `  Story arc: ${a.storyArc}` : '',
      a.trajectory ? `  Trajectory (already assessed): ${a.trajectory}` : '',
      Array.isArray(a.watchQuestions) && a.watchQuestions.length ? `  Watch questions: ${a.watchQuestions.join(' | ')}` : '',
      outlets ? `  Covered by: ${outlets}` : '',
    ].filter(Boolean).join('\n');
  }).join('\n\n');

  return `You are an intelligence-desk editor compiling this week's SIGNALS BRIEF (week ending ${weekKey}) for professional readers. This is a SIGNALS DIGEST, not an essay. You surface the week's discrete signals cleanly and let the reader connect them. You do NOT write a grand thesis, a "theme of the week", or a cross-cutting synthesis.

For each SIGNAL below, write these short fields, grounded ONLY in the material provided for that signal:
- "kind": "threat" or "development". Use "threat" when the signal is an escalation, conflict, crisis, disaster, attack, outbreak, or a threat to stability. Use "development" when it is a cooperative agreement, framework, policy, deal, or other non-threatening event — even if it is significant. (This controls whether the reader sees a red risk chip or a neutral one, so classify honestly: a cooperative climate framework is a "development", not a "threat".)
- "lede": the development in <= 10 words (a scannable headline phrase, not a sentence).
- "fact": 1-2 sentences of what happened. VERB-MARK epistemic status: state verified events plainly; mark anything attributed/unconfirmed with "reportedly" or "according to <outlet>"; if a key point is the ABSENCE of something (e.g. a readout did not mention nukes), say so plainly. Use ONLY facts present in this signal's material — never add an event, number, name, or date that isn't here.
- "soWhat": ONE calibrated sentence on why it matters. Allowed: "raises the odds that…", "signals…", "points to…", "a test of…". FORBIDDEN: bare "will", "is going to", "this means X happens", and vague filler ("tensions may rise", "time will tell"). If there is no real so-what, return "" (empty) rather than padding.
- "related": OPTIONAL. Only set this if two signals are LITERALLY the same actor or event with a real causal link — name the other signal. If you are not certain it is a real link, OMIT it. Never infer a thematic connection.

EPISTEMIC DISCIPLINE (this is the whole point):
- Do NOT pick the most dramatic interpretation. If the evidence is ambiguous, say it is ambiguous. If a competing reading is better supported, reflect that in the "fact"/"soWhat" rather than asserting the dramatic one.
- Separate fact from judgment: "fact" = what happened; "soWhat" = your assessment.
- No invented specifics. Do NOT state precise figures, dates, or quotes not present in the material.
- Do NOT write any overall summary, BLUF, or connecting narrative. Only the per-signal fields and the watch list.

Also produce "watch": 3-5 forward items to watch next week, derived from the trajectories/watch-questions above. Each: { "event": named event/actor/decision, "date": specific date if known else "", "stake": one calibrated line on why it matters }. Frame as what to watch, NOT as predictions.

=== THIS WEEK'S SIGNALS (already-analyzed; ground each item ONLY in its own block) ===
${threadBlock || '(none)'}

Return ONLY valid JSON, no code fences:
{
  "signals": [ { "threadId": "...", "kind": "threat", "lede": "...", "fact": "...", "soWhat": "...", "related": null } ],
  "watch": [ { "event": "...", "date": "", "stake": "..." } ]
}
Include one signals entry per SIGNAL above, using its exact threadId.`;
}

function parseJson(content) {
  const cleaned = stripCodeFence(content, { trailingCommas: true });
  try { return JSON.parse(cleaned); }
  catch (err) { throw new Error(`Failed to parse JSON: ${err.message}\nRaw: ${cleaned.slice(0, 200)}`); }
}

// ── LLM call (shared llm.js; thinking off) ────────────────────
async function invokeLLM(prompt, item) {
  const r = await chat({ step: 'weekly_brief', model: LLM_MODEL, user: prompt, maxTokens: MAX_TOKENS, temperature: TEMPERATURE, json: true });
  failIfCutOff(r, item); // half a brief fails the run (the brief already published stays), it is not parsed
  return { modelId: r.model, content: r.content };
}
module.exports.topCountries = topCountries; // for tests
module.exports.linkRelated = linkRelated;
module.exports.buildSignalsPrompt = buildSignalsPrompt; // for tests
module.exports.groupByThread = groupByThread; // for tests
module.exports.riskLevelFromScore = riskLevelFromScore; // for tests
module.exports.parseJson = parseJson; // for tests
