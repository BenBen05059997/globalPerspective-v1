'use strict';

const { normKey, isCountry, parentCountry } = require('./countries');

function canonicalName(name) {
  const c = parentCountry(name);
  return c ? c.name.toLowerCase() : String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

const isCountryName = isCountry;

const RECORD_MAX_AGE_MS = 30 * 24 * 3600 * 1000;
function usableCountryRecord(name, rec, nowMs = Date.now()) {
  if (!rec || !isCountryName(name)) return false;
  const t = Date.parse(rec.generatedAt);
  return Number.isFinite(t) && nowMs - t <= RECORD_MAX_AGE_MS && t <= nowMs + 86400000;
}

module.exports = { isCountryName, usableCountryRecord, normKey, canonicalName };
