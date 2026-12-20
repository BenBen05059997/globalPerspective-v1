import { DAY, ms, iso, mondayOnOrAfter } from '@/features/track-record/lib/utcDay.js';

const GRACE = 3;

export function estimateAccuracyWindow({
  sampled = [], weeks = [], target = 150, now = new Date(), plannedK = 22,
  voidLow = 0, voidHigh = 0.25, minLead = 7, maxLead = 90, horizonWeeks = 90,
} = {}) {
  if (!Array.isArray(weeks) || weeks.length === 0) return null;
  const nowDay = ms(iso(new Date(now).getTime()));

  const resolvedNow = sampled.filter((s) => s.state === 'yes' || s.state === 'no').length;
  const events = [];
  for (const s of sampled) {
    if (s.state !== 'awaiting' && s.state !== 'past_deadline_unchecked') continue;
    events.push(mondayOnOrAfter(Math.max(ms(s.deadline) + GRACE * DAY, nowDay)));
  }

  const drawn = weeks.filter((w) => w.drawn && typeof w.picked === 'number');
  const perWeekSource = drawn.length >= 2 ? 'observed' : 'published';
  const K = drawn.length >= 2 ? Math.round(drawn.reduce((a, w) => a + w.picked, 0) / drawn.length) : plannedK;

  const leadsObserved = sampled
    .map((s) => (s.issuedAt && s.deadline ? Math.round((ms(s.deadline) - ms(s.issuedAt)) / DAY) : null))
    .filter((l) => l != null && l >= minLead && l <= maxLead)
    .sort((a, b) => a - b);
  const leadSource = leadsObserved.length >= 10 ? 'observed' : 'published';
  const L = leadsObserved.length >= 10 ? leadsObserved : Array.from({ length: maxLead - minLead + 1 }, (_, i) => minLead + i);

  const starts = weeks.filter((w) => !w.drawn).map((w) => ms(w.weekStart));
  let next = Math.max(...weeks.map((w) => ms(w.weekStart))) + 7 * DAY;
  while (starts.length < horizonWeeks) { starts.push(next); next += 7 * DAY; }
  starts.sort((a, b) => a - b);
  starts.forEach((start, wi) => {
    for (let i = 0; i < K; i++) {
      const issue = start + (i % 7) * DAY;
      const deadline = issue + L[(i * 37 + wi * 11) % L.length] * DAY;
      events.push(mondayOnOrAfter(Math.max(deadline + GRACE * DAY, start + 7 * DAY)));
    }
  });
  events.sort((a, b) => a - b);

  const reach = (v) => {
    for (let t = mondayOnOrAfter(nowDay); t <= nowDay + horizonWeeks * 7 * DAY; t += 7 * DAY) {
      let n = 0;
      while (n < events.length && events[n] <= t) n++;
      if (resolvedNow + n * (1 - v) >= target) return iso(t);
    }
    return null;
  };
  const earliest = reach(voidLow);
  const latest = reach(voidHigh);
  if (!earliest || !latest) return null;
  return {
    earliest, latest,
    basis: { locked: sampled.length, perWeek: K, perWeekSource, leadSource, voidLow, voidHigh },
  };
}
