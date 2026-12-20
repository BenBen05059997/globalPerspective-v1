// --- board rules core (identical in the frontend copy) ---
const PIN_BUDGET = 12;

function pairKey(a, b) {
  if (a === b) throw new Error('pairKey: a string needs two different pins');
  return a < b ? `${a}__${b}` : `${b}__${a}`;
}

function normalizeActor(name) {
  return String(name == null ? '' : name).trim().replace(/\s+/g, ' ').toLowerCase();
}

function stringTexture(str) {
  if (!str) return 'dashed';
  if (str.cutAt) return 'cut';
  if (str.owner === 'yours') return 'dashed-alt';
  return ['weak', 'medium', 'strong'].includes(str.strength) ? 'solid' : 'dashed';
}
// --- end board rules core ---

export { PIN_BUDGET, pairKey, normalizeActor, stringTexture };
