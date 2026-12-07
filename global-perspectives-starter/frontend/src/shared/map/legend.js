// legend — the approved default map tokens, as pure
// helpers so the globe (deck.gl), the radar (SVG), the Key panel and the alert cards all read the
// SAME channel rules and can never drift apart. Each visual channel means exactly one thing:
//
//   shape      = what it is   ◆ official GDACS alert · soft haloed dot = a situation at an
//                             approximate place · country wash = a story with no exact place ·
//                             accent ring and brackets = the selected item
//   hue        = crisis type only (never severity, never GDACS's own traffic-light colour)
//   size       = severity: 4 fixed steps; a double ring is reserved for HIGH only
//   brightness = freshness: live <24h glow → 1–7d plain → 7–30d desaturated + "older" → 30d+
//                hidden from the map (and counted, never silently dropped)
//
// Motion is NOT decided here (pulse.js owns the pulse budget, MOTION_BUDGET.pulses).
import { freshnessState } from '@/shared/lib/freshness.js';

export const TIERS = ['low', 'moderate', 'elevated', 'high'];

// USGS-style steps, not a smooth scale: LOW r4 · MODERATE r6.5 · ELEVATED r9 ·
// HIGH r9 + an outer ring at r14. The double ring — not a bigger dot — is what marks HIGH.
const TIER_SIZE = {
  low: { r: 4, ringR: null },
  moderate: { r: 6.5, ringR: null },
  elevated: { r: 9, ringR: null },
  high: { r: 9, ringR: 14 },
};

/** tierSize(tier) -> { r, doubleRing, ringR } — core radius (px) and the HIGH-only outer ring. */
export function tierSize(tier) {
  const t = TIER_SIZE[tier] || TIER_SIZE.low;
  return { r: t.r, doubleRing: t.ringR != null, ringR: t.ringR };
}

/**
 * markerKind(situation) -> 'alert' | 'situation' | null
 * 'alert' = an official GDACS alert (exact place from the feed); 'situation' = a news situation
 * placed at its main country's centroid (an approximate place). Stories with no situation are a
 * third kind ('story') that never reaches this helper — they only ever shade their country.
 */
export function markerKind(s) {
  if (!s) return null;
  return s.source === 'gdacs' ? 'alert' : 'situation';
}

const KIND_SHAPE = { alert: 'diamond', situation: 'soft-dot', story: 'country-wash' };
/** markerShape(kind) -> 'diamond' | 'soft-dot' | 'country-wash' | null */
export function markerShape(kind) {
  return KIND_SHAPE[kind] || null;
}

const KIND_LABEL = {
  alert: 'official disaster alert (GDACS)',
  situation: 'news situation, approximate place',
  story: 'story with no exact place',
};
export function kindLabel(kind) {
  return KIND_LABEL[kind] || '';
}

/**
 * situationFreshness(situation, now) -> 'live' | 'plain' | 'older' | 'hidden'
 * Age is measured from the situation's last change (else when it opened). A record carrying no
 * timestamp at all is shown 'plain' — never 'live' (we can't claim it's fresh) and never hidden
 * (we can't claim it's stale either). A GDACS alert the feed still lists (`listed`, set by the tracker)
 * is never 'hidden': the feed keeps an Orange/Red event until it ends, however long since it last
 * changed, so it stays on the map as 'older' instead of expiring after 30 days.
 */
export function situationFreshness(s, now = Date.now()) {
  const iso = s?.last_change_at || s?.opened_at || null;
  if (!iso) return 'plain';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 'plain';
  const state = freshnessState((now - t) / 86400000);
  return state === 'hidden' && s.listed === true ? 'older' : state;
}

const FRESH_CLASS = { live: 'mk-fresh-live', plain: 'mk-fresh-plain', older: 'mk-fresh-older', hidden: 'mk-fresh-hidden' };
/** freshnessClass(state) -> the brightness class name for a freshness state. */
export function freshnessClass(state) {
  return FRESH_CLASS[state] || FRESH_CLASS.hidden;
}

/**
 * freshnessLook(state) -> { visible, glow, desaturate, older } — what each map renderer draws:
 * live glows; plain is full hue without glow; older is desaturated with an "older" label; hidden
 * is not drawn at all.
 */
export function freshnessLook(state) {
  switch (state) {
    case 'live': return { visible: true, glow: true, desaturate: false, older: false };
    case 'plain': return { visible: true, glow: false, desaturate: false, older: false };
    case 'older': return { visible: true, glow: false, desaturate: true, older: true };
    default: return { visible: false, glow: false, desaturate: false, older: false };
  }
}

// Lead lighting (features/map/lib/leadLighting.js): a country wash's `strength` is brightness only,
// the same crisis-type hue, never a level colour (decision 0013). The one source for both maps and the
// Map key swatches (first-screen SPEC 11.3):
//   fill  = multiplier on the map's own wash fill alpha (0 = no fill)
//   line  = multiplier on the map's own outline alpha
//   width = outline width in px, or null = the map's own width
// 'strong' (the newest step's country): the wash doubled plus a near-full 2 px outline in the hue; the
// radar also draws that outline above the pin halos. 'faint' (the story's other countries): an outline
// only, today's alpha, 1.5 px, no fill, so a large faint country never outweighs the strong one. No
// `strength`: { 1, 1, null }, exactly as before.
const SHADE_STRENGTH = {
  strong: { fill: 2, line: 1.8, width: 2 },
  faint: { fill: 0, line: 1, width: 1.5 },
  none: { fill: 1, line: 1, width: null },
};
/** shadeStrength(strength) -> { fill, line, width } for a country wash ('strong' | 'faint' | none); see above. */
export function shadeStrength(strength) {
  return SHADE_STRENGTH[strength] || SHADE_STRENGTH.none;
}

/** hexToRgb('#rrggbb') -> [r, g, b]; null for anything unparseable. */
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * desaturateRgb(rgb, amount) — the "older" look: pull each channel toward the colour's own
 * luminance grey by `amount` (0 = unchanged, 1 = fully grey). Keeps the hue family readable
 * (the political violet turns a greyed violet) while clearly reading as faded.
 */
export function desaturateRgb(rgb, amount = 0.6) {
  if (!Array.isArray(rgb) || rgb.length < 3) return rgb;
  const [r, g, b] = rgb;
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  return [r, g, b].map((c) => Math.round(c + (l - c) * amount));
}

function rgbToHex(rgb) {
  return `#${rgb.map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`;
}

/** markerHex(hex, freshState) — the hue to draw with, faded for the 'older' band. */
export function markerHex(hex, freshState) {
  if (freshState !== 'older') return hex;
  const rgb = hexToRgb(hex);
  return rgb ? rgbToHex(desaturateRgb(rgb)) : hex;
}
