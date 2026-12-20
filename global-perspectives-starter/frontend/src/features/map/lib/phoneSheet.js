export function phoneSheetStopFor({ focus = null, storyParam = null, countryParam = null } = {}) {
  if (focus || storyParam) return 'half';
  return countryParam ? 'peek' : 'half';
}

export function mapScrollTop({ mapTop, scrollY, headerHeight = 0 }) {
  const t = Number(mapTop); const y = Number(scrollY); const h = Number(headerHeight) || 0;
  if (!Number.isFinite(t) || !Number.isFinite(y)) return null;
  return Math.max(0, Math.round(t + y - h));
}
