import { TOKENS } from '@/shared/styles/tokens.js';

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export const CRISIS_HUE = {
  conflict: TOKENS['hue-conflict'],
  political: TOKENS['hue-political'],
  economic: TOKENS['hue-economic'],
  humanitarian: TOKENS['hue-humanitarian'],
  neutral: '#9aa4b2',
};

export const CRISIS_RGB = Object.fromEntries(Object.entries(CRISIS_HUE).map(([k, v]) => [k, hexRgb(v)]));

export const CRISIS_LABEL = {
  conflict: 'Conflict',
  political: 'Political',
  economic: 'Economic',
  humanitarian: 'Humanitarian',
  neutral: 'Other',
};

const CATEGORY_MAP = {
  conflict: 'conflict',
  military: 'conflict',
  security: 'conflict',
  war: 'conflict',

  politics: 'political',
  political: 'political',
  election: 'political',
  elections: 'political',
  diplomacy: 'political',
  diplomatic: 'political',

  economy: 'economic',
  economic: 'economic',
  energy: 'economic',
  business: 'economic',
  markets: 'economic',
  market: 'economic',
  trade: 'economic',
  finance: 'economic',

  humanitarian: 'humanitarian',
  disaster: 'humanitarian',
  health: 'humanitarian',
  climate: 'humanitarian',
};

export function crisisTypeForCategory(category) {
  if (!category || typeof category !== 'string') return 'neutral';
  return CATEGORY_MAP[category.trim().toLowerCase()] || 'neutral';
}

export function crisisHueForCategory(category) {
  return CRISIS_HUE[crisisTypeForCategory(category)];
}

export function crisisDotVar(category) {
  const t = crisisTypeForCategory(category);
  return t === 'neutral' ? undefined : `var(--hue-${t})`;
}
