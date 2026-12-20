'use strict';

const COUNTRIES = require('./iso3Names.json');

// --- country resolver core (identical in the frontend copy) ---
function normKey(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const BY_NAME = new Map();
const BY_PLACE = new Map();
for (const [iso3, c] of Object.entries(COUNTRIES)) {
  for (const n of [c.name, ...(c.aliases || [])]) BY_NAME.set(normKey(n), iso3);
  for (const p of c.places || []) BY_PLACE.set(normKey(p), iso3);
}

const found = (iso3) => (iso3 ? { iso3, name: COUNTRIES[iso3].name } : null);

function resolveCountry(text) {
  if (typeof text !== 'string') return null;
  const t = text.trim();
  if (/^[A-Z]{3}$/.test(t) && COUNTRIES[t]) return found(t);
  return found(BY_NAME.get(normKey(t)));
}

function isCountry(text) {
  return resolveCountry(text) !== null;
}

function parentCountry(text) {
  return resolveCountry(text) || (typeof text === 'string' ? found(BY_PLACE.get(normKey(text))) : null);
}
// --- end country resolver core ---

module.exports = { COUNTRIES, normKey, resolveCountry, isCountry, parentCountry };
