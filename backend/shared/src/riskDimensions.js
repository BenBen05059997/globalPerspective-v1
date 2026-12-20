const AXES = ['conflict', 'political', 'economic', 'humanitarian'];

function clampScore(v) {
  const raw = v && typeof v === 'object' ? v.score : v;
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
}

function tierFromScore(s) {
  if (s == null) return null;
  if (s >= 75) return 'high';
  if (s >= 50) return 'elevated';
  if (s >= 25) return 'moderate';
  return 'low';
}

function normalizeDimensions(raw) {
  const out = {};
  for (const axis of AXES) {
    const v = raw && typeof raw === 'object' ? raw[axis] : null;
    const score = clampScore(v);
    if (score == null) { out[axis] = null; continue; }
    const why = v && typeof v === 'object' && v.why ? String(v.why).trim().slice(0, 300) : null;
    out[axis] = { score, why };
  }
  return out;
}

function deriveRisk(dimensions) {
  const scored = AXES
    .map((axis) => ({ axis, score: dimensions && dimensions[axis] ? dimensions[axis].score : null }))
    .filter((x) => x.score != null);
  if (!scored.length) return { riskScore: null, riskLevel: null, lead: null };
  const lead = scored.reduce((m, x) => (x.score > m.score ? x : m));
  return { riskScore: lead.score, riskLevel: tierFromScore(lead.score), lead: lead.axis };
}

module.exports = { AXES, clampScore, tierFromScore, normalizeDimensions, deriveRisk };
