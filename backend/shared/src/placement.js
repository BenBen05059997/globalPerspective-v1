'use strict';

const byKey = (...fns) => (a, b) => { for (const f of fns) { const x = f(a); const y = f(b); if (x < y) return -1; if (x > y) return 1; } return 0; };

function ordered(facts) {
  const seen = new Set();
  return [...facts].sort(byKey((f) => f.at, (f) => f.eventId)).filter((f) => !seen.has(f.eventId) && seen.add(f.eventId));
}

function resolveAliases(facts) {
  const direct = new Map();
  const applied = [];
  const root = (id) => { const seen = new Set(); let at = id; while (direct.has(at) && !seen.has(at)) { seen.add(at); at = direct.get(at); } return at; };
  const splits = facts.filter((x) => x.kind === 'story_split');
  const split = (m) => splits.some((x) => x.payload.from === m.payload.from && x.payload.into === m.payload.into && x.at >= m.at);
  for (const f of ordered(facts).filter((x) => x.kind === 'story_merged' && !split(x))) {
    const {from, into} = f.payload;
    if (!from || !into || from === into || direct.has(from) || root(into) === from) continue;
    direct.set(from, into);
    applied.push(f);
  }
  return {aliases: new Map([...direct.keys()].map((from) => [from, root(from)])), applied};
}

const ASSIGNER_RANK = {ingest: 0, review: 1, operator: 2};

function currentAssignments(facts) {
  const rank = byKey((f) => f.at, (f) => ASSIGNER_RANK[f.payload.by] ?? -1, (f) => f.eventId);
  const cur = new Map();
  for (const f of facts) {
    if (f.kind !== 'assignment') continue;
    const had = cur.get(f.payload.entryId);
    if (!had || rank(had, f) < 0) cur.set(f.payload.entryId, f);
  }
  return cur;
}

function placeEntries(facts) {
  const cur = currentAssignments(facts);
  const home = new Map();
  const reassigned = new Map();
  for (const f of facts) {
    const a = (f.kind === 'entry' || f.kind === 'article') && cur.get(f.eventId);
    if (!a || a.payload.threadId === f.threadId) continue;
    home.set(f.eventId, a.payload.threadId);
    if (f.threadId) reassigned.set(f.eventId, f.threadId);
  }
  const placed = facts.filter((f) => f.kind !== 'assignment').map((f) => {
    const to = f.kind === 'entry' || f.kind === 'article' ? home.get(f.eventId) : f.kind === 'correction' ? home.get(f.payload.corrects) : undefined;
    return to ? {...f, threadId: to} : f;
  });
  return {placed, reassigned, keep: new Set(reassigned.values())};
}

module.exports = {byKey, ordered, resolveAliases, currentAssignments, placeEntries};
