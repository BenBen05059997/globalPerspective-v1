'use strict';

const crypto = require('crypto');

const JOIN_MIN_SCORE = 0.4;
const JOIN_MIN_KW = 0.15;

const THREAD_STOP_WORDS = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'of', 'and', 'or',
  'is', 'are', 'was', 'were', 'as', 'by', 'its', 'be', 'with', 'from',
]);

function slugify(value, fallback = '') {
  if (typeof value !== 'string') {
    return fallback;
  }
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 80) || fallback;
}

function generateThreadId(topic) {
  const slug = slugify(topic.title || 'topic', 'topic').slice(0, 30);
  const hash = crypto.createHash('sha1').update(topic.title || '').digest('hex').slice(0, 6);
  return `thread-${slug}-${hash}`;
}

function topicSignature(topic) {
  const titleWords = String(topic.title || '')
    .toLowerCase().split(/\W+/)
    .filter(w => w.length > 2 && !THREAD_STOP_WORDS.has(w));
  const keywords = (topic.search_keywords || []).map(k => String(k).toLowerCase());
  return new Set([...titleWords, ...keywords]);
}

function jaccard(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const item of setA) { if (setB.has(item)) intersection++; }
  return intersection / (setA.size + setB.size - intersection);
}

function joinScore(topic, pastEntry) {
  const kwScore = jaccard(topicSignature(topic), topicSignature(pastEntry));
  const regionsA = new Set((topic.regions || []).map(r => String(r).toLowerCase()));
  const regionsB = new Set((pastEntry.regions || []).map(r => String(r).toLowerCase()));
  const regionScore = jaccard(regionsA, regionsB);
  const categoryScore = (topic.category || '') === (pastEntry.category || '') ? 1 : 0;
  return { score: (0.5 * kwScore) + (0.3 * regionScore) + (0.2 * categoryScore), kwScore };
}

function normalizeTitle(title) {
  return String(title || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const passesJoin = ({ score, kwScore }) => score >= JOIN_MIN_SCORE && kwScore >= JOIN_MIN_KW;

const continuesEntry = (topic, entry) => Boolean(normalizeTitle(topic.continues_topic)) && normalizeTitle(entry.title) === normalizeTitle(topic.continues_topic);
const sameTitle = (topic, entry) => Boolean(normalizeTitle(topic.title)) && normalizeTitle(entry.title) === normalizeTitle(topic.title);

function continuesThreadId(topic) {
  const v = topic && topic.continues_thread;
  return typeof v === 'string' && /^thread-\S+$/.test(v.trim()) ? v.trim() : null;
}

function warnBadContinuesThread(topic) {
  const v = topic && topic.continues_thread;
  if (v === undefined || v === null || continuesThreadId(topic)) return;
  console.warn(`[join] ignoring bad continues_thread ${JSON.stringify({ topicId: topic.id || topic.topicId || null, continues_thread: v })}`);
}

function matchThread(topic, pastEntries = []) {
  const withThread = pastEntries.filter(e => e && e.threadId);
  const direct = continuesThreadId(topic);
  if (direct) {
    const matched = withThread.find(e => e.threadId === direct) || null;
    return { threadId: direct, via: 'continues_thread', ...(matched ? joinScore(topic, matched) : { score: 0, kwScore: 0 }), matched };
  }
  const latest = (entry) => Math.max(0, ...withThread.filter(e => e.threadId === entry.threadId)
    .map(e => Date.parse(e.archivedAt || e.date || '')).filter(Number.isFinite));
  const newest = (entries) => entries.reduce((best, e) => !best || latest(e) > latest(best) ? e : best, null);
  const cont = newest(withThread.filter(e => continuesEntry(topic, e)));
  const same = newest(withThread.filter(e => sameTitle(topic, e)));
  if (cont && same && cont.threadId !== same.threadId) {
    const chosen = latest(same) > latest(cont) ? same : cont;
    const via = chosen === same ? 'title' : 'continues_topic';
    return { threadId: chosen.threadId, via, ...joinScore(topic, chosen), matched: chosen,
      conflict: { continuesThreadId: cont.threadId, titleThreadId: same.threadId, chosenThreadId: chosen.threadId,
        continuesLatest: latest(cont), titleLatest: latest(same), reason: 'latest-thread-entry', tie: latest(cont) === latest(same) } };
  }
  if (cont) return { threadId: cont.threadId, via: 'continues_topic', ...joinScore(topic, cont), matched: cont };
  if (same) return { threadId: same.threadId, via: 'title', ...joinScore(topic, same), matched: same };

  let best = null;
  let bestAny = { score: 0, kwScore: 0 };
  for (const entry of withThread) {
    const s = joinScore(topic, entry);
    if (s.score > bestAny.score) bestAny = s;
    if (passesJoin(s) && (!best || s.score > best.score)) best = { ...s, entry };
  }
  if (best) return { threadId: best.entry.threadId, via: 'score', score: best.score, kwScore: best.kwScore, matched: best.entry };
  return { threadId: null, via: 'new', score: bestAny.score, kwScore: bestAny.kwScore, matched: null };
}

function joinRecord(topic, pastEntries = []) {
  warnBadContinuesThread(topic);
  const m = matchThread(topic, pastEntries);
  const round = (n) => Math.round(n * 1000) / 1000;
  return {
    topicId: topic.id || topic.topicId || null,
    threadId: m.threadId || generateThreadId(topic),
    via: m.via,
    score: round(m.score),
    kwScore: round(m.kwScore),
    ...(m.conflict ? { conflict: m.conflict } : {}),
  };
}

function joinRun(topics, pastEntries = []) {
  topics.forEach(warnBadContinuesThread);
  const records = topics.map(t => ({ topicId: t.id || t.topicId || null, ...matchThread(t, pastEntries) }));
  const pending = new Set(records.flatMap((r,i) => r.threadId ? [] : [i]));
  while (pending.size) {
    let progressed = false;
    for (const i of pending) {
      const assigned = topics.flatMap((t,j) => pending.has(j) ? [] : [{ ...t, threadId: records[j].threadId }]);
      let match = matchThread(topics[i], assigned);
      if (!match.threadId) {
        const reverse = assigned.find(t => continuesEntry(t, topics[i]));
        if (reverse) match = { threadId: reverse.threadId, via: 'continues_topic', ...joinScore(topics[i],reverse), matched: reverse };
      }
      if (!match.threadId) continue;
      records[i] = { topicId: records[i].topicId, ...match, via: `run-${match.via}`,
        runAnchorTopicId: match.matched?.id || match.matched?.topicId || null };
      pending.delete(i);
      progressed = true;
    }
    if (!progressed) {
      const i = pending.values().next().value;
      records[i].threadId = generateThreadId(topics[i]);
      pending.delete(i);
    }
  }
  const round = n => Math.round(n * 1000) / 1000;
  return records.map(r => ({ topicId: r.topicId, threadId: r.threadId, via: r.via, score: round(r.score), kwScore: round(r.kwScore),
    ...(r.conflict ? { conflict: r.conflict } : {}), ...(r.runAnchorTopicId ? { runAnchorTopicId: r.runAnchorTopicId } : {}) }));
}

function relatedEntries(topic, pastEntries = []) {
  return pastEntries.filter(e => continuesEntry(topic, e) || sameTitle(topic, e) || passesJoin(joinScore(topic, e)));
}

module.exports = {
  JOIN_MIN_SCORE, JOIN_MIN_KW,
  slugify, generateThreadId, normalizeTitle, topicSignature, jaccard, joinScore, passesJoin, matchThread, joinRecord, joinRun, relatedEntries,
};
