function isHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

export function renumberWebCitations(text, webSources, { nativeNumbering = false } = {}) {
  const raw = typeof text === 'string' ? text : '';
  const numbered = (Array.isArray(webSources) ? webSources : [])
    .filter((w) => w && isHttpUrl(w.url))
    .map((w, i) => ({ n: i + 1, title: w.title || w.url, url: w.url }));

  if (!nativeNumbering || numbered.length === 0) {
    return { text: raw, webSources: numbered };
  }

  let out = raw;
  for (const { n } of numbered) {
    out = out.split(`[${n}]`).join(`[W${n}]`);
  }
  return { text: out, webSources: numbered };
}

export function extractCitedWebNumbers(text) {
  const out = [];
  const seen = new Set();
  const re = /\[W(\d{1,3})\]/g;
  let m;
  while ((m = re.exec(text || ''))) {
    const n = Number(m[1]);
    if (!seen.has(n)) { seen.add(n); out.push(n); }
  }
  return out;
}

export function webLinkMap(webSources) {
  const map = {};
  for (const w of webSources || []) {
    if (w && isHttpUrl(w.url)) map[`W${w.n}`] = w.url;
  }
  return map;
}
