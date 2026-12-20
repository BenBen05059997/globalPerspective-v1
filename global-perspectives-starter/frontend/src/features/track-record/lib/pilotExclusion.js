const PILOT_CUTOFF = '2026-07-25T00:00:00.000Z';

export function isPilotItem(item) {
  const at = item?.confirmedAt;
  return typeof at === 'string' && at.length > 0 && at < PILOT_CUTOFF;
}

export function splitPilot(recentItems) {
  const pilot = [];
  const postPilot = [];
  for (const item of recentItems || []) {
    (isPilotItem(item) ? pilot : postPilot).push(item);
  }
  return { pilot, postPilot };
}
