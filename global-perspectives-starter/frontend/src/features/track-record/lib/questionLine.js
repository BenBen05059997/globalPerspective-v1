import { dayMonth, VOID_REASON_WORDS } from '@/shared/lib/branchWording.js';
import { itemState, stateMeta } from '@/shared/lib/questionStates.js';

const withDay = (head, day, sep) => (day ? `${head}${sep}${day}` : head);

export function questionLine(item) {
  const state = itemState(item);
  const meta = stateMeta(state);
  if (!meta) return null;
  const v = item.verdict && typeof item.verdict === 'object' ? item.verdict : null;
  const due = dayMonth(item.deadline);
  let text;
  if (state === 'yes') text = withDay('happened', dayMonth(v?.decidedAt), ' · ');
  else if (state === 'no') text = withDay('not reported', due || dayMonth(v?.decidedAt), ' by ');
  else if (state === 'void') text = VOID_REASON_WORDS[item.voidReason] ? `${meta.short} · ${VOID_REASON_WORDS[item.voidReason]}` : meta.short;
  else if (state === 'awaiting') text = withDay('open', due, ' · due ');
  else text = withDay(meta.short, due, ' · due ');
  return { glyph: meta.glyph, kind: meta.kind, text, quote: v?.quote || null, url: v?.url || item.citation || null };
}
