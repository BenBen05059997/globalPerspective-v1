// StoryList — today's stories on the home page (first screen SPEC §3, §6): one ordered list, the lead story drawn as its card on
// top. The builder stamps the order, the lead and every line (index/today.json, decision 0058); this file only draws them.
//   variant 'column'  desktop column: header, the lead's card, then a row per other story, then `children` (Other alerts fold)
//   variant 'list'    phone LIST: header, every story as a row (the lead is row 1), then `children`
//   variant 'lead'    phone MAP: only the card (or the line that stands in its place)
// A row is the shared StoryRow (chip = the story's level as a word; "Not scored" with no level) with its pins folded under it.
// States: loading, failed, edition older than 7 days (rows dimmed, "paused"), older than 30 days (hidden, counted), no lead.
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

/** One story row: the stamp's level, newest country, name (or headline) and last-change line; the edition item when no stamp. */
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

/**
 * rows          [{ id, story, topic }] in the stamped order (lib/firstScreen.js storyRows)
 * lead          { id, story } of the card, or null (no card)
 * noLead        true when the builder named no lead though high and elevated stories exist (the line stands in the card's place)
 * status        'loading' | 'failed' | 'ready'
 * freshness     the edition's age: 'older' (7-30 days) | 'hidden' (30+) | anything else
 * editionDay    'YYYY-MM-DD' of today.json `updatedAt` (header date, the card's strip)
 * pinsByStory   Map storyId -> pins; focusId = the selected pin; activeId = the selected story
 * short         a short desktop column: the card's compact form (LeadCard `short`)
 */
export default function StoryList({
  variant = 'column', rows = [], lead = null, noLead = false, status = 'ready', freshness = null, editionDay = '',
  pinsByStory = null, focusId = null, activeId = null, onSelectStory, onSelectPin, peek = null, asOf = null, short = false, children = null,
}) {
  const headId = useId();
  // The "Next:" bar (SPEC §11.1): while the card fills the column and no row is in view, a bar at the foot of the scroll area
  // names the next story and scrolls to it. Watched with an IntersectionObserver on the first row, inside the column's scroll area.
  const firstRowRef = useRef(null);
  const [firstInView, setFirstInView] = useState(true);
  const watchFirst = variant === 'column' && lead && status === 'ready' && freshness !== 'hidden';
  const firstId = watchFirst ? rows.find((r) => r.id !== lead.id)?.id || null : null;
  useEffect(() => {
    const el = firstRowRef.current;
    if (!firstId || !el || typeof IntersectionObserver !== 'function') { setFirstInView(true); return undefined; }
    // In view = at least half of the first row shows (a sliver at the column's foot is not a row the reader can see).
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

  // Loading or failed: one line in the list's place; the other alerts (`children`) still come from the map file.
  const line = status === 'loading'
    ? <BootLoader variant="inline" className="gp-boot--tight" label="Loading today’s stories" text="Loading today’s stories" />
    : status === 'failed' ? <p className="sh-muted sh-list-failed">{FAILED_TEXT}</p> : null;
  if (variant === 'lead') return line || card || noLeadLine;
  if (line) return <>{line}{children}</>;

  const shown = hidden ? [] : rows.filter((r) => variant === 'list' || !card || r.id !== lead.id);
  const date = shortDay(editionDay);
  const nextBar = variant === 'column' && card && shown.length ? shown[0] : null;
  const nextMore = rows.length > 2 ? ` · ${rows.length - 2} more` : ''; // the title alone is cut with "…", never the count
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
