import { AXES, AXIS_LABELS } from '@/shared/lib/riskTiers';

const STOP = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'and', 'to', 'as', 'at', 'for', 'amid', 'with']);
function tokens(s) {
  return new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w)));
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let i = 0;
  for (const t of a) if (b.has(t)) i++;
  return i / (a.size + b.size - i);
}

const SCORE_MOVE = 8;
const TRAJ_SIM = 0.6;
const HEADLINE_SIM = 0.4;

function axisScoreOf(dims, axis) {
  const v = dims && dims[axis];
  if (v == null) return null;
  const n = Number(typeof v === 'object' ? v.score : v);
  return Number.isFinite(n) ? n : null;
}

function axisMoves(prior, current) {
  const out = [];
  for (const axis of AXES) {
    const from = axisScoreOf(prior && prior.dimensions, axis);
    const to = axisScoreOf(current && current.dimensions, axis);
    if (from == null || to == null) continue;
    const delta = to - from;
    if (Math.abs(delta) >= SCORE_MOVE) out.push({ axis, from, to, delta });
  }
  return out.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

function conclusionMoved(prior, current) {
  const levelChg = prior.riskLevel && current.riskLevel && prior.riskLevel !== current.riskLevel;
  const ps = Number(prior.riskScore); const cs = Number(current.riskScore);
  const scoreChg = Number.isFinite(ps) && Number.isFinite(cs) && Math.abs(cs - ps) >= SCORE_MOVE;
  const ta = tokens(prior.trajectory); const tb = tokens(current.trajectory);
  const trajChg = ta.size > 0 && tb.size > 0 && jaccard(ta, tb) < TRAJ_SIM;
  const moves = axisMoves(prior, current);
  const axisChg = moves.length > 0;
  return { levelChg, scoreChg, trajChg, axisChg, axisMoves: moves, any: !!(levelChg || scoreChg || trajChg || axisChg) };
}

export function computeCountryDrift(snapshots) {
  if (!Array.isArray(snapshots) || snapshots.length < 2) return null;
  const sorted = [...snapshots].sort((a, b) => String(a.dateKey || '').localeCompare(String(b.dateKey || '')));
  const current = sorted[sorted.length - 1];

  let prior = null;
  for (let i = sorted.length - 2; i >= 0; i--) {
    if (conclusionMoved(sorted[i], current).any) { prior = sorted[i]; break; }
  }
  if (!prior) return null;

  const moved = conclusionMoved(prior, current);
  const dims = [];
  if (moved.levelChg) dims.push({ k: 'Risk level', from: prior.riskLevel, to: current.riskLevel });
  const delta = Number(current.riskScore) - Number(prior.riskScore);
  if (moved.scoreChg) dims.push({ k: 'Risk score', from: Number(prior.riskScore), to: Number(current.riskScore), delta });
  for (const m of moved.axisMoves) {
    dims.push({ k: AXIS_LABELS[m.axis] || m.axis, from: m.from, to: m.to, delta: m.delta, axis: true });
  }
  if (moved.trajChg) dims.push({ k: 'Trajectory', shifted: true });

  const headlineChanged = jaccard(tokens(prior.headline), tokens(current.headline)) < HEADLINE_SIM;
  const daysSince = daysBetween(prior.dateKey, current.dateKey);
  return { since: prior.dateKey, asOf: current.dateKey, daysSince, prior, current, dims, axisMoves: moved.axisMoves, headlineChanged, scoreDelta: delta };
}

function daysBetween(a, b) {
  const pa = parseDay(a); const pb = parseDay(b);
  if (pa == null || pb == null) return null;
  return Math.round((pb - pa) / 86400000);
}
function parseDay(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}
