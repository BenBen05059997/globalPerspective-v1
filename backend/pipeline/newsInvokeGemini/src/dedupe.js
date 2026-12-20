'use strict';

const { canonicalUrl } = require('./_shared/record');

const PRE_JACCARD = 0.6;
const POST_JACCARD = 0.5;

const STOP = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'to', 'at', 'as', 'for', 'and', 'by', 'with', 'is', 'are', 'after', 'amid', 'says']);

function titleTokens(title) {
  const words = String(title || '').toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1').split(/[^\p{L}\p{N}.]+/u)
    .map((w) => w.replace(/^\.+|\.+$/g, '')).filter((w) => w && !STOP.has(w));
  return new Set(words);
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function titleNumbers(title) {
  const nums = String(title || '').replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) || [];
  return new Set(nums);
}

function collapseSameEvent(articles) {
  const kept = [];
  let collapsed = 0;
  for (const a of articles || []) {
    const canon = canonicalUrl(a.url) || a.url;
    const tokens = titleTokens(a.title);
    const hit = kept.findIndex((k) => k.canon === canon || jaccard(k.tokens, tokens) >= PRE_JACCARD);
    if (hit < 0) { kept.push({ a, canon, tokens }); continue; }
    collapsed += 1;
    if ((a.description || '').length > (kept[hit].a.description || '').length) kept[hit] = { a, canon: kept[hit].canon, tokens: kept[hit].tokens };
  }
  return { items: kept.map((k) => k.a), collapsed };
}

function dropRepeatTopics(topics, earlierTitles) {
  const earlier = (earlierTitles || []).filter(Boolean).map((title) => ({ title, tokens: titleTokens(title), nums: titleNumbers(title) }));
  const keptTopics = [];
  const dropped = [];
  for (const t of topics || []) {
    const tokens = titleTokens(t.title);
    const nums = titleNumbers(t.title);
    const match = earlier.find((e) => jaccard(e.tokens, tokens) >= POST_JACCARD);
    if (match && ![...nums].some((n) => !match.nums.has(n))) dropped.push({ title: t.title, repeats: match.title });
    else keptTopics.push(t);
  }
  return { topics: keptTopics, dropped };
}

function newestPerFeed(articles, n) {
  const byFeed = new Map();
  (articles || []).forEach((a, i) => {
    const k = a.feed || a.source || '';
    if (!byFeed.has(k)) byFeed.set(k, []);
    byFeed.get(k).push({ a, i, t: a.publishedAt ? Date.parse(a.publishedAt) : -Infinity });
  });
  const keep = new Set();
  for (const rows of byFeed.values()) {
    rows.sort((x, y) => (y.t - x.t) || (x.i - y.i)).slice(0, n).forEach((r) => keep.add(r.i));
  }
  return (articles || []).filter((_, i) => keep.has(i));
}

module.exports = { newestPerFeed, collapseSameEvent, dropRepeatTopics, titleTokens, jaccard };
