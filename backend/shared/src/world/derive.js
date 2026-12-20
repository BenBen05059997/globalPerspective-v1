'use strict';

const { eachDay } = require('./dates');

const arr = (x) => (Array.isArray(x) ? x : []);
const dayList = (range) => (Array.isArray(range) ? range : arr(range && range.days));

const outletName = (s) => String(s || '').trim().toLowerCase().replace(/^www\./, '');

function outletsOf(entries) {
  const set = new Set();
  for (const e of arr(entries)) for (const s of arr(e && e.sources)) { const n = outletName(s && s.source); if (n) set.add(n); }
  return [...set].sort();
}

function entriesByThread(range) {
  const out = {};
  for (const d of dayList(range)) for (const e of d.entries) if (e.threadId) (out[e.threadId] ||= []).push(e);
  for (const list of Object.values(out)) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.topicId) < String(b.topicId) ? -1 : 1));
  return out;
}

function birthByThread(range, opts = {}) {
  const days = dayList(range);
  const from = opts.from || (range && range.from) || (days[0] && days[0].date);
  const missing = opts.missingDays || (range && range.missingDays) || [];
  const out = {};
  for (const [threadId, list] of Object.entries(entriesByThread(days))) {
    const born = list[0].date;
    const stamps = list.filter((e) => e.date === born && e.archivedAt).map((e) => (e.writtenLate && e.writtenLate.slot) || e.archivedAt).sort();
    const before = from && born > from ? eachDay(from, born).slice(0, -1) : [];
    out[threadId] = {
      threadId, born, bornAt: stamps[0] || `${born}T00:00:00Z`, bornAtApprox: !stamps.length,
      firstTopicId: list[0].topicId, entryCount: list.length,
      windowLimited: before.every((d) => missing.includes(d)),
      missingBefore: before.filter((d) => missing.includes(d)),
    };
  }
  return out;
}

function branchesFromScenarios(snapshots) {
  return arr(snapshots).map((snap) => {
    const forkId = `${snap.pk}/${snap.date}`;
    const branches = [];
    for (const s of arr(snap.scenarios)) for (const t of arr(s.triggers)) {
      branches.push({
        branchId: `${forkId}/${t.id}`, scenarioId: String(s.index), text: s.label || t.trigger, p: t.p, scenarioP: s.probability,
        trigger: t.trigger, resolutionSource: t.resolutionSource || '', due: t.due, question: t.question, qid: t.qid,
      });
    }
    return { forkId, drawnAt: snap.date, atEvent: snap.topicId, threadId: snap.threadId, branches };
  }).sort((a, b) => (a.drawnAt < b.drawnAt ? -1 : a.drawnAt > b.drawnAt ? 1 : a.forkId < b.forkId ? -1 : a.forkId > b.forkId ? 1 : 0));
}

function coverage(range, opts = {}) {
  const since = opts.since || range.from;
  const scope = dayList(range).filter((d) => d.date >= since);
  const entries = scope.flatMap((d) => d.entries);
  const out = {
    from: range.from, to: range.to, since,
    expectedDays: eachDay(since, range.to).length, daysWithData: scope.length,
    missingDays: arr(range.missingDays).filter((d) => d >= since), windowMissingDays: arr(range.missingDays),
    entries: entries.length, stories: new Set(entries.map((e) => e.threadId).filter(Boolean)).size, outlets: outletsOf(entries).length,
    analysedNew: null,
  };
  if (opts.births) {
    const fresh = Object.values(opts.births).filter((b) => b.born >= since);
    out.analysedNew = { analysed: fresh.filter((b) => opts.analyses && opts.analyses[b.threadId]).length, total: fresh.length };
  }
  return out;
}

function analysisAsOf(analysis, history, asOf) {
  if (analysis && (!asOf || (analysis.asOfDay && analysis.asOfDay <= asOf))) {
    return { source: 'analysis', date: analysis.asOfDay, riskScore: analysis.riskScore, tier: analysis.tier, title: analysis.title, trajectory: analysis.trajectory };
  }
  const h = arr(history).filter((p) => !asOf || p.date <= asOf).slice(-1)[0];
  return h ? { source: 'history', date: h.date, riskScore: h.score, tier: h.tier, title: h.title || null, trajectory: h.trajectory } : null;
}

module.exports = { outletsOf, entriesByThread, birthByThread, branchesFromScenarios, coverage, analysisAsOf };
