import { utcDayLabel } from '@/shared/lib/freshness.js';
import '@/features/map/components/HudStatusLine.css';

function fmtDate(d) {
  const x = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(x.getTime())) return null;
  return utcDayLabel(x);
}

export function statusLineText(paused, gdacs) {
  if (!paused) return null;
  const parts = [
    paused.beyondLookback
      ? `New stories and analysis paused · ${paused.text}`
      : `New stories and analysis paused since ${paused.label}`,
  ];
  if (gdacs?.state === 'live') parts.push('disaster alerts live');
  else if (gdacs?.state === 'stale' && gdacs.checkedAt && fmtDate(gdacs.checkedAt)) parts.push(`disaster alerts last checked ${fmtDate(gdacs.checkedAt)}`);
  return parts.join(' · ');
}

export default function HudStatusLine({ paused, gdacs }) {
  const text = statusLineText(paused, gdacs);
  if (!text) return null;
  return (
    <div className="hud-status-line" role="status">
      <span className="hud-status-dot" aria-hidden="true">●</span>
      <span className="hud-status-text" title={text}>{text}</span>
    </div>
  );
}
