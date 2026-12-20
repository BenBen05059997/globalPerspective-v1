import { useState } from 'react';
import { Link } from 'react-router';
import Button from '@/shared/ui/Button.jsx';
import { nearestWeek, labelledDateKeys, editionDateLabel } from '@/features/briefings/lib/editions.js';
import '@/features/briefings/components/EditionsStrip.css';

export default function EditionsStrip({ marks, currentDateKey, onSelect, onGoLatest, latestLabel }) {
  const [explain, setExplain] = useState(null);
  if (!marks || marks.length === 0) return null;
  const ordered = [...marks].reverse();
  const dateKeysAsc = ordered.map((m) => m.dateKey);
  const labelled = labelledDateKeys(dateKeysAsc, currentDateKey);

  return (
    <div className="bm-editions" role="group" aria-label="Editions">
      <div className="bm-editions-track">
        {ordered.map((m) => {
          const label = editionDateLabel(m.dateKey);
          const showLabel = labelled.has(m.dateKey);
          if (m.status === 'exists') {
            return (
              <button
                key={m.dateKey}
                type="button"
                className={`bm-edition-mark bm-edition-solid${m.current ? ' current' : ''}`}
                title={`${label} — edition available`}
                aria-label={`${label}, edition available${m.current ? ', currently showing' : ''}`}
                onClick={() => onSelect && onSelect(m.dateKey)}
                disabled={!onSelect}
              >
                <span className="bm-edition-dot" aria-hidden="true">●</span>
                {showLabel && <span className="bm-edition-label">{label}</span>}
              </button>
            );
          }
          const dashed = m.status === 'none';
          return (
            <button
              key={m.dateKey}
              type="button"
              className={`bm-edition-mark bm-edition-${dashed ? 'dashed' : 'unknown'}`}
              title={dashed ? `${label} — no edition was published` : `${label} — not yet checked`}
              aria-label={`${label}, ${dashed ? 'no edition was published' : 'not yet checked'}`}
              onClick={() => setExplain(m.dateKey)}
            >
              <span className="bm-edition-dot" aria-hidden="true">{dashed ? '○' : '?'}</span>
              {showLabel && <span className="bm-edition-label">{label}</span>}
            </button>
          );
        })}
      </div>

      {explain && (
        <div className="bm-edition-explain" role="status">
          <span>
            No edition was published for {editionDateLabel(explain)}.
          </span>
          {onGoLatest && (
            <Button compact onClick={() => { onGoLatest(); setExplain(null); }}>
              Show the latest edition{latestLabel ? ` (${latestLabel})` : ''} →
            </Button>
          )}
          <Button variant="icon" compact label="Dismiss" onClick={() => setExplain(null)}>×</Button>
        </div>
      )}
    </div>
  );
}

export function WeeklyEditionNav({ weekOf, requestedWeek, weeks, hrefForWeek }) {
  if (!weekOf) return null;
  const label = editionDateLabel(weekOf);
  const before = nearestWeek(weeks, weekOf, -1);
  return (
    <div className="bm-editions bm-editions-weekly" role="group" aria-label="Editions">
      <div className="bm-editions-track">
        {before && <Link className="bm-edition-step" to={hrefForWeek(before)}>← Week before</Link>}
        <span className="bm-edition-mark bm-edition-solid current" aria-label={`Week ending ${label}, currently showing`} title={`Week ending ${label}`}>
          <span className="bm-edition-dot" aria-hidden="true">●</span>
          <span className="bm-edition-label">Week ending {label}</span>
        </span>
        {requestedWeek && <Link className="bm-edition-step" to={hrefForWeek(null)}>Latest edition →</Link>}
      </div>
    </div>
  );
}
