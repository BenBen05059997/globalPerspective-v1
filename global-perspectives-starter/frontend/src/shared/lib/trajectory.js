const TRAJECTORY = {
  escalating: { dir: 'up', label: 'Escalating' },
  stable: { dir: 'flat', label: 'Stable' },
  'de-escalating': { dir: 'down', label: 'De-escalating' },
};

export function trajectoryOf(value) {
  if (!value) return null;
  return TRAJECTORY[String(value).toLowerCase().trim()] || TRAJECTORY.stable;
}
