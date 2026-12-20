export const ACCURACY_UNLOCK_AT = 150;

export function isAccuracyLocked(postPilotResolved) {
  return (Number(postPilotResolved) || 0) < ACCURACY_UNLOCK_AT;
}

export function accuracyProgress(postPilotResolved) {
  const n = Math.max(0, Number(postPilotResolved) || 0);
  const pct = Math.max(0, Math.min(100, Math.round((n / ACCURACY_UNLOCK_AT) * 100)));
  return { n, target: ACCURACY_UNLOCK_AT, pct, locked: n < ACCURACY_UNLOCK_AT };
}
