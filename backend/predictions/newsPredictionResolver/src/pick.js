'use strict';

// PICK (decision 0069): no model, no network. Which saved articles, of any feed, are worth showing the judge for one question.
// The words of the question and of its story title are weighted by how rare each is in the saved articles. An article is a candidate
// when it shares at least MIN_HITS of those words and MIN_SHARE of their total weight. The strongest MAX_AFTER written at or after
// the draw and the strongest MAX_BEFORE written before it are kept, so articles from before the draw never push out the ones after it.

const MIN_HITS = 2;
const MIN_SHARE = 0.25;
const MAX_AFTER = 12;
const MAX_BEFORE = 4;

const STOP = new Set(['the', 'and', 'for', 'that', 'with', 'from', 'will', 'has', 'have', 'had', 'its', 'are', 'was', 'were', 'this', 'than', 'into', 'over', 'not', 'any',
  'more', 'their', 'after', 'before', 'but', 'they', 'them', 'his', 'her', 'she', 'who', 'which', 'what', 'when', 'where', 'how', 'all', 'also', 'been', 'being',
  'would', 'could', 'should', 'may', 'might', 'can', 'did', 'does', 'one', 'two', 'out', 'about', 'against', 'between', 'during', 'under', 'per', 'via', 'amid']);

// A plural ending is cut so "ballots" meets "ballot"; nothing else is stemmed.
const singular = (w) => (w.length > 4 ? w.replace(/ies$/, 'y').replace(/sses$/, 'ss').replace(/([^s])s$/, '$1') : w);

/** The distinct words of a text: lower case, accents and possessives removed, 3 characters or more, no stop words. */
function wordsOf(text) {
  const plain = String(text || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9]+/g, ' ');
  return [...new Set(plain.split(' ').filter((w) => w.length >= 3 && !STOP.has(w)).map(singular))];
}

/** Index the articles once per run. articles = [{at, title, summary, ...}] -> {docs (oldest first), postings: Map(word -> [doc number])}. */
function makeIndex(articles) {
  const docs = [...articles].sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.eventId).localeCompare(String(b.eventId)));
  const postings = new Map();
  docs.forEach((d, i) => {
    for (const w of wordsOf(`${d.title} ${d.summary}`)) { const list = postings.get(w); if (list) list.push(i); else postings.set(w, [i]); }
  });
  return { docs, postings };
}

/**
 * The candidates for one text among the articles written from `from` to `to` (ISO times): those written at or after `drawn` first
 * (at most MAX_AFTER), then those written before it (at most MAX_BEFORE), each group strongest first.
 */
function pick(index, text, { from, to, drawn }) {
  const n = index.docs.length;
  // a word no saved article holds cannot tell articles apart: it is left out of the total
  const weights = wordsOf(text).filter((w) => index.postings.has(w)).map((w) => [w, Math.log(1 + n / index.postings.get(w).length)]);
  const total = weights.reduce((s, [, x]) => s + x, 0);
  const scores = new Map(); // doc number -> [weight shared, words shared]
  for (const [w, x] of weights) {
    for (const i of index.postings.get(w)) {
      const at = index.docs[i].at;
      if (at < from || at > to) continue;
      const s = scores.get(i) || [0, 0];
      s[0] += x; s[1] += 1;
      scores.set(i, s);
    }
  }
  const found = [...scores].filter(([, [s, hits]]) => hits >= MIN_HITS && s >= MIN_SHARE * total)
    .sort((a, b) => b[1][0] - a[1][0] || a[0] - b[0]).map(([i]) => index.docs[i]);
  return [...found.filter((d) => d.at >= drawn).slice(0, MAX_AFTER), ...found.filter((d) => d.at < drawn).slice(0, MAX_BEFORE)];
}

module.exports = { MIN_HITS, MIN_SHARE, MAX_AFTER, MAX_BEFORE, wordsOf, makeIndex, pick };
