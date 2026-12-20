'use strict';

const WEIGHTS = Object.freeze({
  popularity: 1.0,
  breadth: 1.0,
  risk: 1.0,
  velocity: 1.5,
});

const SIGNIFICANCE_THRESHOLD = 2.0;

const CONTINUATION_THRESHOLD_MULT = 1.8;

function clamp01(x) {
  if (!Number.isFinite(x)) return 0;
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function round3(x) {
  return Math.round(x * 1000) / 1000;
}

function popularity(sourceCount) {
  const n = Number(sourceCount) || 0;
  return n <= 0 ? 0 : clamp01(Math.log10(1 + n) / Math.log10(11));
}

function breadth(topicCount) {
  const k = Number(topicCount) || 0;
  return clamp01((k - 1) / 3);
}

const RISK_CAP = 50;
function risk(riskScore) {
  return clamp01(Math.min(Number(riskScore) || 0, RISK_CAP) / 100);
}

const CATEGORY_AXIS = Object.freeze({
  conflict: 'conflict', security: 'conflict',
  politics: 'political', diplomacy: 'political',
  economy: 'economic',
  society: 'humanitarian', disaster: 'humanitarian', humanitarian: 'humanitarian',
});
function axisForCategory(category) {
  return CATEGORY_AXIS[String(category || '').toLowerCase()] || null;
}
function regionRiskScore(record, category) {
  const axis = axisForCategory(category);
  if (axis && record && record.dimensions) {
    const v = record.dimensions[axis];
    const n = Number(v && typeof v === 'object' ? v.score : v);
    if (Number.isFinite(n)) return n;
  }
  const blended = Number(record && record.riskScore);
  return Number.isFinite(blended) ? blended : 0;
}

function velocity(newThisCycle) {
  const n = Number(newThisCycle) || 0;
  return n <= 0 ? 0 : clamp01(Math.log10(1 + n) / Math.log10(6));
}

function scoreStory(signals = {}, w = WEIGHTS) {
  const s = {
    popularity: popularity(signals.sourceCount),
    breadth: breadth(signals.topicCount),
    risk: risk(signals.riskScore),
    velocity: velocity(signals.velocity),
  };
  const contributions = {
    popularity: w.popularity * s.popularity,
    breadth: w.breadth * s.breadth,
    risk: w.risk * s.risk,
    velocity: w.velocity * s.velocity,
  };
  const score = round3(
    contributions.popularity + contributions.breadth + contributions.risk + contributions.velocity
  );

  const reasons = [];
  if (s.risk >= 0.5) reasons.push(`country risk ${signals.riskScore}/100`);
  if ((Number(signals.sourceCount) || 0) >= 6) reasons.push(`${signals.sourceCount} sources`);
  if ((Number(signals.topicCount) || 0) >= 3) reasons.push(`${signals.topicCount} concurrent angles`);
  if ((Number(signals.velocity) || 0) >= 3) reasons.push(`accelerating (+${signals.velocity} this cycle)`);

  return { score, signals: s, contributions, reasons };
}

function effectiveThreshold(base = SIGNIFICANCE_THRESHOLD, isContinuation = false) {
  const b = Number(base) || SIGNIFICANCE_THRESHOLD;
  return isContinuation ? b * CONTINUATION_THRESHOLD_MULT : b;
}

function isBreaking(result, threshold = SIGNIFICANCE_THRESHOLD) {
  return !!result && result.score >= threshold;
}

module.exports = {
  WEIGHTS,
  SIGNIFICANCE_THRESHOLD,
  CONTINUATION_THRESHOLD_MULT,
  scoreStory,
  isBreaking,
  effectiveThreshold,
  axisForCategory,
  regionRiskScore,
  _internals: { popularity, breadth, risk, velocity, clamp01 },
};
