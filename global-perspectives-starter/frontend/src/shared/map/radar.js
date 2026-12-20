import { AXIS_LABELS } from '@/shared/lib/riskTiers.js';
import { TIER_LABEL } from '@/shared/lib/situationLabels.js';
import { changedAt } from '@/shared/map/pulse.js';

export function bearingDeg(x, y, cx, cy) {
  const rad = Math.atan2(y - cy, x - cx);
  let deg = (rad * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

const norm360 = (d) => ((d % 360) + 360) % 360;

export function beamCrossed(prevAngle, angle, markerAngle) {
  if (prevAngle == null || angle == null || markerAngle == null) return false;
  if (![prevAngle, angle, markerAngle].every(Number.isFinite)) return false;
  const p = norm360(prevAngle);
  const a = norm360(angle);
  const m = norm360(markerAngle);
  if (p === a) return false;
  const span = norm360(a - p);
  const offset = norm360(m - p);
  return offset > 0 && offset <= span;
}

export const LAP_MS = 4500;
export const LAP_START_DEG = 270;

export function lapAngle(elapsedMs, lapMs = LAP_MS) {
  const t = Number.isFinite(elapsedMs) && lapMs > 0 ? Math.min(1, Math.max(0, elapsedMs / lapMs)) : 1;
  return { angle: norm360(LAP_START_DEG + 360 * t), done: t >= 1 };
}

export function gainedIds(seen, ids) {
  for (const id of ids || []) if (!seen || !seen.has(id)) return true;
  return false;
}

export const NO_CARDS = Object.freeze({ current: null, queue: Object.freeze([]) });

export function enqueueCard(q, id, now, showMs) {
  if (q.current?.id === id || q.queue.includes(id)) return q;
  if (!q.current) return { current: { id, until: now + showMs }, queue: q.queue };
  return { current: q.current, queue: [...q.queue, id] };
}

export function advanceCards(q, now, showMs) {
  if (!q.current || now < q.current.until) return q;
  const [next, ...rest] = q.queue;
  return { current: next == null ? null : { id: next, until: now + showMs }, queue: rest };
}

export function agoShort(iso, now = Date.now()) {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(t)) return '';
  const m = Math.round((now - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

export function scanCardText(s, now = Date.now()) {
  return {
    headline: s.verb_label || null,
    type: AXIS_LABELS[s.axis] || null,
    tier: TIER_LABEL[s.tier] || null,
    ago: agoShort(changedAt(s), now) || null,
  };
}

export function scanControlLabel(scanning) {
  return scanning ? 'Scanning…' : 'Scan again';
}
