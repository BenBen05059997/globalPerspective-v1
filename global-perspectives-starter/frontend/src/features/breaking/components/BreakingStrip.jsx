import { Link } from 'react-router';
import { useNotifications } from '@/features/breaking/hooks/useNotifications';
import { breakingHref, mapHref } from '@/shared/lib/links.js';
import '@/features/breaking/components/BreakingStrip.css';

const FRESH_MS = 24 * 60 * 60 * 1000;

export default function BreakingStrip() {
  const { alerts } = useNotifications();
  if (!alerts || !alerts.length) return null;

  const now = Date.now();
  const fresh = alerts.filter((a) => {
    if (!a.at) return false;
    const age = now - new Date(a.at).getTime();
    return age >= 0 && age <= FRESH_MS;
  });
  if (!fresh.length) return null;

  const latest = fresh[0];
  const more = fresh.length - 1;
  const to = more > 0 ? mapHref() : breakingHref(latest.id || latest.threadId);
  const label = `Breaking: ${latest.title}${more > 0 ? ` — and ${more} more today` : ''}`;

  return (
    <Link to={to} className="bk-strip" aria-label={label}>
      <span className="bk-strip-tag"><span className="bk-strip-dot" />BREAKING</span>
      <span className="bk-strip-title">{latest.title}</span>
      {more > 0 && <span className="bk-strip-more">+{more} more today</span>}
      <span className="bk-strip-go" aria-hidden="true">→</span>
    </Link>
  );
}
