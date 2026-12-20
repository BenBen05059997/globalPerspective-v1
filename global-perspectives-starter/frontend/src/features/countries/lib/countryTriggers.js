export function futureDatedTriggers(deadlines = [], now = Date.now(), limit = 2) {
  if (!Array.isArray(deadlines)) return [];
  const nowDay = new Date(now).setUTCHours(0, 0, 0, 0);
  return deadlines
    .filter((d) => d?.deadline)
    .map((d) => ({ ...d, deadlineMs: new Date(d.deadline).getTime() }))
    .filter((d) => Number.isFinite(d.deadlineMs) && d.deadlineMs >= nowDay)
    .sort((a, b) => a.deadlineMs - b.deadlineMs)
    .slice(0, limit)
    .map((d) => ({ ...d, daysLeft: Math.max(0, Math.round((d.deadlineMs - nowDay) / 86400000)) }));
}
