const GLYPHS = {
  escalating: { glyph: '▲', key: 'escalating', label: 'getting worse' },
  new: { glyph: '●', key: 'new', label: 'new' },
  steady: { glyph: '◆', key: 'steady', label: 'steady' },
  cooling: { glyph: '▼', key: 'cooling', label: 'cooling' },
};
export const STATUS_GLYPHS = GLYPHS;

export function statusGlyph(s) {
  if (!s || s.state === 'closed') return null;
  if (s.escalating === true || s.state === 'escalating') return GLYPHS.escalating;
  if (s.state === 'emerging') return GLYPHS.new;
  if (s.state === 'cooling') return GLYPHS.cooling;
  if (s.state === 'peak') return GLYPHS.steady;
  return null;
}
