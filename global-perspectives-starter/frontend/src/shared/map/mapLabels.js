const FALLBACK_CHAR_W = 6.2;
const LINE_H = 14;
const PAD = 3;
const GAP = 6;
const EDGE = 8;
const MAX_TEXT_W = 220;

export const SHORT_MAP_PX = 240;

export function canvasMeasure(font) {
  let ctx = null;
  try {
    const canvasOk = typeof document !== 'undefined' && !/jsdom/i.test(globalThis.navigator?.userAgent || '');
    ctx = canvasOk ? document.createElement('canvas').getContext('2d') : null;
    if (ctx) ctx.font = font;
  } catch { ctx = null; }
  if (ctx && typeof ctx.measureText === 'function') {
    return (text) => ctx.measureText(String(text)).width;
  }
  return (text) => String(text).length * FALLBACK_CHAR_W;
}

function ellipsize(text, measure) {
  if (measure(text) <= MAX_TEXT_W) return text;
  let t = text;
  while (t.length > 1 && measure(`${t}…`) > MAX_TEXT_W) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

const hits = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

export function placeMapLabels(items, { width, height = Infinity, obstacles = [], measure = null, max = Infinity }) {
  const m = measure || ((t) => String(t).length * FALLBACK_CHAR_W);
  const markerBoxes = obstacles.map((o) => ({ id: o.id, x0: o.x - o.r, x1: o.x + o.r, y0: o.y - o.r, y1: o.y + o.r }));
  const boxes = [];
  const placed = [];
  for (const it of items) {
    if (placed.length >= max) break;
    if (it.x < 0 || it.x > width || it.y < 0 || it.y > height) continue;
    const text = ellipsize(String(it.text || ''), m);
    if (!text) continue;
    const w = m(text) + PAD * 2;
    const d = it.r + GAP;
    const spots = [
      { anchor: 'start', x0: it.x + d, y: it.y },
      { anchor: 'end', x0: it.x - d - w, y: it.y },
      { anchor: 'middle', x0: it.x - w / 2, y: it.y - d - LINE_H / 2 },
      { anchor: 'middle', x0: it.x - w / 2, y: it.y + d + LINE_H / 2 },
    ];
    for (const sp of spots) {
      const box = { x0: sp.x0, x1: sp.x0 + w, y0: sp.y - LINE_H / 2, y1: sp.y + LINE_H / 2 };
      if (box.x0 < EDGE || box.x1 > width - EDGE || box.y0 < 0 || box.y1 > height) continue;
      if (boxes.some((b) => hits(box, b)) || markerBoxes.some((b) => b.id !== it.id && hits(box, b))) continue;
      boxes.push(box);
      const x = sp.anchor === 'start' ? box.x0 + PAD : sp.anchor === 'end' ? box.x1 - PAD : sp.x0 + w / 2;
      placed.push({ id: it.id, x, y: sp.y + 4, anchor: sp.anchor, text, full: it.text });
      break;
    }
  }
  return placed;
}
