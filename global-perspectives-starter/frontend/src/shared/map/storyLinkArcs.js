import { resolveCountry } from '@/shared/lib/countries.js';

const DRAWN = new Set(['strong', 'medium']);
const RANK = { strong: 2, medium: 1 };

const iso3OfPlaces = (places, exclude) => {
  for (const p of places || []) {
    const iso3 = resolveCountry(p.name)?.iso3;
    if (iso3 && iso3 !== exclude) return iso3;
  }
  return null;
};

export function buildLinkArcs({ threadId, links = [], threads = {}, focalIso3 = null }) {
  const focal = focalIso3 || iso3OfPlaces(threads?.[threadId]?.places, null);
  if (!focal) return [];
  const best = new Map();
  for (const l of links) {
    if (!DRAWN.has(l.confidence) || l.freshness === 'hidden') continue;
    const other = l.targetThreadId || l.sourceThreadId;
    if (!other || other === threadId) continue;
    const to = iso3OfPlaces(threads?.[other]?.places, focal);
    if (!to) continue;
    const cur = best.get(other);
    if (!cur || RANK[l.confidence] > RANK[cur.confidence]) {
      best.set(other, { fromIso3: focal, toIso3: to, confidence: l.confidence, otherThreadId: other, title: threads?.[other]?.title || null });
    }
  }
  return [...best.values()].sort((a, b) => RANK[b.confidence] - RANK[a.confidence]);
}

export const DASH = { strong: { on: 6, off: 3, width: 2.2 }, medium: { on: 2, off: 3, width: 1.6 } };

export function dashedArcPaths(from, to, confidence, { steps = 48, lift = 220000 } = {}) {
  const pattern = DASH[confidence] || DASH.medium;
  const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, Math.sin(Math.PI * t) * lift * Math.min(1, dist / 40)]);
  }
  const paths = [];
  const cycle = pattern.on + pattern.off;
  for (let i = 0; i < steps; i++) {
    if ((i % cycle) < pattern.on) paths.push([pts[i], pts[i + 1]]);
  }
  return paths.map((path) => ({ path, confidence }));
}
