export function webViewUsable(view) {
  return Boolean(view && Array.isArray(view.links) && Array.isArray(view.shared) && Array.isArray(view.websUsed) && view.threads && typeof view.threads === 'object');
}

export function webIndexFromView(view) {
  if (!webViewUsable(view)) return null;
  const { links, shared, threads, websUsed, generatedAt, maxAgeDays } = view;
  return { generatedAt, maxAgeDays, websUsed, links, shared, threads };
}
