export function count(n) {
  return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-US') : null;
}

function countedFamilies(cf) {
  return (cf?.families || []).filter((f) => !f.excluded);
}

export function familyBars(cf) {
  const dates = cf?.days || [];
  return countedFamilies(cf)
    .map((f) => ({ id: f.id, label: f.label, views: f.views, max: Math.max(0, ...f.days), days: dates.map((date, i) => ({ date, views: f.days[i] ?? 0 })) }))
    .sort((a, b) => b.views - a.views);
}

export function recent(c) {
  return c && Array.isArray(c.days) ? c.days.reduce((a, d) => a + (d.count || 0), 0) : null;
}

export const storyLabel = (s) => s.title || s.threadId;
