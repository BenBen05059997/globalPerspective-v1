export const MOTION_BUDGET = Object.freeze({ movers: 3, pulses: 5 });

export const HAPPENING_NOW_MS = 12 * 60 * 60 * 1000;

const TIER_WEIGHT = { high: 3, elevated: 2, moderate: 1, low: 0 };

export function changedAt(s) {
  return (s && (s.tier_changed_at || s.last_change_at || s.opened_at)) || null;
}

function msAgo(iso, now) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const age = now - t;
  return age >= 0 ? age : null;
}

export function pulseSet(situations = [], now = Date.now(), cap = MOTION_BUDGET.pulses) {
  const list = Array.isArray(situations) ? situations : [];
  const scored = [];
  for (const s of list) {
    if (!s || s.id == null) continue;
    const age = msAgo(changedAt(s), now);
    if (age == null || age > HAPPENING_NOW_MS) continue;
    scored.push({ id: s.id, tierWeight: TIER_WEIGHT[s.tier] ?? 0, age });
  }
  scored.sort((a, b) => (b.tierWeight - a.tierWeight) || (a.age - b.age));
  return new Set(scored.slice(0, Math.max(0, cap)).map((x) => x.id));
}

export default pulseSet;
