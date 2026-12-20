export function getTopicId(t, idx) {
  const directId = t?.topicId || t?.topic_id || t?.id;
  if (directId != null) {
    const c = String(directId).trim();
    if (c.length > 0) return c;
  }
  return `${t.title || 'topic'}-${idx}`.replace(/[^a-zA-Z0-9]/g, '-');
}

export function sortRegions(categorizedTopics) {
  return Object.entries(categorizedTopics)
    .filter(([, rt]) => rt.length > 0)
    .sort((a, b) => {
      if (a[0] === 'World') return 1;
      if (b[0] === 'World') return -1;
      return b[1].length - a[1].length;
    });
}

export function tryParseJson(content) {
  if (!content) return null;
  try { return JSON.parse(content); } catch { return null; }
}
