import { chipFor } from '@/shared/lib/questionChips.js';
import '@/shared/ui/QuestionChip.css';

export default function QuestionChip({ trigger, part = 'all' }) {
  const c = chipFor(trigger);
  if (!c) return null;
  const pct = <b className="qchip-pct">{c.pct}</b>;
  const state = <span className="qchip-state">{c.text}</span>;
  return (
    <span className={`qchip ${c.kind}${part === 'pct' ? ' qchip--lead' : ''}`} data-testid="question-chip">
      {part !== 'rest' ? pct : null}
      {part === 'pct' ? null : (
        <>
          {c.source ? <span className="qchip-src">{part === 'all' ? ' · ' : ''}source: {c.source}</span> : null}
          {part === 'all' || c.source ? ' · ' : ''}{state}
        </>
      )}
    </span>
  );
}
