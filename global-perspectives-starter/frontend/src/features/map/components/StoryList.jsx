import { useEffect, useId, useRef, useState } from 'react';
import StoryRow from '@/shared/ui/StoryRow.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import CategoryTag from '@/shared/ui/CategoryTag.jsx';
import BootLoader from '@/shared/ui/boot/BootLoader.jsx';
import { lastChangeText } from '@/shared/ui/LastChange.jsx';
import { NewestStepLine, StoryName, storyName, shortDay } from '@/shared/ui/StoryCard.jsx';
import { crisisTypeForCategory } from '@/shared/lib/crisisHue.js';
import { iso3Name } from '@/shared/lib/situationLabels.js';
import { peekData } from '@/shared/lib/peekData.js';
import { stampTopic } from '@/features/map/lib/deepLinks.js';
import LeadCard from '@/features/map/components/LeadCard.jsx';
import { PinFold } from '@/features/map/components/OtherAlerts.jsx';

export const FAILED_TEXT = 'Today’s stories could not be loaded right now.';
export const NO_LEAD_TEXT = 'No lead story today: every high and elevated story has steps newer than our read.';

const hiddenText = (n) => `${n} older stor${n === 1 ? 'y' : 'ies'} past 30 days, hidden from the map.`;

const rowTitle = (row) => storyName(row.story?.name, row.story?.title || row.topic?.title) || row.story?.title || row.topic?.title || '';

function Row({ row, active, dim, pins, focusId, onSelectStory, onSelectPin, peek, asOf, liRef = null }) {
  const { id, story, topic } = row;
  const title = story?.title || topic?.title || '';
  const name = storyName(story?.name, title);
  const crisis = crisisTypeForCategory(story?.category || topic?.category);
  const place = story?.newestStep?.primaryIso3 ? iso3Name(story.newestStep.primaryIso3) : (story ? null : topic?.primaryCountry || null);
  return (
    <li className="sh-row" ref={liRef}>
      <StoryRow
        as="div"
        id={id}
        active={active}
        dim={dim}
        onClick={() => onSelectStory && onSelectStory(id)}
        title={name ? <StoryName name={name} interactive={false} small /> : title}
        place={place}
        crisis={crisis === 'neutral' ? null : crisis}
        tier={story?.tier || null}
        chip={story ? null : (topic?.category ? <CategoryTag category={topic.category} /> : null)}
        meta={story ? null : <NewestStepLine story={null} role={topic?.role} />}
        newest={story ? lastChangeText(story, { titleIsHeadline: !name })?.row : null}
        peek={peek}
        peekData={peekData(topic || stampTopic(id, story), { asOf })}
        controlProps={{ 'data-story-id': id }}
      />
      <PinFold pins={pins} focusId={focusId} onSelect={onSelectPin} storyId={id} />
    </li>
  );
}

export default function StoryList({
  variant = 'column', rows = [], lead = null, noLead = false, status = 'ready', freshness = null, editionDay = '',
  pinsByStory = null, focusId = null, activeId = null, onSelectStory, onSelectPin, peek = null, asOf = null, short = false, children = null,
}) {
  const headId = useId();
  const firstRowRef = useRef(null);
  const [firstInView, setFirstInView] = useState(true);
  const watchFirst = variant === 'column' && lead && status === 'ready' && freshness !== 'hidden';
  const firstId = watchFirst ? rows.find((r) => r.id !== lead.id)?.id || null : null;
  useEffect(() => {
    const el = firstRowRef.current;
    if (!firstId || !el || typeof IntersectionObserver !== 'function') { setFirstInView(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setFirstInView(e.isIntersecting && e.intersectionRatio >= 0.5), { root: el.closest('.sh-rail'), threshold: [0, 0.5, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, [firstId]);
  const hidden = freshness === 'hidden';
  const pinsOf = (id) => pinsByStory?.get(id) || [];
  const card = lead && !hidden ? (
    <LeadCard
      storyId={lead.id} story={lead.story} editionDay={editionDay} pins={pinsOf(lead.id)} focusId={focusId} onSelectPin={onSelectPin}
      titleAs={variant === 'lead' ? 'h2' : 'h3'} short={short}
    />
  ) : null;
  const noLeadLine = !card && noLead && !hidden ? <p className="sh-muted sh-nolead">{NO_LEAD_TEXT}</p> : null;

  const line = status === 'loading'
    ? <BootLoader variant="inline" className="gp-boot--tight" label="Loading today’s stories" text="Loading today’s stories" />
    : status === 'failed' ? <p className="sh-muted sh-list-failed">{FAILED_TEXT}</p> : null;
  if (variant === 'lead') return line || card || noLeadLine;
  if (line) return <>{line}{children}</>;

  const shown = hidden ? [] : rows.filter((r) => variant === 'list' || !card || r.id !== lead.id);
  const date = shortDay(editionDay);
  const nextBar = variant === 'column' && card && shown.length ? shown[0] : null;
  const nextMore = rows.length > 2 ? ` · ${rows.length - 2} more` : '';
  const toFirstRow = () => {
    const btn = firstRowRef.current?.querySelector('[data-story-id]');
    btn?.scrollIntoView?.({ block: 'nearest' });
    btn?.focus?.();
  };
  return (
    <section className="sh-list" aria-labelledby={headId} tabIndex={-1}>
      <SectionHeader
        as="h2" id={headId} className="sh-list-head" label="Today’s stories"
        count={`${rows.length}${date ? ` · ${date}` : ''}`}
        hint={freshness === 'older' ? <span className="sh-paused">paused</span> : null}
      />
      {variant === 'column' ? (card || noLeadLine) : null}
      {nextBar && !firstInView ? (
        <button type="button" className="sh-nextbar" onClick={toFirstRow} aria-label={`Next: ${rowTitle(nextBar)}${nextMore} ↓`}>
          <span className="sh-nextbar-title">Next: {rowTitle(nextBar)}</span>
          <span className="sh-nextbar-more">{nextMore} ↓</span>
        </button>
      ) : null}
      {shown.length ? (
        <ul className="sh-rows">
          {shown.map((row, i) => (
            <Row
              key={row.id} row={row} active={row.id === activeId} dim={freshness === 'older'} pins={pinsOf(row.id)} focusId={focusId}
              onSelectStory={onSelectStory} onSelectPin={onSelectPin} peek={peek} asOf={asOf} liRef={i === 0 ? firstRowRef : null}
            />
          ))}
        </ul>
      ) : null}
      {hidden && rows.length ? <p className="sh-muted sh-list-hidden">{hiddenText(rows.length)}</p> : null}
      {children}
    </section>
  );
}
