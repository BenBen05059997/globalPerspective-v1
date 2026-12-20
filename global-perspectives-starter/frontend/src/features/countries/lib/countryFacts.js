export const FACTS_MAX_AGE_DAYS = 10;
const POP_MAX_AGE_YEARS = 8;

const DAY = 86400000;
const isFresh = (iso, now) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) && now - t <= FACTS_MAX_AGE_DAYS * DAY && t <= now + DAY;
};
const sourceLabel = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : null);

export const checkedDay = (iso) => String(iso).slice(0, 10);
export const checkedLabel = (iso) => new Date(`${checkedDay(iso)}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function compactPopulation(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return null;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${Math.round(v / 1e3)}K`;
  return String(Math.round(v));
}

export function factRows(facts, now = Date.now()) {
  if (!facts || typeof facts !== 'object') return [];
  const rows = [];
  const L = facts.leadership;
  if (L && L.source && isFresh(L.checkedAt, now)) {
    const hos = L.headOfState && L.headOfState.name ? L.headOfState : null;
    const hog = L.headOfGovernment && L.headOfGovernment.name ? L.headOfGovernment : null;
    const base = { source: sourceLabel(L.source), checkedAt: L.checkedAt };
    if (hos && hog && hos.name === hog.name) {
      rows.push({ key: 'leader', label: 'Head of state & government', value: hos.name, since: hos.since || null, ...base });
    } else {
      if (hos) rows.push({ key: 'hos', label: 'Head of state', value: hos.name, since: hos.since || null, ...base });
      if (hog) rows.push({ key: 'hog', label: 'Head of government', value: hog.name, since: hog.since || null, ...base });
    }
  }
  const C = facts.capital;
  if (C && C.source && Array.isArray(C.names) && C.names.length === 1 && isFresh(C.checkedAt, now)) {
    rows.push({ key: 'capital', label: 'Capital', value: C.names[0], source: sourceLabel(C.source), checkedAt: C.checkedAt });
  }
  const P = facts.population;
  const pv = P ? compactPopulation(P.value) : null;
  const year = P ? Number(P.year) : NaN;
  if (P && P.source && pv && Number.isFinite(year) && new Date(now).getUTCFullYear() - year <= POP_MAX_AGE_YEARS && isFresh(P.checkedAt, now)) {
    rows.push({ key: 'population', label: 'Population', value: pv, dataYear: year, source: sourceLabel(P.source), checkedAt: P.checkedAt });
  }
  return rows;
}
