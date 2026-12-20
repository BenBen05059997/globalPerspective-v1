import { dayMonth } from '@/shared/lib/branchWording.js';

const isoOf = (v) => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? '' : new Date(t).toISOString();
};

export function writtenLateText(entry) {
  const m = entry?.writtenLate;
  if (!m || typeof m !== 'object') return null;
  const written = dayMonth(isoOf(m.writtenAt));
  const slot = dayMonth(isoOf(m.slot));
  return written && slot ? `Written ${written} from articles saved on ${slot}` : null;
}

export const writtenLateOf = (e) => (writtenLateText(e) ? { writtenLate: e.writtenLate } : {});
