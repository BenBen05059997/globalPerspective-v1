'use strict';

const DAY_MS = 86400000;
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const dayStart = (day) => Date.parse(`${day}T00:00:00.000Z`);

function lastDays(now, n) {
  const end = dayStart(dayOf(now));
  return Array.from({ length: n }, (_, i) => dayOf(end - (n - 1 - i) * DAY_MS));
}

const isClosed = (day, now, afterHour) => new Date(now).getTime() >= dayStart(day) + DAY_MS + afterHour * 3600000;

const isSunday = (day) => new Date(dayStart(day)).getUTCDay() === 0;

function isoWeek(day) {
  const d = new Date(dayStart(day));
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow + 3);
  const year = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week = 1 + Math.round(((d - jan4) / DAY_MS - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

module.exports = { DAY_MS, dayOf, dayStart, lastDays, isClosed, isSunday, isoWeek };
