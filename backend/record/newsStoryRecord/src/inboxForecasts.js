'use strict';

const world = require('./_shared/world');
const forecasts = require('./_shared/forecastsInbox');

async function readForecastDays(s3json, prefix, from, to) {
  const dates = world.eachDay(from, to);
  const parts = await Promise.all(dates.map((d) => s3json.getLines(`${prefix}inbox/forecasts/${d}.jsonl`)));
  const out = new Map();
  dates.forEach((d, i) => { if (parts[i].lines.length) out.set(d, parts[i].lines); });
  return out;
}

function snapshotsOfDays(days, {from, to}) {
  const dates = [...days.keys()].sort();
  const {rows, orphans} = forecasts.replay(dates.flatMap((d) => days.get(d)));
  return {snapshots: world.snapshotsOfRows(rows, {from, to}), orphans, days: dates};
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function compareSnapshots(log, fromInbox, {skipDays = []} = {}) {
  const skip = new Set(skipDays);
  const a = new Map(log.filter((s) => !skip.has(s.date)).map((s) => [s.sourceKey, s]));
  const b = new Map(fromInbox.filter((s) => !skip.has(s.date)).map((s) => [s.sourceKey, s]));
  const differences = [];
  for (const [key, s] of a) {
    const o = b.get(key);
    if (!o) differences.push({sourceKey: key, date: s.date, only: 'log'});
    else if (!sameJson(s, o)) differences.push({sourceKey: key, date: s.date, fields: [...new Set([...Object.keys(s), ...Object.keys(o)])].filter((k) => !sameJson(s[k], o[k]))});
  }
  for (const [key, s] of b) if (!a.has(key)) differences.push({sourceKey: key, date: s.date, only: 'inbox'});
  return {snapshots: a.size, differing: differences.length, differences};
}

module.exports = {readForecastDays, snapshotsOfDays, compareSnapshots};
