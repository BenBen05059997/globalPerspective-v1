import '@/shared/ui/TierChip.css';

const WORD = { low: 'Low', moderate: 'Moderate', elevated: 'Elevated', high: 'High' };

export default function TierChip({ tier, score = null, className = '' }) {
  const known = tier && WORD[tier] ? tier : null;
  const n = score != null && score !== '' && Number.isFinite(Number(score)) ? Math.round(Number(score)) : null;
  return (
    <span
      className={`gp-tier gp-tier--${known || 'none'} ${className}`.trim()}
      data-tier={known || 'none'}
    >
      {known ? WORD[known] : 'Not scored'}
      {known && n != null ? <span className="gp-tier__n">{n}</span> : null}
    </span>
  );
}
