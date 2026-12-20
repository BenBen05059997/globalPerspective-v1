'use strict';

const lib = require('./lib');
const pick = require('./pick');
const { ordered, resolveAliases, placeEntries } = require('./_shared/placement');

const factsKey = (day) => `record/facts/${day}.jsonl`;
const runKey = (day) => `record/runs/${day}.json`;
const dayOf = (v) => String(v || '').slice(0, 10);

const PRE_DRAW_DAYS = 1;
const FIRST_AFTER = 12;
const FIRST_BEFORE = 4;
const PAGE = FIRST_AFTER + FIRST_BEFORE;

const drawTime = (q) => (String(q.issuedAt).length > 10 ? String(q.issuedAt) : `${dayOf(q.issuedAt)}T23:59:59.999Z`);
const writtenAt = (f) => (f.precision === 'exact' && f.at ? String(f.at) : `${f.date || dayOf(f.at)}T00:00:00.000Z`);

function windowOf(q, today) {
  const last = lib.addDays(q.deadline, lib.GRACE_DAYS);
  const to = today < last ? today : last;
  const days = [];
  for (let d = lib.addDays(dayOf(q.issuedAt), -PRE_DRAW_DAYS); d <= to; d = lib.addDays(d, 1)) days.push(d);
  return { to, days };
}

function coverageDays(q) {
  const days = [];
  for (let d = dayOf(q.issuedAt); d <= q.deadline; d = lib.addDays(d, 1)) days.push(d);
  return days;
}

function runGap(run) {
  if (!run) return 'no run';
  if (run.status !== 'ok' && run.status !== 'partial') return `run ${run.status || 'unknown'}`;
  const state = (v) => (v && typeof v === 'object' ? `thin:${v.thin}` : v || 'unknown');
  const a = run.inputs && run.inputs.archiveDay;
  if (a !== 'present') return `archiveDay ${state(a)}`;
  if (run.inputs.lateWritten) return 'stories written late';
  if (run.inputs.rawDay !== 'present') return `rawDay ${state(run.inputs.rawDay)}`;
  return null;
}

const itemOf = (f) => {
  if (f.kind === 'article') {
    const p = f.payload || {};
    return { eventId: f.eventId || null, title: p.title || '', summary: p.snippet || '', date: f.date || dayOf(f.at), at: writtenAt(f), url: p.url || null, kind: 'article', outlet: p.outlet || null, recovered: Boolean(p.recoveredAt || p.recoveredFrom) };
  }
  const src = (f.sources || []).find((x) => x && x.url) || {};
  return { eventId: f.eventId || null, title: f.payload?.title || src.title || '', summary: f.payload?.summary || '', date: f.date || dayOf(f.at), at: writtenAt(f), url: src.url || null };
};
const oldestFirst = (a, b) => a.at.localeCompare(b.at) || String(a.eventId).localeCompare(String(b.eventId));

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

function movedThreads(loaded, today) {
  const recent = new Set([lib.addDays(today, -1), today]);
  const out = new Set();
  for (const [thread, list] of loaded.byThread) if (list.some((x) => recent.has(x.day))) out.add(thread);
  for (const [from, into] of loaded.aliases || []) if (out.has(into)) out.add(from);
  return out;
}

function ownFacts(q, loaded, today) {
  const { to } = windowOf(q, today);
  const drawn = drawTime(q);
  const seen = new Set();
  return (q.threadId ? loaded.byThread.get((loaded.aliases && loaded.aliases.get(q.threadId)) || q.threadId) || [] : [])
    .map((x) => ({ fact: x.fact, item: itemOf(x.fact) }))
    .filter(({ item: e }) => e.at >= drawn && e.date <= to && (e.title || e.summary))
    .filter(({ item: e }) => !e.eventId || (!seen.has(e.eventId) && seen.add(e.eventId)))
    .sort((a, b) => oldestFirst(a.item, b.item));
}

function ownEntries(q, loaded, today) {
  return { entries: ownFacts(q, loaded, today).map((x) => x.item), failed: windowOf(q, today).days.some((d) => loaded.failed.has(d)) };
}

function buildBundle(q, loaded, today) {
  const mine = ownFacts(q, loaded, today);
  const own = mine.map((x) => x.item);
  const { to, days } = windowOf(q, today);
  const failed = days.some((d) => loaded.failed.has(d));
  const drawn = drawTime(q);
  if (!loaded.index) loaded.index = pick.makeIndex(loaded.articles || []);
  const ids = new Set(own.map((e) => e.eventId));
  const byUrl = new Map();
  const shown = [];
  for (const { fact, item } of mine) {
    const reports = item.kind === 'article' ? [item] : [{ url: item.url }, ...(fact.sources || []).filter(Boolean)];
    for (const r of reports) {
      if (r.url) byUrl.set(r.url, item);
      if (r.title) shown.push({ title: r.title, outlet: r.outlet, at: item.at });
    }
  }
  const found = pick.pick(loaded.index, `${q.question || ''} ${q.storyTitle || ''}`, { from: `${days[0]}T00:00:00.000Z`, to: `${to}T23:59:59.999Z`, drawn, shown });
  const single = (list) => list.filter((a) => {
    if (ids.has(a.eventId)) return false;
    const entry = a.at >= drawn && byUrl.get(a.url);
    if (!entry) return true;
    const there = pick.titleKey(`${entry.title} ${entry.summary}`);
    const line = [a.title, a.summary].filter((t) => t && !there.includes(pick.titleKey(t))).join(': ');
    if (line) entry.summary = `${entry.summary}\n${line}`.trim();
    return false;
  });
  const mark = (a) => ({ ...a, picked: true, ...(a.at < drawn ? { before: true } : {}) });
  const after = single(found.after).map(mark);
  const before = single(found.before).map(mark);
  const rest = [...after.slice(FIRST_AFTER), ...before.slice(FIRST_BEFORE)];
  const more = [];
  for (let i = 0; i < rest.length; i += PAGE) more.push(rest.slice(i, i + PAGE).sort(oldestFirst));
  const coverageGaps = coverageDays(q).filter((d) => d > today || (loaded.gaps || new Map()).has(d) || !(loaded.gaps && loaded.available))
    .map((d) => ({ day: d, why: d > today ? 'future' : (loaded.gaps && loaded.gaps.get(d)) || 'no run reader' }));
  return { entries: [...own, ...after.slice(0, FIRST_AFTER), ...before.slice(0, FIRST_BEFORE)].sort(oldestFirst), more, complete: Boolean(loaded.available && q.threadId && !failed), failed, coverageGaps };
}

module.exports = { factsKey, runKey, windowOf, loadEntries, movedThreads, ownEntries, buildBundle };
