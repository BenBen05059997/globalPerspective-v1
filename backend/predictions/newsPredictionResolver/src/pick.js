'use strict';

const MIN_HITS = 2;
const MIN_SHARE = 0.25;
const COPY_HOURS = 48;

const STOP = new Set(['the', 'and', 'for', 'that', 'with', 'from', 'will', 'has', 'have', 'had', 'its', 'are', 'was', 'were', 'this', 'than', 'into', 'over', 'not', 'any',
  'more', 'their', 'after', 'before', 'but', 'they', 'them', 'his', 'her', 'she', 'who', 'which', 'what', 'when', 'where', 'how', 'all', 'also', 'been', 'being',
  'would', 'could', 'should', 'may', 'might', 'can', 'did', 'does', 'one', 'two', 'out', 'about', 'against', 'between', 'during', 'under', 'per', 'via', 'amid']);

const singular = (w) => (w.length > 4 ? w.replace(/ies$/, 'y').replace(/sses$/, 'ss').replace(/([^s])s$/, '$1') : w);

function wordsOf(text) {
  const plain = String(text || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9]+/g, ' ');
  return [...new Set(plain.split(' ').filter((w) => w.length >= 3 && !STOP.has(w)).map(singular))];
}

const titleKey = (title) => String(title || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function makeIndex(articles) {
  const docs = [...articles].sort((a, b) => String(a.at).localeCompare(String(b.at)) || String(a.eventId).localeCompare(String(b.eventId)));
  const postings = new Map();
  docs.forEach((d, i) => {
    for (const w of wordsOf(`${d.title} ${d.summary}`)) { const list = postings.get(w); if (list) list.push(i); else postings.set(w, [i]); }
  });
  return { docs, postings };
}

function pick(index, text, { from, to, drawn, shown = [] }) {
  const n = index.docs.length;
  const weights = wordsOf(text).filter((w) => index.postings.has(w)).map((w) => [w, Math.log(1 + n / index.postings.get(w).length)]);
  const total = weights.reduce((s, [, x]) => s + x, 0);
  const scores = new Map();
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
  const placed = new Map();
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
