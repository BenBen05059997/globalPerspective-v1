const KNOWN_LEVELS = new Set(['green', 'orange', 'red']);

function fromEvidence(evidence) {
  const lvl = evidence?.gdacs_level || evidence?.gdacsLevel;
  return typeof lvl === 'string' && lvl.trim() ? lvl.trim() : null;
}

function fromWhatChanged(whatChanged) {
  if (typeof whatChanged !== 'string' || !whatChanged) return null;
  const arrow = whatChanged.match(/→\s*([A-Za-z]+)/);
  if (arrow) return arrow[1];
  const opened = whatChanged.match(/^GDACS\s+([A-Za-z]+)\s+alert/i);
  if (opened) return opened[1];
  return null;
}

export function gdacsLevelBadge(situation, evidence = null) {
  if (!situation || situation.source !== 'gdacs') return null;
  const level = fromEvidence(evidence) || fromEvidence(situation.evidence) || fromWhatChanged(situation.what_changed);
  if (!level) return null;
  const lower = level.toLowerCase();
  if (!KNOWN_LEVELS.has(lower)) return null;
  return `${level.toUpperCase()} ALERT`;
}

export default gdacsLevelBadge;
