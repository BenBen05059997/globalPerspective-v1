import { createElement, useId, useState } from 'react';
import { Link } from 'react-router';
import Card from '@/shared/ui/Card.jsx';
import TierChip from '@/shared/ui/TierChip.jsx';
import DayStrip from '@/shared/ui/DayStrip.jsx';
import LastChange, { ReadSince } from '@/shared/ui/LastChange.jsx';
import { StoryName, storyName, WatchNext } from '@/shared/ui/StoryCard.jsx';
import { crisisTypeForCategory } from '@/shared/lib/crisisHue.js';
import { iso3Name } from '@/shared/lib/situationLabels.js';
import { storyHref } from '@/shared/lib/links.js';
import { PinFold } from '@/features/map/components/OtherAlerts.jsx';

const MAX_PLACES = 5;
const MAX_PLACES_SHORT = 3;

export function storyHue(category) {
  const c = crisisTypeForCategory(category);
  return c === 'neutral' ? 'var(--text-dim)' : `var(--hue-${c})`;
}

function Where({ story, max = MAX_PLACES }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const primary = story.newestStep?.primaryIso3 || null;
  const iso3 = Array.isArray(story.iso3) ? story.iso3 : [];
  if (!iso3.length && !primary) return null;
  const others = iso3.filter((c) => c !== primary).map(iso3Name);
  const rest = others.slice(max);
  const shown = (open ? others : others.slice(0, max)).join(', ');
  return (
    <p className="lc-where">
      <span className="lc-k">Where</span>{' '}
      {primary ? <span className="lc-where-first">{iso3Name(primary)}</span> : null}
      {primary && shown ? ' · ' : null}
      {shown ? <span className="lc-where-rest" id={id}>{shown}</span> : null}
      {rest.length ? (
        <>
          {' '}
          <button type="button" className="lc-where-more gp-hit" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
            {open ? 'show fewer' : `+${rest.length} more`}
          </button>
        </>
      ) : null}
    </p>
  );
}

function WatchFold({ questions }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="lc-watch">
      <button type="button" className="lc-watch-toggle gp-hit" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        What we watch next ({questions.length}) {open ? '▾' : '▸'}
      </button>
      <div id={id} hidden={!open}>{open ? <WatchNext questions={questions} all /> : null}</div>
    </div>
  );
}

export default function LeadCard({ storyId, story, editionDay = '', pins = [], focusId = null, onSelectPin, titleAs = 'h3', short = false }) {
  const name = storyName(story.name, story.title);
  const hue = storyHue(story.category);
  const watch = Array.isArray(story.watchDated) ? story.watchDated : [];
  return (
    <Card level={1} pad="sm" as="article" className="sh-lead" style={{ '--row-hue': hue }}>
      <TierChip tier={story.tier} />
      {createElement(titleAs, { className: 'sc-title lc-title' }, name ? <StoryName name={name} /> : story.title)}
      <LastChange story={story} titleIsHeadline={!name} variant="card" />
      <ReadSince story={story} storyId={storyId} />
      <Where story={story} max={short ? MAX_PLACES_SHORT : MAX_PLACES} />
      <DayStrip born={story.born} dates={story.stepDates} until={editionDay} stepCount={story.stepCount} firstRole={story.firstStep?.role} hue={hue} />
      {!watch.length ? null : short ? <WatchFold questions={watch} /> : <WatchNext questions={watch} all />}
      <div className="lc-foot">
        <PinFold pins={pins} focusId={focusId} onSelect={onSelectPin} storyId={storyId} />
        <Link className="lc-full" to={storyHref(storyId)}>Full story →</Link>
      </div>
    </Card>
  );
}
