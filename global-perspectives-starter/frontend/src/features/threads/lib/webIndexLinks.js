import { analysisTextState } from '@/features/threads/lib/storyMode.js';

const CONF_RANK = { strong: 3, medium: 2, weak: 1 };
const byConfidence = (a, b) => (CONF_RANK[b.confidence] || 0) - (CONF_RANK[a.confidence] || 0);

function row(l, otherKey, otherId, titles, now) {
  const freshness = analysisTextState(l.generatedAt, now);
  return {
    [`${otherKey}ThreadId`]: otherId,
    [`${otherKey}Title`]: titles?.[otherId]?.title || null,
    confidence: l.confidence || null,
    lagDays: l.lagDays ?? null,
    mechanism: l.mechanism || null,
    citedEntries: Array.isArray(l.cited) ? l.cited.map((c) => c.topicId) : [],
    cited: Array.isArray(l.cited) ? l.cited.filter((c) => c && c.title) : [],
    country: l.country || null,
    generatedAt: l.generatedAt || null,
    freshness,
  };
}

function mergeShared(rows, threadId, titles, now) {
  const byOther = new Map();
  for (const r of rows) {
    if (!r || r.a === r.b) continue;
    const other = r.a === threadId ? r.b : r.b === threadId ? r.a : null;
    if (!other) continue;
    const g = byOther.get(other) || { otherThreadId: other, otherTitle: titles?.[other]?.title || null, actors: [], seen: new Set(), webs: [] };
    for (const a of Array.isArray(r.actors) ? r.actors : []) {
      const k = String(a).trim().toLowerCase();
      if (k && !g.seen.has(k)) { g.seen.add(k); g.actors.push(String(a).trim()); }
    }
    g.webs.push({ country: r.country || null, generatedAt: r.generatedAt || null, freshness: analysisTextState(r.generatedAt, now) });
    byOther.set(other, g);
  }
  return [...byOther.values()]
    .map((g) => ({ otherThreadId: g.otherThreadId, otherTitle: g.otherTitle, actors: g.actors, webs: g.webs, weight: g.actors.length }))
    .filter((g) => g.weight > 0)
    .sort((x, y) => y.weight - x.weight || String(x.otherTitle).localeCompare(String(y.otherTitle)));
}

function provenanceOf(webLists) {
  const byCountry = new Map();
  for (const w of webLists.flat()) {
    if (!w?.generatedAt) continue;
    const t = Date.parse(w.generatedAt);
    if (!Number.isFinite(t)) continue;
    const name = w.country || null;
    if (!name) continue;
    if (!byCountry.has(name) || byCountry.get(name) < t) byCountry.set(name, t);
  }
  if (!byCountry.size) return null;
  const countries = [...byCountry.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  return { countries, asOf: new Date(Math.max(...byCountry.values())).toISOString() };
}

export function deriveFromIndex(index, threadId, now = Date.now()) {
  if (!index) return { fedInto: [], fedFrom: [], shared: [], hiddenOlder: 0, provenance: null, state: 'no_index', meta: null, hasIndex: false };
  const meta = index.threads?.[threadId] || null;
  const links = index.links || [];
  const usable = (l) => analysisTextState(l.generatedAt, now) !== 'hidden';
  const fedInto = links.filter((l) => l.from === threadId && usable(l)).map((l) => row(l, 'target', l.to, index.threads, now)).sort(byConfidence);
  const fedFrom = links.filter((l) => l.to === threadId && usable(l)).map((l) => row(l, 'source', l.from, index.threads, now)).sort(byConfidence);
  const sharedUsable = (index.shared || []).filter((r) => (r.a === threadId || r.b === threadId) && usable(r));
  const shared = mergeShared(sharedUsable, threadId, index.threads, now);
  const hidden = new Set();
  for (const l of links) {
    if ((l.from === threadId || l.to === threadId) && !usable(l)) hidden.add(`l:${l.from === threadId ? l.to : l.from}`);
  }
  for (const r of index.shared || []) {
    if ((r.a === threadId || r.b === threadId) && r.a !== r.b && !usable(r)) hidden.add(`s:${r.a === threadId ? r.b : r.a}`);
  }
  const provenance = provenanceOf([
    links.filter((l) => (l.from === threadId || l.to === threadId) && usable(l)),
    sharedUsable,
  ]);
  const state = meta ? ((fedInto.length || fedFrom.length) ? 'linked' : (meta.state === 'linked' ? 'analysed_no_links' : meta.state)) : null;
  return { fedInto, fedFrom, shared, hiddenOlder: hidden.size, provenance, state, meta, hasIndex: true };
}

export function distinctTargets(rows, key = 'targetThreadId') {
  return new Set((rows || []).map((r) => r[key])).size;
}
