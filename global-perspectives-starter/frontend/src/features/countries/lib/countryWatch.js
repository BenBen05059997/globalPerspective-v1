const GDACS_WATCH_TIERS = new Set(['elevated', 'high']);
const NEWS_WATCH_WINDOW_MS = 24 * 60 * 60 * 1000;

export function countryWatchFlag(situations = [], iso3, now = Date.now()) {
  if (!iso3 || !Array.isArray(situations)) return null;

  for (const s of situations) {
    if (s?.source === 'gdacs' && GDACS_WATCH_TIERS.has(s.tier) && (s.iso3_affected || []).includes(iso3)) {
      return { kind: 'gdacs', tier: s.tier, label: s.verb_label || 'Disaster alert', situationId: s.id };
    }
  }

  for (const s of situations) {
    if (s?.source === 'gdacs' || !s?.escalating) continue;
    if ((s.iso3_affected || [])[0] !== iso3) continue;
    const ts = s.last_change_at || s.opened_at;
    if (!ts) continue;
    const age = now - new Date(ts).getTime();
    if (Number.isFinite(age) && age >= 0 && age < NEWS_WATCH_WINDOW_MS) {
      return { kind: 'news', label: s.verb_label || 'Escalating situation', situationId: s.id };
    }
  }

  return null;
}
