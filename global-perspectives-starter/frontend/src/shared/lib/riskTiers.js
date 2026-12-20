export const TIER_ORDER = { high: 0, elevated: 1, moderate: 2, low: 3 };

export function tierFromScore(score) {
  if (score == null) return null;
  const n = Number(score);
  if (Number.isNaN(n)) return null;
  if (n >= 75) return 'high';
  if (n >= 50) return 'elevated';
  if (n >= 25) return 'moderate';
  return 'low';
}

export function tierFromLevel(level) {
  const l = String(level ?? '').toLowerCase().trim();
  if (!l) return null;
  if (l === 'high' || l === 'critical' || l === 'severe') return 'high';
  if (l === 'elevated') return 'elevated';
  if (l === 'moderate' || l === 'medium') return 'moderate';
  if (l === 'low' || l === 'minimal') return 'low';
  return null;
}

export function tierLabel(tier) {
  return tier ? tier.toUpperCase() : '—';
}

export const AXES = ['conflict', 'political', 'economic', 'humanitarian'];
export const AXIS_LABELS = {
  conflict: 'Conflict',
  political: 'Political',
  economic: 'Economic',
  humanitarian: 'Humanitarian',
};

const AXIS_ELEVATED = 50;

function axisScore(v) {
  if (v == null) return null;
  const raw = typeof v === 'object' ? v.score : v;
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isNaN(n) ? null : n;
}
function axisWhy(v) {
  return v && typeof v === 'object' && v.why ? String(v.why) : null;
}

function emptyHeadline() {
  return { score: null, tier: null, leadAxis: null, leadLabel: null, breadth: 0, elevated: [], axes: [] };
}

export function headlineFromDimensions(dims) {
  if (!dims || typeof dims !== 'object') return emptyHeadline();
  const axes = AXES
    .map((axis) => ({ axis, label: AXIS_LABELS[axis], score: axisScore(dims[axis]), why: axisWhy(dims[axis]) }))
    .filter((a) => a.score != null)
    .map((a) => ({ ...a, tier: tierFromScore(a.score) }))
    .sort((a, b) => b.score - a.score);
  if (!axes.length) return emptyHeadline();
  const lead = axes[0];
  const elevated = axes.filter((a) => a.score >= AXIS_ELEVATED).map((a) => a.axis);
  return {
    score: lead.score,
    tier: lead.tier,
    leadAxis: lead.axis,
    leadLabel: lead.label,
    breadth: elevated.length,
    elevated,
    axes,
  };
}

export function deriveHeadline(record) {
  if (!record || typeof record !== 'object') return emptyHeadline();
  const fromVector = headlineFromDimensions(record.dimensions);
  if (fromVector.axes.length) return fromVector;
  const score = axisScore(record.riskScore);
  const tier = tierFromScore(score) ?? tierFromLevel(record.riskLevel);
  if (score == null && tier == null) return emptyHeadline();
  return { ...emptyHeadline(), score, tier };
}
