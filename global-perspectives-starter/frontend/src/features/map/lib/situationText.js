export function changeNote(situation) {
  const text = situation?.what_changed;
  if (!text) return null;
  if (situation.state !== 'closed' && /^(?:no longer in active coverage|closed\s*[-–—]\s*inactive)[.!]?$/i.test(text.trim())) return null;
  if (situation.source === 'gdacs') return text;
  const rest = text.split(' · ').filter((p) => !/^\d+\s+outlets?$/i.test(p.trim()) && !/^coverage\s+[\d.]+\s*[×x]\s+prior$/i.test(p.trim()));
  return rest.length ? rest.join(' · ') : null;
}

const sameTitle = (a, b) => String(a || '').trim().replace(/\s+/g, ' ').toLowerCase() === String(b || '').trim().replace(/\s+/g, ' ').toLowerCase();

export function differingStoryTitle(situation, storyTitle) {
  const t = typeof storyTitle === 'string' ? storyTitle.trim() : '';
  if (!t || sameTitle(t, situation?.verb_label)) return null;
  return t;
}
