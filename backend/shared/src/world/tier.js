'use strict';

const { tierFromScore: bands } = require('../riskDimensions');

function tierFromScore(score) {
  if (score === null || score === undefined || score === '') return null;
  const n = Number(score);
  return Number.isFinite(n) ? bands(n) : null;
}

module.exports = { tierFromScore };
