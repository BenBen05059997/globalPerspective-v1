import { hasOwnProbability } from '@/shared/lib/questionChips.js';

const utcToday = () => new Date().toISOString().slice(0, 10);

export function triggerState(t, today = utcToday()) {
  if (t.state === 'yes') return 'fired';
  if (t.state === 'no') return 'notfired';
  if (t.state === 'void') return 'unclear';
  if (t.state === 'past_deadline_unchecked') return 'awaiting';
  if (t.verdict === 'fired') return 'fired';
  if (t.verdict === 'not_fired') return 'notfired';
  if (t.verdict === 'unclear') return 'unclear';
  if (t.deadline && t.deadline < today) return 'awaiting';
  return 'pending';
}

export const OUTCOME_TAG = {
  fired: 'happened',
  notfired: 'not reported',
  unclear: 'could not be checked',
  awaiting: 'awaiting check',
  pending: null,
};

export function forecastLine(snapshot, today) {
  const open = (snapshot?.scenarios || []).flatMap((s) => s.triggers || [])
    .filter((t) => hasOwnProbability(t) && t.deadline && typeof t.text === 'string' && t.text.trim() && !/^will\s/i.test(t.text.trim()) && triggerState(t, today) === 'pending')
    .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)) || b.p - a.p);
  const t = open[0];
  return t ? { pct: `${t.p}%`, text: t.text.trim().replace(/[.?]$/, ''), by: t.deadline } : null;
}

export function outcomeTag(t, today) {
  return OUTCOME_TAG[triggerState(t, today)];
}
