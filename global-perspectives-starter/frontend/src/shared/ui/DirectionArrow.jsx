const GLYPH = { up: '↑', down: '↓', mixed: '↕', flat: '→' };

export default function DirectionArrow({ dir = 'flat', size = 'sm' }) {
  const cls = `da da-${size} da-${dir}`;
  return <span className={cls} aria-label={dir}>{GLYPH[dir] || '→'}</span>;
}
