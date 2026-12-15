'use strict';

// GATHER (decision 0038, stage 3; operator decision 2026-10-22; decision 0069). No model, no network beyond the injected facts reader.
// The evidence is our own record only, two parts:
//   1. the forecast's own story: its `entry` facts (and operator-assigned `article` facts) written at or after the draw TIME (the draw
//      day counts) and up to due + GRACE_DAYS;
//   2. the `article` facts of EVERY feed that share words with the question (pick.js), from the day before the draw to due + GRACE_DAYS.
//      One written before the draw time is marked `before`: it can show that the event was already true at the draw, never a `yes`.
// No web search, no entry of another story.

const lib = require('./lib');
const pick = require('./pick');
const { ordered, resolveAliases, placeEntries } = require('./_shared/placement');

const factsKey = (day) => `record/facts/${day}.jsonl`;
const runKey = (day) => `record/runs/${day}.json`;
const dayOf = (v) => String(v || '').slice(0, 10);

const PRE_DRAW_DAYS = 1; // articles are read from this many days before the draw day, to tell whether the event was already true at the draw

// The draw time. A question that only knows its draw day is treated as drawn at the end of that day: nothing of that day counts as after it.
const drawTime = (q) => (String(q.issuedAt).length > 10 ? String(q.issuedAt) : `${dayOf(q.issuedAt)}T23:59:59.999Z`);
// When a fact was written, for the before/after test: its publish time. A fact without one (precision `day`; its `at` is then not a
// publish time) counts from the start of its day, so on the draw day it is never "after the draw".
const writtenAt = (f) => (f.precision === 'exact' && f.at ? String(f.at) : `${f.date || dayOf(f.at)}T00:00:00.000Z`);

/** The days read for a question: from PRE_DRAW_DAYS before its draw day up to min(today, due + GRACE_DAYS). */
function windowOf(q, today) {
  const last = lib.addDays(q.deadline, lib.GRACE_DAYS);
  const to = today < last ? today : last;
  const days = [];
  for (let d = lib.addDays(dayOf(q.issuedAt), -PRE_DRAW_DAYS); d <= to; d = lib.addDays(d, 1)) days.push(d);
  return { to, days };
}

/** The days a `no` needs a healthy Run for: the draw day up to the due day (COVERAGE GUARD, lane Q; the draw day since 0069). */
function coverageDays(q) {
  const days = [];
  for (let d = dayOf(q.issuedAt); d <= q.deadline; d = lib.addDays(d, 1)) days.push(d);
  return days;
}

/** Why a Run object does not prove the day was covered; null when it does (status ok|partial, archiveDay and rawDay present, no story written late: 0061). */
function runGap(run) {
  if (!run) return 'no run';
  if (run.status !== 'ok' && run.status !== 'partial') return `run ${run.status || 'unknown'}`;
  const state = (v) => (v && typeof v === 'object' ? `thin:${v.thin}` : v || 'unknown');
  const a = run.inputs && run.inputs.archiveDay;
  if (a !== 'present') return `archiveDay ${state(a)}`;
  // Stories written after their slot may support a `yes`, but they cannot prove silence: the day is a gap (0061, 0055).
  if (run.inputs.lateWritten) return 'stories written late';
  // The articles of all feeds are part of the evidence (0069): a day whose articles were not saved was not looked at.
  if (run.inputs.rawDay !== 'present') return `rawDay ${state(run.inputs.rawDay)}`;
  return null;
}

// One fact as the judge sees it. `at` is when it was written (writtenAt). An article shows its feed snippet as its text.
const itemOf = (f) => {
  if (f.kind === 'article') {
    const p = f.payload || {};
    return { eventId: f.eventId || null, title: p.title || '', summary: p.snippet || '', date: f.date || dayOf(f.at), at: writtenAt(f), url: p.url || null, kind: 'article', recovered: Boolean(p.recoveredAt || p.recoveredFrom) };
  }
  const src = (f.sources || []).find((x) => x && x.url) || {};
  return { eventId: f.eventId || null, title: f.payload?.title || src.title || '', summary: f.payload?.summary || '', date: f.date || dayOf(f.at), at: writtenAt(f), url: src.url || null };
};
const oldestFirst = (a, b) => a.at.localeCompare(b.at) || String(a.eventId).localeCompare(String(b.eventId));

/**
 * Read the record/facts days the open questions need (their windows, plus yesterday and today for WATCH) once each.
 * ASSIGNMENTS and MERGES can be written on any later day than the facts they move, so every day from the earliest window start
 * to today is read (one S3 GET per day; the windows alone usually cover most of that range).
 * facts = { getLines(key) -> {lines} } (s3json.getLines, injected). A missing file is an empty day; a failing
 * read puts that day in `failed`, and every question whose window holds it is not judged tonight.
 * Also reads record/runs/DAY.json (facts.getJson) once per day any question's coverage window holds: `gaps` Map(day -> why)
 * holds every day without a healthy Run; an unreadable Run is a gap too.
 * Placement: an `entry` sits on the thread of its latest assignment (else its own threadId); an `article` (threadId null) sits on a story only
 * when an assignment places it; then every thread is replaced by its merge survivor. Every `article`, placed or not, is also kept in
 * `articles` for the pick over all feeds.
 * -> { byThread: Map(threadId -> [{fact, day}]), aliases: Map(from -> survivor), articles: [item], failed, gaps, available }
 */
async function loadEntries(facts, questions, today) {
  const byThread = new Map();
  const failed = new Map();
  const gaps = new Map();
  if (!facts) return { byThread, aliases: new Map(), articles: [], failed, gaps, available: false };
  const need = new Set([lib.addDays(today, -1), today]);
  let first = null;
  for (const q of questions) for (const d of windowOf(q, today).days) { need.add(d); if (!first || d < first) first = d; }
  if (first) for (let d = first; d <= today; d = lib.addDays(d, 1)) need.add(d);
  const dayOfFact = new Map();
  const all = [];
  for (const day of [...need].sort()) {
    try {
      const { lines } = await facts.getLines(factsKey(day));
      for (const f of lines) {
        if (!f) continue;
        if (f.kind === 'entry' || f.kind === 'article') dayOfFact.set(f.eventId, day);
        if (['entry', 'article', 'assignment', 'story_merged', 'story_split'].includes(f.kind)) all.push(f);
      }
    } catch (e) { failed.set(day, String(e.message).slice(0, 120)); }
  }
  const sorted = ordered(all);
  const { placed } = placeEntries(sorted);
  const { aliases } = resolveAliases(sorted);
  for (const fact of placed) {
    if ((fact.kind !== 'entry' && fact.kind !== 'article') || !fact.threadId) continue;
    const key = aliases.get(fact.threadId) || fact.threadId;
    const list = byThread.get(key) || [];
    list.push({ fact, day: dayOfFact.get(fact.eventId) });
    byThread.set(key, list);
  }
  const articles = sorted.filter((f) => f.kind === 'article').map(itemOf).filter((e) => e.title || e.summary);
  const runDays = new Set();
  for (const q of questions) for (const d of coverageDays(q)) if (d <= today) runDays.add(d);
  for (const day of [...runDays].sort()) {
    try {
      if (typeof facts.getJson !== 'function') throw new Error('no run reader');
      const why = runGap(await facts.getJson(runKey(day)));
      if (why) gaps.set(day, why);
    } catch (e) { gaps.set(day, `run unreadable: ${String(e.message).slice(0, 80)}`); }
  }
  return { byThread, aliases, articles, failed, gaps, available: true };
}

/** Threads with an entry or assigned article fact in yesterday's or today's file, plus the stories merged into a moved survivor. */
function movedThreads(loaded, today) {
  const recent = new Set([lib.addDays(today, -1), today]);
  const out = new Set();
  for (const [thread, list] of loaded.byThread) if (list.some((x) => recent.has(x.day))) out.add(thread);
  for (const [from, into] of loaded.aliases || []) if (out.has(into)) out.add(from);
  return out;
}

/**
 * The story's own part of the evidence: its entries (and assigned articles) written at or after the draw time and up to due + GRACE_DAYS,
 * oldest first. -> { entries:[{eventId,title,summary,date,at,url}], failed }. failed = a facts day of the question's window was unreadable.
 * Cheap: WATCH asks this for every open question.
 */
function ownEntries(q, loaded, today) {
  const { to, days } = windowOf(q, today);
  const drawn = drawTime(q);
  const seen = new Set();
  const entries = (q.threadId ? loaded.byThread.get((loaded.aliases && loaded.aliases.get(q.threadId)) || q.threadId) || [] : [])
    .map((x) => itemOf(x.fact))
    .filter((e) => e.at >= drawn && e.date <= to && (e.title || e.summary))
    .filter((e) => !e.eventId || (!seen.has(e.eventId) && seen.add(e.eventId)))
    .sort(oldestFirst);
  return { entries, failed: days.some((d) => loaded.failed.has(d)) };
}

/**
 * The evidence bundle of one question, oldest first: the story's own entries (ownEntries) and the articles of all feeds that share words
 * with the question (pick.js; marked `picked`, and `before` when written before the draw time).
 * -> { entries:[{eventId,title,summary,date,at,url,picked?,before?}], complete, failed, coverageGaps }.
 * complete = every day of the window was read for a story we can identify (the precondition for a `no`): this function is the only
 * maker of a complete bundle, so no `no` exists without the look at the articles of all feeds.
 */
function buildBundle(q, loaded, today) {
  const { entries: own, failed } = ownEntries(q, loaded, today);
  const { to, days } = windowOf(q, today);
  const drawn = drawTime(q);
  if (!loaded.index) loaded.index = pick.makeIndex(loaded.articles || []); // built once per run, on the first bundle
  const mine = new Set(own.map((e) => e.eventId));
  const picked = pick.pick(loaded.index, `${q.question || ''} ${q.storyTitle || ''}`, { from: `${days[0]}T00:00:00.000Z`, to: `${to}T23:59:59.999Z`, drawn })
    .filter((e) => !mine.has(e.eventId)).map((e) => ({ ...e, picked: true, ...(e.at < drawn ? { before: true } : {}) }));
  // COVERAGE GUARD: every day from the draw day to the due day needs a healthy Run, or a `no` would claim
  // "not reported" for our own outage. Days after today have no Run yet (a gap).
  const coverageGaps = coverageDays(q).filter((d) => d > today || (loaded.gaps || new Map()).has(d) || !(loaded.gaps && loaded.available))
    .map((d) => ({ day: d, why: d > today ? 'future' : (loaded.gaps && loaded.gaps.get(d)) || 'no run reader' }));
  return { entries: [...own, ...picked].sort(oldestFirst), complete: Boolean(loaded.available && q.threadId && !failed), failed, coverageGaps };
}

module.exports = { factsKey, runKey, windowOf, loadEntries, movedThreads, ownEntries, buildBundle };
