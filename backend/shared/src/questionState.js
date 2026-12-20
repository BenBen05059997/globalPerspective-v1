'use strict';

const { LEAD_MIN, LEAD_MAX, ms, daysBetween } = require('./questionPool');

function isoWeekOfDay(d) {
  const t = new Date(ms(d));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y0 = Date.UTC(t.getUTCFullYear(), 0, 1);
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t.getTime() - y0) / 86400000 + 1) / 7)).padStart(2, '0')}`;
}

function sampleState({issueDay, deadline, sampled, commitExists, drawExists}) {
  if (sampled) return 'sampled';
  const lead = daysBetween(issueDay, deadline);
  if (lead < LEAD_MIN || lead > LEAD_MAX) return 'not_eligible';
  if (!commitExists) return 'warm_up';
  if (!drawExists) return 'awaiting_draw';
  return 'not_sampled';
}

function outcomeState({sampled, result, deadline, today}) {
  if (!sampled) return null;
  if (result) return result === 'yes' ? 'yes' : result === 'no' ? 'no' : 'void';
  return String(deadline).slice(0, 10) < String(today).slice(0, 10) ? 'past_deadline_unchecked' : 'awaiting';
}

module.exports = {LEAD_MIN, LEAD_MAX, isoWeekOfDay, sampleState, outcomeState};
