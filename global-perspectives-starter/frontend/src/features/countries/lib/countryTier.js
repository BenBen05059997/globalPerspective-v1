import { TIER_ORDER, tierFromLevel, tierFromScore } from '@/shared/lib/riskTiers';

export function countryTier(intel) {
  if (!intel) return null;
  return tierFromScore(scoreOf(intel)) ?? tierFromLevel(intel.riskLevel);
}

function scoreOf(intel) {
  const n = intel?.riskScore == null || intel.riskScore === '' ? NaN : Number(intel.riskScore);
  return Number.isFinite(n) ? n : null;
}

export function compareByRisk(a, b) {
  const sa = scoreOf(a);
  const sb = scoreOf(b);
  if (sa != null && sb != null) return sb - sa;
  if (sa != null || sb != null) return sa == null ? 1 : -1;
  return (TIER_ORDER[countryTier(a)] ?? 4) - (TIER_ORDER[countryTier(b)] ?? 4);
}
