import { makeRecordViews } from '@/shared/api/recordViews.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { resolveCountry } from '@/shared/lib/countries.js';

const TTL_MS = 30 * 60 * 1000;
let memo = null;

export const countriesIndexUsable = (index) => Boolean(index && index.countries && typeof index.countries === 'object' && !Array.isArray(index.countries));

export function briefingsFromIndex(index, names) {
  const out = {};
  if (!countriesIndexUsable(index)) return out;
  for (const name of names || []) {
    const iso3 = resolveCountry(name)?.iso3;
    if (iso3 && index.countries[iso3]) out[name] = index.countries[iso3];
  }
  return out;
}

export function loadCountriesIndex(getViews = makeRecordViews()) {
  if (memo && Date.now() - memo.ts < TTL_MS) return memo.promise;
  const promise = getViews.fetchCountriesIndex()
    .then((index) => {
      if (countriesIndexUsable(index)) return index;
      reportFetchError('countries-index', new Error(index ? 'countries index unusable' : 'countries index missing'));
      return null;
    })
    .catch((err) => { reportFetchError('countries-index', err); return null; });
  memo = { ts: Date.now(), promise };
  promise.then((index) => { if (!index && memo && memo.promise === promise) memo = null; });
  return promise;
}

export function clearCountriesIndexCache() { memo = null; }
