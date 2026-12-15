'use strict';

// PICK (decision 0069): no model, no network. Which saved articles, of any feed, the judge has to read for one question.
// The words of the question and of its story title are weighted by how rare each is in the saved articles. An article is a candidate
// when it shares at least MIN_HITS of those words and MIN_SHARE of their total weight. EVERY candidate is returned, strongest first:
// nothing is cut here, because a `no` may only stand once the judge has read them all (gather.js pages them, draft.js reads the pages).
// A wire story carried by several feeds is placed once: its copies follow behind every other report. A copy is never dropped, because
// each feed writes its own text for it (measured 2026-12-15: in 341 of the 433 copies in the record the two feeds give different texts).

const MIN_HITS = 2;
const MIN_SHARE = 0.25;
const COPY_HOURS = 48; // the same title from another feed within this time is a copy of one wire story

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

// A title as compared between items: lower case, no accents, no punctuation.
const titleKey = (title) => String(title || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Index the articles once per run. articles = [{at, title, summary, outlet, ...}] -> {docs (oldest first), postings: Map(word -> [doc number])}. */
function makeIndex(articles) {
  const docs = [...articles].sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.eventId).localeCompare(String(b.eventId)));
  const postings = new Map();
  docs.forEach((d, i) => {
    for (const w of wordsOf(`${d.title} ${d.summary}`)) { const list = postings.get(w); if (list) list.push(i); else postings.set(w, [i]); }
  });
  return { docs, postings };
}

/**
 * Every candidate for one text among the articles written from `from` to `to` (ISO times):
 * -> { after: those written at or after `drawn`, before: those written before it }, each strongest first (equal strength: oldest first),
 * the copies last. A copy is an article with the title of a stronger candidate, or of a report in `shown` ([{title, outlet, at}], what the
 * judge is shown anyway), from another feed within COPY_HOURS. The same feed repeats a title for different reports (a daily update), so
 * that is not a copy.
 */
function pick(index, text, { from, to, drawn, shown = [] }) {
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
  const placed = new Map(); // titleKey -> the reports already placed under that title
  const place = (x) => {
    const key = titleKey(x.title);
    const same = placed.get(key) || [];
    const copy = Boolean(key) && same.some((y) => y.outlet !== x.outlet && Math.abs(Date.parse(y.at) - Date.parse(x.at)) <= COPY_HOURS * 3600000);
    placed.set(key, [...same, x]);
    return copy;
  };
  shown.forEach(place);
  const firsts = [];
  const copies = [];
  for (const doc of found) (place(doc) ? copies : firsts).push(doc);
  const ranked = [...firsts, ...copies];
  return { after: ranked.filter((d) => d.at >= drawn), before: ranked.filter((d) => d.at < drawn) };
}

module.exports = { MIN_HITS, MIN_SHARE, COPY_HOURS, wordsOf, titleKey, makeIndex, pick };
