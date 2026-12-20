import { asOfParts } from '@/shared/lib/age.js';
import '@/shared/ui/blocks.css';

export default function AsOf({ generatedAt, source, now, className }) {
  const t = asOfParts(generatedAt, now);
  if (!t) return null;
  return (
    <span className={['gp-asof', className].filter(Boolean).join(' ')}>
      <time dateTime={t.iso} title={new Date(t.iso).toLocaleString()}>{t.text}</time>
      {source ? <span className="gp-asof__source"> · {source}</span> : null}
    </span>
  );
}
