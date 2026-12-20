export const STATE_META = {
  yes: { glyph: '✓', label: 'Happened', short: 'happened', kind: 'yes' },
  no: { glyph: '✗', label: 'Not reported', short: 'not reported', kind: 'no' },
  void: { glyph: '◌', label: 'Could not be checked', short: 'could not be checked', kind: 'void' },
  awaiting: { glyph: '▢', label: 'Awaiting', short: 'awaiting', kind: 'awaiting' },
  past_deadline_unchecked: { glyph: '▢', label: 'Awaiting check', short: 'awaiting check', kind: 'past' },
};

export function stateMeta(state) {
  return STATE_META[state] || null;
}

export function itemState(item) {
  if (!item) return null;
  if (item.state && STATE_META[item.state]) return item.state;
  if (item.verdict === 'fired') return 'yes';
  if (item.verdict === 'not_fired') return 'no';
  return null;
}
