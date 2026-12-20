function unmark(s) {
  return String(s).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\s+/g, ' ').trim();
}

export function summaryFacts(text, n = 3) {
  if (!text || typeof text !== 'string') return [];
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const bullets = lines
    .filter((l) => /^[-•*]\s+/.test(l))
    .map((l) => unmark(l.replace(/^[-•*]\s+/, '')))
    .filter((l) => l && !/^countries\/regions mentioned:/i.test(l));
  if (bullets.length) return bullets.slice(0, n);
  const one = firstSentences(text, n);
  return one ? [one] : [];
}

export function firstSentences(text, n = 2) {
  if (!text || typeof text !== 'string') return '';
  const clean = unmark(text.replace(/^[-•*]\s+/gm, ''));
  if (!clean) return '';
  const parts = clean.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'‘(])/);
  return parts.slice(0, n).join(' ').trim();
}
