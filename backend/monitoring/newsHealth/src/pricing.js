'use strict';

function priceFor(prices, model, day) {
  const list = (prices.prices || []).filter((p) => p.model === model || (p.aliases || []).includes(model));
  if (!list.length) return null;
  list.sort((a, b) => a.validFrom.localeCompare(b.validFrom));
  const inForce = list.filter((p) => p.validFrom <= day);
  return inForce.length ? inForce[inForce.length - 1] : list[0];
}

function isPeak(prices, hourIso) {
  const d = new Date(hourIso);
  const peak = prices.peak || {};
  return (peak.daysUtc || []).includes(d.getUTCDay()) && (peak.hoursUtc || []).includes(d.getUTCHours());
}

function usageUsd(prices, { model, hourIso, promptTokens, completionTokens, cacheHitTokens }) {
  const p = priceFor(prices, model, hourIso.slice(0, 10));
  if (!p) return null;
  const rate = isPeak(prices, hourIso) ? p.peak : p.offPeak;
  const hit = Math.min(cacheHitTokens || 0, promptTokens || 0);
  return ((hit * rate.cacheHit) + (((promptTokens || 0) - hit) * rate.in) + ((completionTokens || 0) * rate.out)) / 1e6;
}

const round = (n, places = 4) => (n == null ? null : Math.round(n * 10 ** places) / 10 ** places);

module.exports = { priceFor, isPeak, usageUsd, round };
