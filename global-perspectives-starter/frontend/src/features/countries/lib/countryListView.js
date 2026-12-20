export function applyListView(list, { region, query, sortBy }, intelOf = () => undefined) {
  const q = query.trim().toLowerCase();
  let out = region ? list.filter((c) => (c.region || 'World') === region) : list;
  if (q) out = out.filter((c) => c.name.toLowerCase().includes(q) || (intelOf(c.name)?.headline || '').toLowerCase().includes(q));
  if (sortBy === 'alpha') return [...out].sort((a, b) => a.name.localeCompare(b.name));
  if (sortBy === 'articles') return [...out].sort((a, b) => b.articles - a.articles);
  return out;
}
