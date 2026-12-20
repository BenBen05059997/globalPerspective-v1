export function todayKey(now = new Date()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function addDaysKey(dateKey, days) {
  const d = new Date(dateKey + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function lastNDateKeys(anchorDateKey, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(addDaysKey(anchorDateKey, -i));
  return out;
}

export function buildDailyEditionMarks(dateKeys, existsIndex, currentDateKey) {
  return dateKeys.map((dateKey) => {
    const known = existsIndex ? existsIndex[dateKey] : undefined;
    const status = known === true ? 'exists' : known === false ? 'none' : 'unknown';
    return { dateKey, status, current: dateKey === currentDateKey };
  });
}

export function nearestWeek(weeks, weekOf, dir) {
  const sorted = (weeks || []).filter((w) => (dir < 0 ? w < weekOf : w > weekOf)).sort();
  return (dir < 0 ? sorted[sorted.length - 1] : sorted[0]) || null;
}

export function labelledDateKeys(dateKeysAsc, currentDateKey) {
  const out = new Set();
  dateKeysAsc.forEach((dateKey, i) => {
    if (i === 0 || i === dateKeysAsc.length - 1) { out.add(dateKey); return; }
    if (dateKey === currentDateKey) { out.add(dateKey); return; }
    if (dateKey.slice(5, 7) !== dateKeysAsc[i - 1].slice(5, 7)) out.add(dateKey);
  });
  return out;
}

export function editionDateLabel(dateKey) {
  return new Date(dateKey + 'T00:00:00Z').toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
}
