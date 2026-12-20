export function utcDayLabel(date) {
  return new Date(date).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

const PAUSE_THRESHOLD_MS = 36 * 60 * 60 * 1000;

export function pausedSince({ newestAnalysisAt, now = Date.now(), searched = false, lookbackDays = null } = {}) {
  if (newestAnalysisAt == null || newestAnalysisAt === 0) {
    if (searched && Number.isFinite(lookbackDays)) {
      return { date: null, label: null, beyondLookback: true, text: `no analysis in the last ${lookbackDays} days` };
    }
    return null;
  }
  const then = new Date(newestAnalysisAt).getTime();
  if (!Number.isFinite(then) || then <= 0) return null;
  const nowMs = new Date(now).getTime();
  if (!Number.isFinite(nowMs)) return null;
  const age = nowMs - then;
  if (age <= PAUSE_THRESHOLD_MS) return null;
  const date = new Date(then);
  const label = utcDayLabel(date);
  return { date, label, beyondLookback: false, text: `analysis paused since ${label}` };
}

export const COUNTRY_OLDER_AFTER_DAYS = 14;

export function freshnessState(ageDays, olderAfterDays = 7) {
  if (!Number.isFinite(ageDays)) return 'hidden';
  if (ageDays < 0) ageDays = 0;
  if (ageDays < 1) return 'live';
  if (ageDays < olderAfterDays) return 'plain';
  if (ageDays < 30) return 'older';
  return 'hidden';
}

export function olderLabel(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return `older · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}
