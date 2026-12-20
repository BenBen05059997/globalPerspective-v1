'use strict';

const { resolveCountry, parentCountry } = require('./countries');

function resolveIso3(text) {
  if (typeof text !== 'string') return null;
  return resolveCountry(text) || parentCountry(text) || null;
}

function iso3List(names) {
  const out = [];
  for (const n of names || []) {
    const r = resolveIso3(n);
    if (r && !out.includes(r.iso3)) out.push(r.iso3);
  }
  return out;
}

module.exports = { resolveIso3, iso3List };
