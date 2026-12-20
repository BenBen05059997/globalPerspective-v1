export function ageDaysFrom(iso, now = Date.now()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, now - t) / 86400000;
}

export function ageShortFrom(iso, now = Date.now()) {
  const d = ageDaysFrom(iso, now);
  if (d == null) return '';
  const m = Math.round(d * 1440);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

export function asOfParts(iso, now = Date.now()) {
  const short = ageShortFrom(iso, now);
  if (!short) return null;
  const d = new Date(iso);
  const relative = short === 'just now' ? short : `${short} ago`;
  const absolute = d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return { iso: d.toISOString(), relative, absolute, text: `as of ${relative} (${absolute})` };
}
