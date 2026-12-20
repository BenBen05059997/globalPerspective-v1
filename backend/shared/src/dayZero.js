'use strict';

function utcDay(ms) { return new Date(ms).toISOString().slice(0, 10); }

function archiveRowKey(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `archive#${y}-${m}-${d}`;
}

function keepDayZero(entries, nowMs = Date.now()) {
  const today = utcDay(nowMs);
  return (Array.isArray(entries) ? entries : []).filter((e) => {
    const t = Date.parse(e && e.archivedAt);
    return Number.isFinite(t) && utcDay(t) === today;
  });
}

module.exports = { keepDayZero, utcDay, archiveRowKey };
