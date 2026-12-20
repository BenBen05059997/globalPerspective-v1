const STALE_THRESHOLD_MS = 6 * 60 * 60 * 1000;

function timeAgo(ts) {
  if (!ts) return null;
  const diff = Date.now() - new Date(ts).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function StatusStrip({ label = 'LIVE', stats = [], updatedAt }) {
  const ago = timeAgo(updatedAt);
  const isDefaultLive = label === 'LIVE';
  const isFresh = updatedAt != null && (Date.now() - new Date(updatedAt).getTime()) < STALE_THRESHOLD_MS;
  const effectiveLabel = isDefaultLive ? (isFresh ? 'LIVE' : null) : label;
  return (
    <div className="ss-strip">
      {effectiveLabel && <span className="ss-label">{effectiveLabel}</span>}
      {stats.map((s, i) => (
        <span key={i} className="ss-stat">
          <span className="ss-val">{s.value}</span>
          <span className="ss-unit">{s.unit}</span>
        </span>
      ))}
      {ago && <span className="ss-ago">{isDefaultLive && !isFresh ? 'Last updated ' : 'updated '}{ago}</span>}
    </div>
  );
}
