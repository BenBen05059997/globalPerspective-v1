import { shortDay, sinceWord } from '@/shared/ui/StoryCard.jsx';
import '@/shared/ui/blocks.css';

// DayStrip (first screen SPEC §2f, BOARD decision 2f): one unit per day from the story's `born` to the edition day (`until`),
// a full-height bar on each day with a step (`dates` = the stamped `stepDates`), only the baseline on a day without one, so
// filled and empty differ by shape and not by colour alone. Days are never grouped. Up to 60 days each bar keeps a gap of 0.2
// of a day; past that, consecutive days are drawn as one run so they read solid and a single empty day is a notch.
// One step day: no strip, one line ("Began Dec 5 · 2 steps on 1 day"). No dates: nothing. Every value is a stamp; none is guessed.
const DAY_MS = 86400000;
const GAP_UP_TO = 60;

const dayOf = (s) => (String(s || '').match(/^\d{4}-\d{2}-\d{2}/) || [''])[0];
const dayNum = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS);

/** The left word by the `sinceWord` rule: a first step that is not a start or a measure may be older than our record. */
const beganLabel = (firstRole, day) =>
  `${sinceWord({ firstStep: firstRole ? { role: firstRole } : null }) === 'since' ? 'Began' : 'In our record since'} ${shortDay(day)}`;

export default function DayStrip({ born, dates, until, stepCount, firstRole, hue = 'var(--text-muted)' }) {
  const days = [...new Set((Array.isArray(dates) ? dates : []).map(dayOf).filter(Boolean))].sort();
  if (!days.length) return null;
  const first = days[0];
  const last = days[days.length - 1];
  const start = dayOf(born) && dayOf(born) < first ? dayOf(born) : first;
  const began = beganLabel(firstRole, start);

  if (days.length === 1) {
    const n = Number(stepCount) || 0;
    const count = n === 1 ? ' · 1 step' : n > 1 ? ` · ${n} steps on 1 day` : '';
    return <p className="gp-days gp-days--one">{began}{count}</p>;
  }

  const end = dayOf(until) > last ? dayOf(until) : last;
  const s0 = dayNum(start);
  const total = dayNum(end) - s0 + 1;
  const filled = days.map((d) => dayNum(d) - s0);
  const label = `${began}, newest step ${shortDay(last)}: steps on ${filled.length} of ${total} days.`;

  // [x, width] per bar: one per day with a gap, or one per run of consecutive days without.
  const gap = total <= GAP_UP_TO ? 0.2 : 0;
  const bars = [];
  for (const i of filled) {
    const prev = bars[bars.length - 1];
    if (!gap && prev && prev[0] + prev[1] === i) prev[1] += 1;
    else bars.push([i, 1]);
  }

  return (
    <div className="gp-days" style={{ '--days-hue': hue }}>
      <svg
        className="gp-days__svg" role="img" aria-label={label}
        viewBox={`0 0 ${total} 1`} preserveAspectRatio="none" shapeRendering="crispEdges"
      >
        <rect className="gp-days__base" x="0" y={15 / 16} width={total} height={1 / 16} aria-hidden="true" />
        {bars.map(([x, w]) => (
          <rect key={x} className="gp-days__bar" x={x + gap / 2} y="0" width={w - gap} height="1" aria-hidden="true" />
        ))}
      </svg>
      <div className="gp-days__ends" aria-hidden="true">
        <span>{began}</span>
        <span className="gp-days__end">Newest step {shortDay(last)}</span>
      </div>
    </div>
  );
}
