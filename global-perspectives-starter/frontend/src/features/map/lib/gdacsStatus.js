export const GDACS_FRESH_MS = 2 * 60 * 60 * 1000;

export function gdacsStatus(world, now = Date.now()) {
  const ts = world?.sources?.gdacs;
  if (!ts) return { state: 'unknown', checkedAt: null };
  const t = new Date(ts).getTime();
  if (!Number.isFinite(t)) return { state: 'unknown', checkedAt: null };
  const age = now - t;
  if (age < 0) return { state: 'unknown', checkedAt: null };
  return { state: age < GDACS_FRESH_MS ? 'live' : 'stale', checkedAt: new Date(t) };
}
