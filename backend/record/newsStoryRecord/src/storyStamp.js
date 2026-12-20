'use strict';

const COUNTRY_NAMES = require('./_shared/iso3Names.json');
const {regionsOfCountries} = require('./_shared/regions');
const {tierFromScore} = require('./_shared/world/tier');

const NO_READING = 'no reading yet';
const NO_ANALYSIS = 'no analysis yet';
const NO_SCORE = 'analysis has no score';

const cleanIso3 = (codes) => [...new Set((codes || []).filter((c) => c === 'EUU' || Object.prototype.hasOwnProperty.call(COUNTRY_NAMES, c)))].sort();

function storyStamp({threadId, title, iso3, born, lastFactAt, entries = [], reading, analysis}) {
  const news = entries.filter((e) => e.kind !== 'article');
  const newest = (rows) => rows.reduce((best, e) => (!best || e.at >= best.at ? e : best), null);
  const lastEntry = newest(news);
  const categorised = newest(news.filter((e) => typeof e.category === 'string' && e.category.trim()));
  const line = reading && reading.line ? reading.line : null;
  const score = analysis && analysis.riskScore !== null && analysis.riskScore !== undefined && analysis.riskScore !== '' && Number.isFinite(Number(analysis.riskScore)) ? Number(analysis.riskScore) : null;
  const tier = score === null ? null : tierFromScore(score);
  const countries = cleanIso3(iso3);
  return {
    threadId, title: title ?? null,
    line: line ? line.payload.text : null, lineWeek: line ? line.week : null, lineReason: line ? null : NO_READING,
    name: reading && reading.name ? reading.name.payload.text : null,
    iso3: countries, regions: regionsOfCountries(countries),
    tier, riskScore: score, riskAt: score === null ? null : analysis.generatedAt ?? null, tierReason: tier ? null : analysis ? NO_SCORE : NO_ANALYSIS,
    lastFactAt: lastFactAt ?? null, lastEntryAt: lastEntry ? lastEntry.at : null, category: categorised ? categorised.category : null, born: born ?? null, themeId: null,
  };
}

module.exports = {storyStamp, cleanIso3, NO_READING};
