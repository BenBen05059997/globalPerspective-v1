export function isNoteFlagged(note) {
  return !!(note && note.directionFlag);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function noteNumbersText(note) {
  if (!note) return null;
  const parts = [];
  for (const [axis, v] of Object.entries(note.changeDimensions || {})) {
    const d = Number(v && v.delta);
    if (Number.isFinite(d) && d !== 0) parts.push(`${cap(axis)} risk ${d > 0 ? 'rose' : 'fell'} ${Math.abs(d)} points (${v.from} to ${v.to})`);
  }
  if (!parts.length) {
    const from = Number(note.changeScore && note.changeScore.from); const to = Number(note.changeScore && note.changeScore.to);
    if (Number.isFinite(from) && Number.isFinite(to) && from !== to) parts.push(`Overall risk score ${to > from ? 'rose' : 'fell'} ${Math.abs(to - from)} points (${from} to ${to})`);
  }
  return parts.length ? `${parts.join('; ')}.` : null;
}

export function safeWhy(note) {
  if (!note || typeof note.whyChanged !== 'string' || !note.whyChanged.trim()) return null;
  if (!isNoteFlagged(note)) return note.whyChanged;
  return note.directionFlag.backfilled ? noteNumbersText(note) : note.whyChanged;
}

export function safeTriggerEvent(note) {
  return note && !isNoteFlagged(note) ? (note.triggerEvent || null) : null;
}
