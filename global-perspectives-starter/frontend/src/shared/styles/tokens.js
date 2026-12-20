import { tierFromScore } from '@/shared/lib/riskTiers';

export const TOKENS = {
  'bg': '#070d15',
  'panel': 'rgba(6, 12, 20, 0.95)',
  'panel-2': '#0b1622',
  'panel-3': '#101e2d',
  'strip': 'rgba(4, 8, 14, 0.92)',
  'hairline': 'rgba(95, 212, 255, 0.18)',
  'hairline-strong': 'rgba(95, 212, 255, 0.30)',
  'hairline-3': 'rgba(95, 212, 255, 0.45)',
  'map-land': '#181f2c',
  'map-land-line': '#283244',
  'map-land-line-dim': '#5a6982',
  'map-edge': '#04070c',
  'text-head': '#eef5f9',
  'text-body': '#c9d6df',
  'text-muted': '#b9c7d1',
  'text-dim': '#7d8b96',
  'accent': '#5fd4ff',
  'accent-strong': '#8fe1ff',
  'accent-wash': 'rgba(95, 212, 255, 0.12)',
  'on-accent': '#06131c',
  'warn': '#ffb347',
  'ok': '#6fd29a',
  'error': '#f2689a',
  'hue-conflict': '#ee7754',
  'hue-political': '#9b8cf8',
  'hue-economic': '#8fd46a',
  'hue-humanitarian': '#d987e0',
  'tier-low': '#7d8b96',
  'tier-moderate': '#9fb0bc',
  'tier-elevated': '#c9d6df',
  'tier-high': '#eef5f9',
};

export const RISK_COLORS = {
  low:      { bg: 'rgba(201, 214, 223, 0.05)', color: TOKENS['tier-low'] },
  moderate: { bg: 'rgba(201, 214, 223, 0.08)', color: TOKENS['tier-moderate'] },
  elevated: { bg: 'rgba(201, 214, 223, 0.12)', color: TOKENS['tier-elevated'] },
  high:     { bg: 'rgba(201, 214, 223, 0.16)', color: TOKENS['tier-high'] },
};

export const RISK_SOLID = {
  low:      TOKENS['tier-low'],
  moderate: TOKENS['tier-moderate'],
  elevated: TOKENS['tier-elevated'],
  high:     TOKENS['tier-high'],
};

export const RISK_RGB = {
  critical: [238, 245, 249],
  elevated: [201, 214, 223],
  moderate: [159, 176, 188],
  low:      [125, 139, 150],
};

const TIER_VAR = {
  high:     'var(--tier-high)',
  elevated: 'var(--tier-elevated)',
  moderate: 'var(--tier-moderate)',
  low:      'var(--tier-low)',
};
export const riskScoreToVar = (score) => {
  const tier = tierFromScore(score);
  return tier ? TIER_VAR[tier] : 'var(--text-head)';
};

