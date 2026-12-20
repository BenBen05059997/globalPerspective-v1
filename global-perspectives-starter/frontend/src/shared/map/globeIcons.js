const ATLAS_K = 4;
const CELL = 16 * ATLAS_K;
const DIAMOND_FILL = 28 / 32;
const CORNER_CELL = 48;
const CORNER_ANCHOR = 8;
const CORNER_ARM = 7;
const CORNER_STROKE = 2;

export const BRACKET_GAP = 9;

export const ICON_MAPPING = {
  diamond: { x: 0, y: 0, width: CELL, height: CELL, anchorX: CELL / 2, anchorY: CELL / 2, mask: true },
  corner: { x: CELL, y: 0, width: CORNER_CELL, height: CORNER_CELL, anchorX: CORNER_ANCHOR, anchorY: CORNER_ANCHOR, mask: true },
};
export const ATLAS_W = CELL + CORNER_CELL;
export const ATLAS_H = CELL;

export const CORNER_SIZE = CORNER_CELL / ATLAS_K;

export const diamondSize = (k) => (k * 2) / DIAMOND_FILL;

export function bracketCorners(b) {
  return [
    { offset: [-b, -b], angle: 0 },
    { offset: [b, -b], angle: -90 },
    { offset: [b, b], angle: -180 },
    { offset: [-b, b], angle: -270 },
  ];
}

let atlas = null;
export function getIconAtlas() {
  if (atlas) return atlas;
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = ATLAS_W; cv.height = ATLAS_H;
  let g = null;
  try { g = cv.getContext('2d'); } catch { g = null; }
  if (!g) return null;
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  const d = ICON_MAPPING.diamond; const h = (CELL / 2) * DIAMOND_FILL;
  g.beginPath(); g.moveTo(d.x + CELL / 2, CELL / 2 - h); g.lineTo(d.x + CELL / 2 + h, CELL / 2); g.lineTo(d.x + CELL / 2, CELL / 2 + h); g.lineTo(d.x + CELL / 2 - h, CELL / 2); g.closePath(); g.fill();
  const c = ICON_MAPPING.corner; const arm = CORNER_ARM * ATLAS_K; const w = CORNER_STROKE * ATLAS_K;
  g.lineWidth = w; g.lineCap = 'butt'; g.lineJoin = 'miter';
  g.beginPath(); g.moveTo(c.x + CORNER_ANCHOR + arm, CORNER_ANCHOR); g.lineTo(c.x + CORNER_ANCHOR, CORNER_ANCHOR); g.lineTo(c.x + CORNER_ANCHOR, CORNER_ANCHOR + arm); g.stroke();
  atlas = cv;
  return atlas;
}
