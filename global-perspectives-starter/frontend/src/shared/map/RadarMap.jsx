import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { CRISIS_HUE } from '@/shared/lib/crisisHue.js';
import { TOKENS } from '@/shared/styles/tokens.js';
import { statusGlyph } from '@/shared/lib/statusGlyph.js';
import { placeMapLabels, canvasMeasure, SHORT_MAP_PX } from '@/shared/map/mapLabels.js';
import { land, FRAME } from '@/shared/map/landGeometry.js';
import { TIER_LABEL, iso3Name } from '@/shared/lib/situationLabels.js';
import {
  bearingDeg, beamCrossed, lapAngle, LAP_START_DEG, gainedIds, NO_CARDS, enqueueCard, advanceCards,
  agoShort, scanCardText, scanControlLabel,
} from '@/shared/map/radar.js';
import { ISO3_TO_NUM, ISO3_CENTROID_FALLBACK } from '@/shared/map/countryGeo.js';
import { pulseSet, MOTION_BUDGET } from '@/shared/map/pulse.js';
import { gdacsLevelBadge } from '@/shared/map/gdacsLevel.js';
import {
  tierSize, markerKind, kindLabel, situationFreshness, freshnessLook, freshnessClass, markerHex, shadeStrength,
} from '@/shared/map/legend.js';
import '@/shared/ui/primitives.css';
import '@/shared/map/mapKit.css';
import '@/shared/map/RadarMap.css';

// iso3 -> country polygon, for H2 country shading (M5a). Built once from the same bundled
// topojson RadarMap already draws coastlines from.
const NUM_TO_FEATURE = {};
for (const f of land.features) NUM_TO_FEATURE[f.id] = f;
function shadeFeature(iso3) { const num = ISO3_TO_NUM[iso3]; return num ? NUM_TO_FEATURE[num] : null; }

const TRAIL_DEG = 30;  // the beam's faint trail behind its leading edge
const CARD_MS = 3000;  // how long a beam-pass card stays up (C6 R4)
const CARD_W = 220;    // beam-pass card width (px)
const MAX_LABELS = 8;  // most marker labels drawn at once (see the label rule where they are laid out)
const CARD_GAP = 10;   // card ↔ marker gap (px)

// The beam (C6 R1): faint and thin, about a quarter of the old full-accent edge. `angle` is the
// screen bearing of the leading edge; +90 converts it to the CSS conic-gradient convention (§3).
function beamGradient(angle) {
  const from = angle + 90 - TRAIL_DEG;
  return `conic-gradient(from ${from}deg, transparent 0deg, `
    + `color-mix(in srgb, var(--accent) 6%, transparent) ${TRAIL_DEG * 0.75}deg, `
    + `color-mix(in srgb, var(--accent) 25%, transparent) ${TRAIL_DEG}deg, transparent ${TRAIL_DEG + 0.4}deg, transparent 360deg)`;
}

function placeOf(s) {
  if (s.affected_names?.length) return s.affected_names[0];
  if (s.iso3_affected?.length) return iso3Name(s.iso3_affected[0]);
  return null;
}

// F2.21: `verb_label` is server data rendered via `.innerHTML` below (copied from the removed
// SituationMap.jsx flat component) — escape it so a label containing `<`/`&`/etc. can never be
// interpreted as markup in the tooltip.
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const hue = (s) => CRISIS_HUE[s.axis] || CRISIS_HUE.neutral;
const freshOf = (s) => situationFreshness(s, Date.now());

// ◆ — a square rotated 45°, `k` = half its diagonal.
function diamondPath(k) {
  return `M0,${-k}L${k},0L0,${k}L${-k},0Z`;
}
// HUD target brackets (legend §1 "selected"): four 6px L-corners around a `b`-radius box.
function bracketsPath(b) {
  const l = 6;
  return `M${-b},${-b + l}V${-b}H${-b + l}M${b - l},${-b}H${b}V${-b + l}`
    + `M${b},${b - l}V${b}H${b - l}M${-b + l},${b}H${-b}V${b - l}`;
}

function markerAriaLabel(s, fresh) {
  const place = placeOf(s);
  const level = gdacsLevelBadge(s);
  const glyph = statusGlyph(s);
  return [
    s.verb_label, place, kindLabel(markerKind(s)), level,
    `${TIER_LABEL[s.tier] || s.tier} severity`, s.axis,
    glyph ? glyph.label : null, fresh === 'older' ? 'older' : null,
  ].filter(Boolean).join(', ');
}

// The beam-pass card queue (C6 R4): lib/radar.js holds the pure queue; this hook only runs its
// clock and asks `place(id)` where the card goes (null = that marker is gone, nothing shown).
function useCardQueue(place) {
  const [card, setCard] = useState(null);
  const placeRef = useRef(place);
  placeRef.current = place;
  const state = useRef({ q: NO_CARDS, timer: null });
  const api = useMemo(() => {
    const sync = () => {
      const st = state.current;
      clearTimeout(st.timer);
      const cur = st.q.current;
      setCard(cur ? placeRef.current(cur.id) : null);
      if (cur) {
        st.timer = setTimeout(() => { st.q = advanceCards(st.q, Date.now(), CARD_MS); sync(); }, Math.max(0, cur.until - Date.now()));
      }
    };
    return {
      show(id) {
        const st = state.current;
        const wasIdle = !st.q.current;
        st.q = enqueueCard(st.q, id, Date.now(), CARD_MS);
        if (wasIdle && st.q.current) sync();
      },
      clear() { clearTimeout(state.current.timer); state.current.q = NO_CARDS; setCard(null); },
    };
  }, []);
  useEffect(() => api.clear, [api]);
  return [card, api];
}

/**
 * RadarMap — the flat console mode (M4): real coastlines (the bundled countries-110m data and
 * the ±60° crop frame from landGeometry.js), drawn once with d3/SVG. No WebGL, so it's also the automatic
 * fallback when the globe can't run.
 *
 * Colour plan C6 ("one sweep that reveals"): a faint beam runs ONE lap (lib/radar.js LAP_MS) the
 * first time there are markers and again whenever fresh data adds a situation, then stops; "Scan
 * again" runs another. Happening-now markers (lib/pulse.js pulseSet: changed in the last 12h, at
 * most 5) breathe; when the beam passes one, a short card shows beside it (queued, one at a time).
 * Every marker the beam passes still fires `onScan`, so its feed row highlights.
 *
 * Perf: land + markers are drawn once per data/selection change (an ordinary React effect); the
 * lap runs on a requestAnimationFrame loop that only rewrites the beam element's `background` —
 * no React re-render, no re-drawing land, per frame. Reduced motion: no lap, no cards, no
 * breathing (a still halo instead). The lap clock pauses while the tab is hidden.
 *
 * `scanControl` (default true): false hides the on-map "Scan again" / "Scanning…" box. `scanSignal`:
 * a number; each change runs one more lap (the phone puts "Scan again" in its Map key sheet). Under
 * SHORT_MAP_PX tall: no pin labels and no "Radar · real coastlines" credit.
 */
// Stable defaults: the draw effect lists `shading`, `linkArcs` and `countryRisk` as dependencies, and a
// `= []` default parameter is a NEW array every render (a caller that omits one re-ran the draw on every render).
const NONE = [];
export default function RadarMap({
  situations = NONE, focusId, onSelect, onScan, height = 560,
  shading = NONE, linkArcs = NONE, storyFocusIso3 = null, onSelectCountry, onHoverCountry, onFocusCountry, onLeaveCountry,
  countryRisk = NONE, onSelectCountryRisk, onHoverCountryRisk, onFocusCountryRisk, onLeaveCountryRisk, onFirstDraw, beamCards = true,
  scanControl = true, scanSignal,
}) {
  const onFirstDrawRef = useRef(onFirstDraw);
  onFirstDrawRef.current = onFirstDraw;
  const drewOnce = useRef(false);
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const beamRef = useRef(null);
  const tipRef = useRef(null);
  const markerElsRef = useRef(new Map());   // situation id -> its <g class="rd-marker"> node
  const bearingsRef = useRef(new Map());    // situation id -> bearing deg from map centre
  const projectionRef = useRef(null);
  const zoomTransformRef = useRef(null);    // F2.2: last user zoom/pan, reapplied after each redraw
  const seenIdsRef = useRef(new Set());     // situation ids the last lap trigger saw (C6 R1/R5)
  const onSelectRef = useRef(onSelect);
  const onScanRef = useRef(onScan);
  const onSelectCountryRef = useRef(onSelectCountry);
  const onHoverCountryRef = useRef(onHoverCountry);
  const onFocusCountryRef = useRef(onFocusCountry);
  const onLeaveCountryRef = useRef(onLeaveCountry);
  const onSelectCountryRiskRef = useRef(onSelectCountryRisk);
  const onHoverCountryRiskRef = useRef(onHoverCountryRisk);
  const onFocusCountryRiskRef = useRef(onFocusCountryRisk);
  const onLeaveCountryRiskRef = useRef(onLeaveCountryRisk);
  onSelectRef.current = onSelect;
  onScanRef.current = onScan;
  // `beamCards` false (phone, design round 8): the sweep shows no cards over the map; a tap on a dot opens the selection
  // sheet docked at the bottom instead. The sweep still marks the feed rows (onScan).
  const beamCardsRef = useRef(beamCards);
  beamCardsRef.current = beamCards;
  onSelectCountryRef.current = onSelectCountry;
  onHoverCountryRef.current = onHoverCountry;
  onFocusCountryRef.current = onFocusCountry;
  onLeaveCountryRef.current = onLeaveCountry;
  onSelectCountryRiskRef.current = onSelectCountryRisk;
  onHoverCountryRiskRef.current = onHoverCountryRisk;
  onFocusCountryRiskRef.current = onFocusCountryRisk;
  onLeaveCountryRiskRef.current = onLeaveCountryRisk;

  const reduceMotion = useMemo(() => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  }, []);
  const [lap, setLap] = useState(0);        // bumped to run one sweep lap; 0 = none yet
  const [scanning, setScanning] = useState(false);
  const [dims, setDims] = useState({ width: 1, height });

  // Brightness = freshness: 30d+ situations are hidden from the map (SituationHome counts them).
  const active = useMemo(
    () => situations.filter((s) => s.state !== 'closed' && s.centroid && situationFreshness(s) !== 'hidden'),
    [situations],
  );
  // Happening now (C6 R2): changed in the last 12h, capped, highest tier first (lib/pulse.js).
  const nowIds = useMemo(() => pulseSet(active, Date.now(), MOTION_BUDGET.pulses), [active]);
  const activeRef = useRef(active);
  activeRef.current = active;
  const nowIdsRef = useRef(nowIds);
  nowIdsRef.current = nowIds;

  // Where a beam-pass card goes: beside its marker (right, or left near the edge), from the
  // marker's on-screen box so the visitor's zoom/pan is already accounted for.
  const [card, cards] = useCardQueue((id) => {
    const node = markerElsRef.current.get(id);
    const wrap = wrapRef.current;
    const s = activeRef.current.find((x) => x.id === id);
    if (!node || !node.isConnected || !wrap || !s) return null;
    const m = node.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    const right = m.right - w.left + CARD_GAP;
    const left = right + CARD_W <= w.width ? right : m.left - w.left - CARD_GAP - CARD_W;
    const top = (m.top + m.bottom) / 2 - w.top - 24;
    return {
      id, text: scanCardText(s), hue: hue(s),
      left: Math.max(4, left), top: Math.max(4, Math.min(top, w.height - 72)),
    };
  });

  // Switching to the Country risk layer empties the situations: a card for one must not outlive them.
  useEffect(() => { if (!active.length) cards.clear(); }, [active, cards]);

  // One lap the first time there are markers, and again when fresh data adds a situation (R1/R5).
  useEffect(() => {
    const ids = active.map((s) => s.id);
    if (!reduceMotion && gainedIds(seenIdsRef.current, ids)) setLap((n) => n + 1);
    seenIdsRef.current = new Set(ids);
  }, [active, reduceMotion]);

  // Draw land + markers once per data/selection change — never per animation frame.
  useEffect(() => {
    const svg = d3.select(svgRef.current);
    const wrap = wrapRef.current;
    const tip = tipRef.current;
    if (!wrap) return undefined;

    function draw() {
      const width = wrap.clientWidth || 900;
      // The SVG is rebuilt below; remember which keyboard-focused node it held so focus can be put
      // back on its replacement (a redraw would otherwise drop focus to the document body).
      const focusedEl = svgRef.current && document.activeElement && svgRef.current.contains(document.activeElement) && document.activeElement !== svgRef.current
        ? document.activeElement : null;
      const refocus = focusedEl ? { cls: (focusedEl.getAttribute('class') || '').split(' ')[0], key: (() => { const d = d3.select(focusedEl).datum(); return d ? (d.iso3 ?? d.id ?? null) : null; })() } : null;
      svg.selectAll('*').remove();
      svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', width).attr('height', height);

      const projection = d3.geoEqualEarth().fitSize([width, height], FRAME);
      projectionRef.current = projection;
      const path = d3.geoPath(projection);
      const root = svg.append('g').attr('class', 'rd-root');
      const cx = width / 2, cy = height / 2;

      root.append('g').selectAll('path').data(land.features).join('path')
        .attr('d', path).attr('fill', 'none').attr('stroke', TOKENS['hairline-strong']).attr('stroke-width', 0.6);

      // Country shading (H2, M5a): a story with no exact place shades its whole country instead
      // of getting a made-up pin — low-alpha wash in the crisis hue, a count badge when >1, a
      // brighter outline for the currently-selected story's country. Freshness (`dim`) is
      // computed once upstream (SituationHome) from the shared topics timestamp. The lead story's
      // countries carry a `strength` (leadLighting.js): brightness only, scaled by legend.shadeStrength.
      const shadeData = (shading || [])
        .map((e) => ({ ...e, feature: shadeFeature(e.iso3), k: shadeStrength(e.strength) }))
        .filter((e) => e.feature);
      root.append('g').selectAll('path.rd-shade').data(shadeData, (d) => d.iso3).join('path')
        .attr('class', 'rd-shade')
        .attr('d', (d) => path(d.feature))
        .attr('fill', (d) => d.hue)
        .attr('fill-opacity', (d) => (d.dim ? 0.10 : 0.20) * d.k.fill)
        .attr('stroke', (d) => (d.iso3 === storyFocusIso3 ? TOKENS['text-head'] : d.hue))
        .attr('stroke-opacity', (d) => (d.iso3 === storyFocusIso3 ? 0.9 : 0.5 * d.k.line))
        .attr('stroke-width', (d) => (d.iso3 === storyFocusIso3 ? 2 : d.k.width ?? 0.8))
        .attr('tabindex', 0)
        .attr('role', 'button')
        .attr('aria-label', (d) => `${d.top?.title || d.iso3}${d.count > 1 ? `, ${d.count} stories` : ''}${d.lead ? ', lead story' : ''}${d.strength === 'strong' ? ', newest step here' : ''}`)
        .style('cursor', 'pointer')
        .on('click', (_e, d) => onSelectCountryRef.current && onSelectCountryRef.current(d.iso3))
        .on('keydown', (e, d) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectCountryRef.current && onSelectCountryRef.current(d.iso3); } })
        .on('mouseenter', function onEnter(_e, d) { onHoverCountryRef.current && onHoverCountryRef.current(d.iso3, this); })
        .on('mouseleave', () => onLeaveCountryRef.current && onLeaveCountryRef.current())
        .on('focus', function onFocusIn(_e, d) { onFocusCountryRef.current && onFocusCountryRef.current(d.iso3, this); })
        .on('blur', () => onLeaveCountryRef.current && onLeaveCountryRef.current());

      root.append('g').selectAll('text.rd-shade-count').data(shadeData.filter((d) => d.count > 1), (d) => d.iso3).join('text')
        .attr('class', 'rd-shade-count')
        .attr('x', (d) => path.centroid(d.feature)[0])
        .attr('y', (d) => path.centroid(d.feature)[1])
        .attr('text-anchor', 'middle').attr('dominant-baseline', 'middle')
        .attr('fill', TOKENS['text-head']).attr('font-size', 10).attr('font-weight', 700)
        .attr('pointer-events', 'none')
        .text((d) => d.count);

      // R4b COUNTRY RISK layer (lib/countryRiskLayer.js): every briefed country, hue = worst axis,
      // outline weight + a second wider/fainter stroke for HIGH ("double outline"), faded for a
      // 14-30d "older" briefing. Drawn instead of the situations pins (SituationHome passes an
      // empty `situations`/`shading` while this layer is active), never for an un-briefed country.
      const riskData = (countryRisk || [])
        .map((c) => ({ ...c, feature: shadeFeature(c.iso3) }))
        .filter((c) => c.feature);
      root.append('g').selectAll('path.rd-risk-double').data(riskData.filter((d) => d.doubleOutline), (d) => d.iso3).join('path')
        .attr('class', 'rd-risk-double')
        .attr('d', (d) => path(d.feature))
        .attr('fill', 'none')
        .attr('stroke', (d) => d.hue)
        .attr('stroke-opacity', (d) => (d.older ? 0.24 : 0.47))
        .attr('stroke-width', (d) => d.outlineWidth + 2.5)
        .attr('pointer-events', 'none');
      root.append('g').selectAll('path.rd-risk').data(riskData, (d) => d.iso3).join('path')
        .attr('class', 'rd-risk')
        .attr('d', (d) => path(d.feature))
        .attr('fill', (d) => d.hue)
        .attr('fill-opacity', (d) => (d.older ? 0.08 : 0.16))
        .attr('stroke', (d) => d.hue)
        .attr('stroke-opacity', (d) => (d.older ? 0.43 : 0.82))
        .attr('stroke-width', (d) => d.outlineWidth)
        .attr('tabindex', 0)
        .attr('role', 'button')
        .attr('aria-label', (d) => `${d.name}, RISK ${d.score} ${d.tierLabel}, ${d.leadLabel || ''}${d.older ? ', older briefing' : ''}`)
        .style('cursor', 'pointer')
        .on('click', (_e, d) => onSelectCountryRiskRef.current && onSelectCountryRiskRef.current(d))
        .on('keydown', (e, d) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectCountryRiskRef.current && onSelectCountryRiskRef.current(d); } })
        .on('mouseenter', function onEnter(_e, d) { onHoverCountryRiskRef.current && onHoverCountryRiskRef.current(d, this); })
        .on('mouseleave', () => onLeaveCountryRiskRef.current && onLeaveCountryRiskRef.current())
        .on('focus', function onFocusIn(_e, d) { onFocusCountryRiskRef.current && onFocusCountryRiskRef.current(d, this); })
        .on('blur', () => onLeaveCountryRiskRef.current && onLeaveCountryRiskRef.current());

      // A selected story (country wash) gets the HUD brackets too, at its country's centre.
      const focusShade = shadeData.find((d) => d.iso3 === storyFocusIso3);
      if (focusShade) {
        const [bx, by] = path.centroid(focusShade.feature);
        if (Number.isFinite(bx) && Number.isFinite(by)) {
          root.append('path').attr('class', 'rd-brackets').attr('transform', `translate(${bx},${by})`)
            .attr('d', bracketsPath(14)).attr('fill', 'none').attr('stroke', TOKENS['text-head']).attr('stroke-width', 2)
            .attr('pointer-events', 'none');
        }
      }

      // Batch 4 / F: judged links between stories (strong: long dashes, medium: short), between APPROX. places, for the
      // selected story only (lib/storyLinkArcs.js). Drawn under the markers, never a base layer.
      const placePoint = (iso3) => {
        const f = shadeFeature(iso3);
        if (f) { const c = path.centroid(f); if (Number.isFinite(c[0]) && Number.isFinite(c[1])) return c; }
        const fb = ISO3_CENTROID_FALLBACK[iso3];
        return fb ? projection(fb) : null;
      };
      const linkG = root.append('g').attr('class', 'rd-links').attr('pointer-events', 'none');
      for (const a of linkArcs || []) {
        const p1 = placePoint(a.fromIso3); const p2 = placePoint(a.toIso3);
        if (!p1 || !p2) continue;
        const mx = (p1[0] + p2[0]) / 2; const my = (p1[1] + p2[1]) / 2 - Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 0.22;
        const strong = a.confidence === 'strong';
        linkG.append('path').attr('class', `rd-link rd-link-${a.confidence}`)
          .attr('d', `M${p1[0]},${p1[1]} Q${mx},${my} ${p2[0]},${p2[1]}`)
          .attr('fill', 'none').attr('stroke', TOKENS.accent).attr('stroke-opacity', 0.75)
          .attr('stroke-width', strong ? 2 : 1.4).attr('stroke-dasharray', strong ? '9 5' : '3 5').attr('stroke-linecap', 'round');
        linkG.append('circle').attr('cx', p2[0]).attr('cy', p2[1]).attr('r', 4).attr('fill', 'none').attr('stroke', TOKENS.accent).attr('stroke-opacity', 0.8);
      }

      const proj = (s) => projection([s.centroid.lon, s.centroid.lat]) || [-9, -9];
      bearingsRef.current = new Map(active.map((s) => {
        const [x, y] = proj(s);
        return [s.id, bearingDeg(x, y, cx, cy)];
      }));

      const defs = svg.append('defs');
      // Brightness = freshness (legend §4): only LIVE (<24h) markers get this glow.
      const f = defs.append('filter').attr('id', 'rd-glow').attr('x', '-80%').attr('y', '-80%').attr('width', '260%').attr('height', '260%');
      f.append('feGaussianBlur').attr('stdDeviation', 3.2).attr('result', 'b');
      const mg = f.append('feMerge'); mg.append('feMergeNode').attr('in', 'b'); mg.append('feMergeNode').attr('in', 'SourceGraphic');
      // Shape = kind (legend §1): a news situation sits at an APPROXIMATE place, drawn as a soft,
      // feathered halo around a small dot (MacEachren: fuzzy reads as uncertain) — one radial
      // gradient per crisis hue (+ its faded "older" twin).
      const softId = (hex) => `rd-soft-${hex.replace('#', '')}`;
      const softHexes = new Set(active.map((s) => markerHex(hue(s), freshOf(s))));
      for (const hx of softHexes) {
        const g = defs.append('radialGradient').attr('id', softId(hx));
        g.append('stop').attr('offset', '45%').attr('stop-color', hx).attr('stop-opacity', 0.5);
        g.append('stop').attr('offset', '100%').attr('stop-color', hx).attr('stop-opacity', 0);
      }

      const showTip = (e, s) => {
        const [x, y] = d3.pointer(e, wrap);
        tip.style.opacity = 1; tip.style.left = `${x + 12}px`; tip.style.top = `${y + 12}px`;
        const level = gdacsLevelBadge(s);
        const trend = statusGlyph(s)?.label;
        tip.innerHTML = `<div class="gp-tip__title">${escapeHtml(s.verb_label)}</div><div class="gp-tip__meta">${escapeHtml(TIER_LABEL[s.tier] || s.tier)}`
          + `${level ? ` · ${escapeHtml(level)}` : ''}${trend ? ` · ${escapeHtml(trend)}` : ''}`
          + ` · ${escapeHtml(agoShort(s.last_change_at))}</div>`;
      };
      const hideTip = () => { tip.style.opacity = 0; };

      // Pin halos (happening-now light, soft approximate-place halo) are their own layer, so the lead
      // story's strong outline can sit above them and below the pin dots (first-screen C9).
      const translateOf = (s) => { const p = proj(s); return `translate(${p[0]},${p[1]})`; };
      const halos = root.append('g').attr('class', 'rd-halos').attr('pointer-events', 'none')
        .selectAll('g').data(active, (s) => s.id).join('g').attr('transform', translateOf);
      // Happening now (C6 R2): a soft breathing light under the marker (RadarMap.css .rd-now);
      // a still halo under reduced motion. No other marker moves.
      halos.filter((s) => nowIds.has(s.id)).append('circle').attr('class', 'rd-now')
        .attr('r', (s) => (tierSize(s.tier).ringR || tierSize(s.tier).r) + 8)
        .attr('fill', (s) => hue(s));
      halos.filter((s) => markerKind(s) === 'situation').append('circle').attr('class', 'rd-soft')
        .attr('r', (s) => tierSize(s.tier).r + 11)
        .attr('fill', (s) => `url(#${softId(markerHex(hue(s), freshOf(s)))})`);

      root.append('g').attr('class', 'rd-lead-edge').attr('pointer-events', 'none')
        .selectAll('path').data(shadeData.filter((d) => d.strength === 'strong' && d.iso3 !== storyFocusIso3), (d) => d.iso3).join('path')
        .attr('d', (d) => path(d.feature))
        .attr('fill', 'none').attr('stroke', (d) => d.hue)
        .attr('stroke-opacity', (d) => 0.5 * d.k.line).attr('stroke-width', (d) => d.k.width);

      markerElsRef.current = new Map();
      const nodes = root.append('g').selectAll('g.rd-marker').data(active, (s) => s.id).join('g')
        .attr('class', (s) => `rd-marker ${freshnessClass(freshOf(s))}${s.id === focusId ? ' rd-selected' : ''}`)
        .attr('transform', translateOf)
        .attr('tabindex', 0)
        .attr('role', 'button')
        .attr('aria-label', (s) => markerAriaLabel(s, freshOf(s)))
        .style('cursor', 'pointer')
        .on('click', (_e, s) => onSelectRef.current && onSelectRef.current(s.id))
        .on('keydown', (e, s) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectRef.current && onSelectRef.current(s.id); }
        })
        .on('mouseenter', showTip).on('mousemove', showTip).on('mouseleave', hideTip)
        .on('focus', showTip).on('blur', hideTip);

      // Size + double ring = HIGH only (legend §2).
      nodes.filter((s) => tierSize(s.tier).doubleRing).append('circle').attr('class', 'rd-ring')
        .attr('r', (s) => tierSize(s.tier).ringR)
        .attr('fill', 'none').attr('stroke', (s) => markerHex(hue(s), freshOf(s))).attr('stroke-width', 1.5);

      nodes.each(function drawCore(s) {
        const g = d3.select(this);
        const { r } = tierSize(s.tier);
        const fill = markerHex(hue(s), freshOf(s));
        const look = freshnessLook(freshOf(s));
        const core = markerKind(s) === 'alert'
          // ◆ official alert: a diamond (MIL-STD alert frame), exact place from the feed.
          ? g.append('path').attr('d', diamondPath(r * 1.2)).attr('stroke', TOKENS.bg).attr('stroke-width', 1.5)
          : g.append('circle').attr('r', Math.max(3, r * 0.6)).attr('stroke', TOKENS.bg).attr('stroke-width', 1);
        core.attr('class', 'rd-core').attr('fill', fill)
          .attr('opacity', look.desaturate ? 0.85 : 1)
          .attr('filter', look.glow ? 'url(#rd-glow)' : null);
        if (s.id === focusId) {
          g.append('circle').attr('r', (tierSize(s.tier).ringR || r) + 4).attr('fill', 'none')
            .attr('stroke', TOKENS.accent).attr('stroke-width', 2).attr('pointer-events', 'none');
          // HUD brackets = selected (legend §1 / L4), replacing the old white glow ring.
          const b = (tierSize(s.tier).ringR || r) + 7;
          g.append('path').attr('class', 'rd-brackets').attr('d', bracketsPath(b))
            .attr('fill', 'none').attr('stroke', TOKENS['text-head']).attr('stroke-width', 2).attr('pointer-events', 'none');
        }
      });

      nodes.each(function assignRefs(s) {
        markerElsRef.current.set(s.id, this);
      });

      // Labels (shared/map/mapLabels.js): the rule is deliberate — HIGH and ELEVATED situations
      // only (MODERATE pins stay unlabelled so the map isn't a wall of text), most severe first,
      // then escalating, then most recently changed, at most MAX_LABELS drawn. They live OUTSIDE the
      // zoomed group, in screen pixels at a constant size, and are laid out again on every
      // zoom/pan from the markers' on-screen positions (right/left/above/below the marker, inside
      // the map, clear of other labels and of every marker, measured text width).
      const ts = (v) => { const t = v ? new Date(v).getTime() : NaN; return Number.isFinite(t) ? t : 0; };
      const markerR = (s) => (tierSize(s.tier).ringR || tierSize(s.tier).r) + (s.id === focusId ? 7 : 4);
      const labelable = height < SHORT_MAP_PX ? [] : active.filter((s) => focusId ? s.id === focusId : s.tier === 'high' || s.tier === 'elevated')
        .sort((a, b) => (markerR(b) - markerR(a)) || ((b.escalating ? 1 : 0) - (a.escalating ? 1 : 0)) || (ts(b.last_change_at) - ts(a.last_change_at)));
      const measure = canvasMeasure(`11px ${getComputedStyle(svg.node()).fontFamily || 'sans-serif'}`);
      const labelG = svg.append('g').attr('class', 'sm-labels').attr('pointer-events', 'none');
      const layoutLabels = (t) => {
        const at = (s) => { const [x, y] = proj(s); return { id: s.id, x: t.x + t.k * x, y: t.y + t.k * y, r: markerR(s) * t.k }; };
        const labels = placeMapLabels(labelable.map((s) => ({ ...at(s), text: s.verb_label })), {
          width, height, measure, max: MAX_LABELS, obstacles: active.map(at),
        });
        labelG.selectAll('text.sm-label').data(labels, (l) => l.id).join(
          (enter) => enter.append('text').attr('class', 'sm-label').attr('fill', TOKENS['text-body']).attr('font-size', 11)
            .attr('paint-order', 'stroke').attr('stroke', TOKENS.bg).attr('stroke-width', 3),
        ).attr('x', (l) => l.x).attr('y', (l) => l.y).attr('text-anchor', (l) => l.anchor)
          .attr('fill', (l) => l.id === focusId ? TOKENS.accent : TOKENS['text-body'])
          .text((l) => l.text).each(function title(l) {
            d3.select(this).selectAll('title').data(l.full === l.text ? [] : [l.full]).join('title').text((x) => x);
          });
      };
      layoutLabels(d3.zoomIdentity);

      // F2.2: the SVG is fully cleared and rebuilt every redraw (5-min poll, selection, resize),
      // which used to reset the zoom/pan to identity each time — reapply the visitor's last
      // transform (if any) instead of snapping back to the default view.
      const zoom = d3.zoom().scaleExtent([1, 8]).on('zoom', (e) => {
        zoomTransformRef.current = e.transform;
        root.attr('transform', e.transform);
        layoutLabels(e.transform);
      });
      svg.call(zoom).on('dblclick.zoom', null);
      if (zoomTransformRef.current) svg.call(zoom.transform, zoomTransformRef.current);

      if (refocus && refocus.cls && refocus.key != null) {
        const again = Array.from(svgRef.current.querySelectorAll('[tabindex]')).find((n) => {
          if (!n.classList.contains(refocus.cls)) return false;
          const d = d3.select(n).datum();
          return d && (d.iso3 ?? d.id ?? null) === refocus.key;
        });
        if (again) again.focus({ preventScroll: true });
      }

      setDims({ width, height });
      // Boot screen's Map sensor: the coastlines really are on screen now (fires once).
      if (!drewOnce.current) { drewOnce.current = true; onFirstDrawRef.current?.(); }
    }

    draw();
    const ro = new ResizeObserver(() => draw());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [active, nowIds, focusId, height, shading, linkArcs, storyFocusIso3, countryRisk]);

  // `scanSignal` (phone: "Scan again" lives in the Map key sheet): each new value runs one more lap,
  // like the on-map control. The value on mount runs nothing.
  const scanSignalRef = useRef(scanSignal);
  useEffect(() => {
    if (scanSignalRef.current === scanSignal) return;
    scanSignalRef.current = scanSignal;
    setLap((n) => n + 1);
  }, [scanSignal]);

  // One sweep lap (C6 R1) each time `lap` is bumped: a rAF loop that only rewrites the beam's
  // `background` (no setState per frame), fires `onScan` for every marker the beam passes and
  // queues a card for each happening-now one, then stops. The lap clock doesn't advance while the
  // tab is hidden, and a long frame gap is clamped so the beam never jumps.
  useEffect(() => {
    if (!lap || reduceMotion) return undefined;
    let raf;
    let last = null;
    let elapsed = 0;
    let prev = LAP_START_DEG;
    setScanning(true);
    const tick = (t) => {
      if (last != null && document.visibilityState !== 'hidden') elapsed += Math.min(t - last, 100);
      last = t;
      const { angle, done } = lapAngle(elapsed);
      if (beamRef.current) beamRef.current.style.background = beamGradient(angle);
      for (const [id, bearing] of bearingsRef.current) {
        if (!beamCrossed(prev, angle, bearing)) continue;
        if (onScanRef.current) onScanRef.current(id);
        if (beamCardsRef.current && nowIdsRef.current.has(id)) cards.show(id);
      }
      prev = angle;
      if (done) { setScanning(false); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setScanning(false); };
  }, [lap, reduceMotion, cards]);

  const beamSize = Math.hypot(dims.width, dims.height) * 1.3;

  return (
    <div className="sm-wrap" style={{ height }} ref={wrapRef}>
      {/* F2.10: role="group" (not "img") — the svg contains focusable role=button countries and
          situation markers, which an img role would hide from assistive tech as decorative
          content. The label still describes the whole view. */}
      <svg ref={svgRef} role="group" aria-label="Radar view of current situations, real coastlines with a one-lap scan" />
      {scanning ? (
        <div
          ref={beamRef} className="rd-beam"
          style={{ width: beamSize, height: beamSize, left: dims.width / 2, top: dims.height / 2, background: beamGradient(LAP_START_DEG) }}
          aria-hidden="true"
        />
      ) : null}
      <div ref={tipRef} className="gp-tip sm-tip" />
      {/* Beam-pass card (C6 R4). aria-hidden: the same facts are in the marker's own label and the
          feed row, and a card every few seconds would be noise in a live region. */}
      {card ? (
        <div key={card.id} className="rd-card" style={{ left: card.left, top: card.top, width: CARD_W }} aria-hidden="true">
          {card.text.headline ? <b className="rd-card-head">{card.text.headline}</b> : null}
          <span className="rd-card-meta">
            {card.text.type ? <i className="rd-card-dot" style={{ background: card.hue }} /> : null}
            {[card.text.type, card.text.tier, card.text.ago].filter(Boolean).join(' · ')}
          </span>
        </div>
      ) : null}

      <div className="sm-globe-foot">
        {height >= SHORT_MAP_PX ? <span className="sm-attrib">Radar · real coastlines</span> : null}
        {scanControl && !reduceMotion ? (
          <button className="sm-spin-ctl rd-scan-ctl" onClick={() => setLap((n) => n + 1)}>
            {scanControlLabel(scanning)}
          </button>
        ) : null}
      </div>
    </div>
  );
}
