'use strict';

// newsDriftCorrector — the "living analysis" corrector (Phase 1b).
//
// Per covered country: (1) gate DETERMINISTICALLY on the daily HISTORY# snapshots — did the
// conclusion move recently (risk level / |Δscore|≥8 / trajectory)? Most days → no-op, no LLM.
// (2) If it moved, GROUND the "why" in the country's REAL recent archive events and ask the
// LLM to pick the single event that explains it (or honestly declare no single driver — it
// can never invent a cause). (3) Write a DRIFT#<date> NOTE — never overwrite the analysis.
//
// The model may share the analyzer's family: the corrector grounds a causal explanation in real
// events (generation), it does NOT judge the analyzer's prose — so family-bias, which bites on
// quality-judging, doesn't apply.

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, QueryCommand, GetCommand, PutCommand } = require('@aws-sdk/lib-dynamodb');
const { keepDayZero } = require('./_shared/dayZero');
const archiveReads = require('./_shared/archiveReads');
const { latestSelection } = require('./_shared/entriesInbox');
const { chat, failIfCutOff, jsonText, providerKey } = require('./_shared/llm');
const { resolveIso3 } = require('./_shared/resolveIso3');
const NR = require('./_shared/noteReads');
const dir = require('./directionCheck');
const { findAllDrifts, threadConclusionMoved, buildDriftPrompt, parseDriftResponse, changeDimensionsFrom, axisMoves } = require('./lib');

const REGION = process.env.AWS_REGION || 'ap-northeast-1';
const SUMMARY_TABLE = process.env.SUMMARIZE_PREDICT_TABLE;
const TOPICS_TABLE = process.env.TOPICS_DDB_TABLE;
// GROK_MODEL is an old env name; its value is the model id.
const LLM_MODEL = process.env.GROK_MODEL || 'deepseek-flash'; // fallback only; the env sets the live model
const LLM_KEY = providerKey(LLM_MODEL, { env: process.env }).key;
const DRIFT_TTL_DAYS = parseInt(process.env.DRIFT_TTL_DAYS || '60', 10);
const LOOKBACK_DAYS = parseInt(process.env.DRIFT_LOOKBACK_DAYS || '10', 10); // only note RECENT moves
// Where the archive days and `latest` are read from (decision 0035 step 5d): ddb (default) | inbox (record/inbox/entries/ under ENTRIES_INBOX_PREFIX) | compare.
const ENTRIES_INBOX_PREFIX = process.env.ENTRIES_INBOX_PREFIX || '';
const ARCHIVE_READS = archiveReads.readMode('ARCHIVE_READS', process.env.ARCHIVE_READS, ENTRIES_INBOX_PREFIX);
const MAX_EVENTS = parseInt(process.env.DRIFT_MAX_EVENTS || '25', 10);
const COUNTRIES = (process.env.DRIFT_COUNTRIES
  || 'Iran,Israel,United States,Venezuela,China,Japan,Ukraine,Russia,France,Germany,DR Congo,South Africa')
  .split(',').map((s) => s.trim()).filter(Boolean);

const { writeDriftNote, writeStoryDriftNote } = require('./recordNotes');
let RUN_ID = new Date().toISOString(); // reset per invocation in the handler

const COUNTRY_PK =(n) => `COUNTRY#${n}`;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }), { marshallOptions: { removeUndefinedValues: true } });

const DAY = 86400000;
function parseDay(s) { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; }
function fmtDay(ms) { const d = new Date(ms); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; }

// NOTES_READS (decision 0053): the history, the "already noted" checks and the thread history read SummarizeAndPredict (ddb, default),
// the record's notes (notes), or DynamoDB with differences to the notes logged [notes-compare] (compare).
const src = NR.lambdaSource();
const sortedByDay = (rows) => rows.slice().sort((a, b) => (a.dateKey < b.dateKey ? -1 : 1));

async function readHistory(country) {
  const shape = (it) => ({
    dateKey: it.dateKey || String(it.SK || '').replace('HISTORY#', ''),
    riskLevel: it.riskLevel, riskScore: it.riskScore, dimensions: it.dimensions, trajectory: it.trajectory, headline: it.headline,
    lead: it.lead,
  });
  return src.via(`readHistory ${country}`, async () => {
    const out = await ddb.send(new QueryCommand({
      TableName: SUMMARY_TABLE,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :h)',
      ExpressionAttributeValues: { ':pk': COUNTRY_PK(country), ':h': 'HISTORY#' },
    }));
    return (out.Items || []).map(shape);
  }, async () => {
    const r = resolveIso3(country);
    return r ? NR.countryHistory(await src.notes.all('country'), r.iso3).map(shape) : [];
  }, sortedByDay);
}

// The archive items of the days from..to (inclusive), as [{dateKey, entries}]: `today-archive` for the current day (day-zero filtered),
// `archive#<date>` for the rest. One reader per run (reset in the handler), so a day file of the inbox is read once.
let archiveRows = null;
let inboxDays = new Map();
const readInboxDay = (day) => inboxDays.get(day) || inboxDays.set(day, archiveReads.s3EntriesDay(ENTRIES_INBOX_PREFIX)(day)).get(day);
async function archiveDays(fromDate, toDate) {
  const from = parseDay(fromDate); const to = parseDay(toDate);
  if (from == null || to == null) return [];
  archiveRows ||= archiveReads.archiveRowReader({
    mode: ARCHIVE_READS, prefix: ENTRIES_INBOX_PREFIX, readDay: readInboxDay,
    ddbGetRow: (id) => ddb.send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id } })),
  });
  const todayKey = fmtDay(Date.now());
  const days = [];
  for (let ms = from; ms <= to; ms += DAY) {
    const dateKey = fmtDay(ms);
    let Item;
    try { ({ Item } = await archiveRows(dateKey === todayKey ? 'today-archive' : `archive#${dateKey}`)); } catch { Item = null; }
    days.push({ dateKey, entries: dateKey === todayKey ? keepDayZero(Item?.entries) : (Item?.entries || []) });
  }
  return days;
}

// Real archive events for this country between two dates (inclusive), filtered to entries whose regions include the country.
async function readCountryEvents(country, fromDate, toDate) {
  const seen = new Set(); const events = [];
  for (const { dateKey, entries } of await archiveDays(fromDate, toDate)) {
    for (const e of entries) {
      // records are keyed by the canonical name; archive regions carry the model's spelling (USA, West Bank)
      if (!Array.isArray(e.regions) || !e.regions.some((r) => r === country || resolveIso3(r)?.name === country)) continue;
      const key = e.topicId || e.id;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      events.push({ topicId: key, threadId: e.threadId || null, title: e.title || '', date: dateKey });
    }
  }
  return events.slice(-MAX_EVENTS);
}

async function alreadyNoted(country, dateKey) {
  return src.via(`alreadyNoted ${country} ${dateKey}`, async () => {
    const { Item } = await ddb.send(new GetCommand({ TableName: SUMMARY_TABLE, Key: { PK: COUNTRY_PK(country), SK: `DRIFT#${dateKey}` } }));
    return !!Item;
  }, async () => {
    const r = resolveIso3(country);
    return !!r && NR.countryDrift(await src.notes.all('drift'), r.iso3, Infinity).some((n) => n.asOf === dateKey);
  });
}

// `item` is the country or story the note is for. A cut-off answer throws, marked `cutOff` (noteFor fails only that move on it).
async function callLLM(prompt, item) {
  const r = await chat({ step: 'drift_note', model: LLM_MODEL, user: prompt, temperature: 0.2, maxTokens: 1000, json: true });
  failIfCutOff(r, item);
  if (!r.content) throw new Error('llm empty response');
  return jsonText(r.content);
}

// D9 (Batch 3 / E): ask for the note, VALIDATE its direction against the stored numbers, retry once with
// the concrete mismatch, and if it still contradicts the data store the numbers (never the contradictory
// prose as fact) with a `directionFlag`. `askLLM` is injectable for tests.
async function explainMove(subject, drift, events, askLLM = callLLM) {
  const ctx = { axisMovesArr: axisMoves(drift.prior, drift.current), changeDimensions: changeDimensionsFrom(drift.moved) };
  let note = parseDriftResponse(await askLLM(buildDriftPrompt(subject, drift.prior, drift.current, events)), events);
  if (!note) return null;
  let verdict = dir.checkDrift(note, ctx);
  if (verdict.ok) return note;
  console.warn(`[direction] ${subject} ${drift.current.dateKey}: rejected first answer: ${dir.describeProblems(verdict.problems)} | text: ${note.whyChanged}`);
  const retry = parseDriftResponse(await askLLM(buildDriftPrompt(subject, drift.prior, drift.current, events, dir.describeProblems(verdict.problems))), events);
  if (retry) {
    const v2 = dir.checkDrift(retry, ctx);
    if (v2.ok) return retry;
    console.warn(`[direction] ${subject} ${drift.current.dateKey}: rejected retry: ${dir.describeProblems(v2.problems)} | text: ${retry.whyChanged}`);
    verdict = v2;
  }
  return {
    noSingleDriver: true,
    triggerEvent: null,
    whyChanged: dir.numbersOnlyText(drift),
    directionFlag: { axes: [...new Set(verdict.problems.map((p) => p.axis).filter(Boolean))], kinds: [...new Set(verdict.problems.map((p) => p.kind))], attempts: 2, at: new Date().toISOString() },
  };
}

// The note of one move, or null when the model's answer for it was cut off (the first answer or the retry): that move gets no note,
// not the numbers-only one either, and is asked again on the next run, like an answer that does not parse; the country's or
// story's other moves go on. failIfCutOff has logged it. Any other model error throws and ends that country or story.
async function noteFor(subject, drift, events, item) {
  try {
    return await explainMove(subject, drift, events, (prompt) => callLLM(prompt, item));
  } catch (err) {
    if (err.cutOff) return null;
    throw err;
  }
}

// Write a drift note twice, idempotently (same SK per date):
//  - DRIFT#<date>    — 60d TTL; powers the live "what changed" band + corrections ledger.
//  - DRIFTLOG#<date> — NO TTL; the PERMANENT archive the member-only full correction history
//    accrues into. Without this, "full history" would cap at 60 days.
async function putDriftNote(pk, dateKey, base, ttl) {
  await ddb.send(new PutCommand({ TableName: SUMMARY_TABLE, Item: { ...base, PK: pk, SK: `DRIFT#${dateKey}`, ttl } }));
  await ddb.send(new PutCommand({ TableName: SUMMARY_TABLE, Item: { ...base, PK: pk, SK: `DRIFTLOG#${dateKey}` } }));
}

async function writeNote(country, drift, note) {
  const { current: cur, prior } = drift;
  const ttl = Math.floor(Date.now() / 1000) + DRIFT_TTL_DAYS * DAY / 1000;
  const base = {
    countryName: country, asOf: cur.dateKey, since: prior.dateKey,
    changeLevel: prior.riskLevel !== cur.riskLevel ? { from: prior.riskLevel, to: cur.riskLevel } : undefined,
    changeScore: { from: Number(prior.riskScore), to: Number(cur.riskScore), delta: Number(cur.riskScore) - Number(prior.riskScore) },
    changeDimensions: changeDimensionsFrom(drift.moved),
    priorHeadline: prior.headline, currentHeadline: cur.headline,
    currentDimensions: cur.dimensions,
    currentRiskScore: Number(cur.riskScore),
    currentRiskLevel: cur.riskLevel,
    currentLead: cur.lead,
    triggerEvent: note.triggerEvent || undefined,
    whyChanged: note.whyChanged,
    noSingleDriver: !!note.noSingleDriver,
    directionFlag: note.directionFlag || undefined,
    generatedAt: new Date().toISOString(),
  };
  await putDriftNote(COUNTRY_PK(country), cur.dateKey, base, ttl);
  await writeDriftNote({ country, item: base, model: LLM_MODEL, runId: RUN_ID });
}

async function processCountry(country, dryRun = false) {
  const history = await readHistory(country);
  if (history.length < 2) return { country, status: 'no-history' };
  // Only consider RECENT drift: restrict to snapshots within the lookback window.
  const latestMs = Math.max(...history.map((h) => parseDay(h.dateKey) || 0));
  const recent = history.filter((h) => { const d = parseDay(h.dateKey); return d != null && d >= latestMs - LOOKBACK_DAYS * DAY; });
  const drifts = findAllDrifts(recent);
  if (!drifts.length) return { country, status: 'no-recent-drift' };
  if (dryRun) { // no LLM, no writes: how many detected moves still lack a note
    let pending = 0; for (const d of drifts) if (!(await alreadyNoted(country, d.current.dateKey))) pending++;
    return { country, status: 'dry-run', moves: drifts.length, pending };
  }
  if (!LLM_KEY) return { country, status: 'no-llm-key' };

  // Ground EVERY move we haven't grounded yet (backfill) — keeps the read from drifting.
  let noted = 0, skipped = 0; const triggers = [];
  for (const drift of drifts) {
    if (await alreadyNoted(country, drift.current.dateKey)) { skipped++; continue; }
    const events = await readCountryEvents(country, drift.prior.dateKey, drift.current.dateKey);
    const note = await noteFor(country, drift, events, country);
    if (!note) continue;
    await writeNote(country, drift, note);
    noted++; if (note.triggerEvent?.title) triggers.push(note.triggerEvent.title);
  }
  return { country, status: noted ? 'noted' : (skipped ? 'already-noted' : 'parse-fail'), moves: drifts.length, noted, skipped, triggers };
}

// ─── Thread drift (living-analysis Phase 3) ──────────────────────────────────
const THREAD_PK = (id) => `THREAD#${id}`;

async function readThreadHistory(threadId) {
  const shape = (it) => ({
    dateKey: it.dateKey || String(it.SK || '').replace('THREAD_HISTORY#', ''),
    riskScore: it.riskScore, dimensions: it.dimensions, trajectory: it.trajectory, threadTitle: it.threadTitle,
  });
  return src.via(`readThreadHistory ${threadId}`, async () => {
    const out = await ddb.send(new QueryCommand({
      TableName: SUMMARY_TABLE,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :h)',
      ExpressionAttributeValues: { ':pk': THREAD_PK(threadId), ':h': 'THREAD_HISTORY#' },
    }));
    return (out.Items || []).map(shape);
    // every story_analysis note carries the day's scalars; story_history copies hold the days before the notes began
  }, async () => NR.threadHistory(await src.notes.all('story_analysis'), await src.notes.all('story_history'), threadId).map(shape), sortedByDay);
}

// Archive events belonging to this thread in the window (filter by threadId, not region).
async function readThreadEvents(threadId, fromDate, toDate) {
  const seen = new Set(); const events = [];
  for (const { dateKey, entries } of await archiveDays(fromDate, toDate)) {
    for (const e of entries) {
      if (e.threadId !== threadId) continue;
      const key = e.topicId || e.id;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      events.push({ topicId: key, threadId, title: e.title || '', date: dateKey });
    }
  }
  return events.slice(-MAX_EVENTS);
}

async function threadAlreadyNoted(threadId, dateKey) {
  return src.via(`threadAlreadyNoted ${threadId} ${dateKey}`, async () => {
    const { Item } = await ddb.send(new GetCommand({ TableName: SUMMARY_TABLE, Key: { PK: THREAD_PK(threadId), SK: `DRIFT#${dateKey}` } }));
    return !!Item;
  }, async () => {
    const drifts = await src.notes.all('drift');
    return drifts.some((n) => n && n.subtype === 'drift' && n.subject && n.subject.kind === 'story' && n.subject.id === threadId && n.payload && n.payload.asOf === dateKey);
  });
}

async function writeThreadNote(threadId, drift, note) {
  const { current: cur, prior } = drift;
  const ttl = Math.floor(Date.now() / 1000) + DRIFT_TTL_DAYS * DAY / 1000;
  const base = {
    threadId, asOf: cur.dateKey, since: prior.dateKey,
    changeScore: { from: Number(prior.riskScore), to: Number(cur.riskScore), delta: Number(cur.riskScore) - Number(prior.riskScore) },
    changeDimensions: changeDimensionsFrom(drift.moved),
    priorTitle: prior.threadTitle, currentTitle: cur.threadTitle,
    triggerEvent: note.triggerEvent || undefined,
    whyChanged: note.whyChanged,
    noSingleDriver: !!note.noSingleDriver,
    directionFlag: note.directionFlag || undefined,
    generatedAt: new Date().toISOString(),
  };
  await putDriftNote(THREAD_PK(threadId), cur.dateKey, base, ttl);
  await writeStoryDriftNote({ threadId, item: base, model: LLM_MODEL, runId: RUN_ID });
}

async function processThread(threadId, dryRun = false) {
  const history = await readThreadHistory(threadId);
  if (history.length < 2) return { threadId, status: 'no-history' };
  const latestMs = Math.max(...history.map((h) => parseDay(h.dateKey) || 0));
  const recent = history.filter((h) => { const d = parseDay(h.dateKey); return d != null && d >= latestMs - LOOKBACK_DAYS * DAY; });
  const drifts = findAllDrifts(recent, threadConclusionMoved);
  if (!drifts.length) return { threadId, status: 'no-recent-drift' };
  if (dryRun) {
    let pending = 0; for (const d of drifts) if (!(await threadAlreadyNoted(threadId, d.current.dateKey))) pending++;
    return { threadId, status: 'dry-run', moves: drifts.length, pending };
  }
  if (!LLM_KEY) return { threadId, status: 'no-llm-key' };

  let noted = 0, skipped = 0; const triggers = [];
  for (const drift of drifts) {
    if (await threadAlreadyNoted(threadId, drift.current.dateKey)) { skipped++; continue; }
    const events = await readThreadEvents(threadId, drift.prior.dateKey, drift.current.dateKey);
    const subject = `the story "${drift.current.threadTitle || threadId}"`;
    const note = await noteFor(subject, drift, events, threadId);
    if (!note) continue;
    await writeThreadNote(threadId, drift, note);
    noted++; if (note.triggerEvent?.title) triggers.push(note.triggerEvent.title);
  }
  return { threadId, status: noted ? 'noted' : (skipped ? 'already-noted' : 'parse-fail'), moves: drifts.length, noted, skipped, triggers };
}

// Discover active threads from the served `latest` topics (bounded, cheap). inbox: the topics of the last complete run in the entries inbox
// (today's file, else yesterday's; none when that run is incomplete); compare logs `[latest-compare]` when the thread ids differ.
async function discoverThreadIds() {
  const ids = (list) => [...new Set(list.map((t) => t.threadId).filter(Boolean))];
  try {
    return await archiveReads.readBy({
      mode: ARCHIVE_READS, tag: 'latest-compare', label: 'threadIds',
      diff: (a, b) => (archiveReads.sameJson([...a].sort(), [...b].sort()) ? [] : [{ ddb: a.length, inbox: b.length, onlyDdb: a.filter((x) => !b.includes(x)), onlyInbox: b.filter((x) => !a.includes(x)) }]),
      ddb: async () => {
        const { Item } = await ddb.send(new GetCommand({ TableName: TOPICS_TABLE, Key: { id: 'latest' } }));
        return ids(Item?.topics || Item?.data?.topics || []);
      },
      inbox: async () => {
        const today = Date.now();
        const todays = await readInboxDay(fmtDay(today));
        const lines = todays.length ? todays : await readInboxDay(fmtDay(today - DAY));
        const sel = latestSelection(lines);
        return sel ? ids(sel.lines) : [];
      },
    });
  } catch { return []; }
}

exports.handler = async (event = {}) => {
  const results = { countries: [], threads: [] };
  RUN_ID = new Date().toISOString();
  src.reset(); // a run reads the notes as its previous run left them, never an older warm copy
  archiveRows = null; inboxDays = new Map(); // and the archive as it is now

  const countries = event.country ? [event.country] : COUNTRIES;
  for (const country of countries) {
    try { results.countries.push(await processCountry(country, !!event.dryRun)); }
    catch (err) { results.countries.push({ country, status: 'error', error: err.message }); }
  }

  const threadIds = event.threadId ? [event.threadId] : await discoverThreadIds();
  for (const threadId of threadIds) {
    try { results.threads.push(await processThread(threadId, !!event.dryRun)); }
    catch (err) { results.threads.push({ threadId, status: 'error', error: err.message }); }
  }

  console.log('drift-corrector', JSON.stringify(results));
  return results;
};

module.exports.processThread = processThread;
module.exports.explainMove = explainMove; // for tests
module.exports.reads = { readHistory, alreadyNoted, readThreadHistory, threadAlreadyNoted }; // for tests (NOTES_READS)

module.exports.processCountry = processCountry; // for local proving
