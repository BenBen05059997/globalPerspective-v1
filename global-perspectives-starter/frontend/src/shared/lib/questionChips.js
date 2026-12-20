import { STATE_META } from '@/shared/lib/questionStates.js';

const SCORING_TEXT = {
  awaiting_draw: 'not drawn yet (this week’s sample is drawn after the week closes)',
  not_sampled: 'not in a scored sample',
  warm_up: 'issued before scoring began; not scored',
  not_eligible: 'not sampled (lead time outside 7–90 days); not scored',
  sampled: 'in a scored sample',
};

export function hasOwnProbability(t) {
  return Boolean(t && t.question === true && typeof t.p === 'number');
}

export function boardQid(t) {
  return t && t.question === true && t.scoring === 'sampled' && t.qid ? t.qid : null;
}

export function chipFor(t) {
  if (!hasOwnProbability(t)) return null;
  const meta = t.state ? STATE_META[t.state] : null;
  return {
    pct: `${t.p}%`,
    source: t.source || null,
    text: meta ? meta.short : (SCORING_TEXT[t.scoring] || 'not scored'),
    kind: meta ? meta.kind : 'unscored',
  };
}

export function legacyNote(triggers) {
  const list = Array.isArray(triggers) ? triggers : [];
  if (!list.length || list.every(hasOwnProbability)) return null;
  return 'Items without a % have no probability of their own (forecast made before per-question probabilities began), so they are not scored.';
}
