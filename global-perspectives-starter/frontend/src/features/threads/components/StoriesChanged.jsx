import { useState } from 'react';
import Button from '@/shared/ui/Button.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import CategoryTag from '@/shared/ui/CategoryTag.jsx';
import StoryLine from '@/features/threads/components/StoryLine.jsx';
import { changedSince, risingThreads, ageDaysOf, listCounts } from '@/features/threads/lib/storyGroups';
import EntityLink from '@/shared/ui/EntityLink.jsx';

const LIMIT = 8;

function visitLabel(ms) {
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function ChangedList({ threads, analyses, baseline, now, peek }) {
  const [all, setAll] = useState(false);
  if (!Number.isFinite(baseline)) return null;
  const items = changedSince(threads, baseline);
  const shown = all ? items : items.slice(0, LIMIT);
  return (
    <section className="sf-changed" id="sf-changed" aria-labelledby="sf-changed-h">
      <SectionHeader label="Changed since your last visit" count={items.length} hint={`since ${visitLabel(baseline)}`} id="sf-changed-h" />
      {items.length === 0 ? (
        <p className="sf-muted">Nothing has changed since your last visit.</p>
      ) : (
        <ul className="sf-list">
          {shown.map((t) => <StoryLine key={t.threadId} thread={t} analysis={analyses?.[t.threadId]} now={now} peek={peek} showCount={false} showText={false} scope="rail" />)}
        </ul>
      )}
      {items.length > shown.length ? <Button className="sf-more" onClick={() => setAll(true)}>Show {items.length - shown.length} more</Button> : null}
    </section>
  );
}

export function railRising(threads, now) {
  return risingThreads(threads.filter((t) => ageDaysOf(t, now) <= 7), now, 5);
}

function Rising({ threads, now }) {
  const items = railRising(threads, now);
  if (!items.length) return null;
  return (
    <section className="sf-rising-rail" aria-labelledby="sf-rising-h">
      <SectionHeader label="Gaining coverage this week" id="sf-rising-h" hint="new or rising on the Board" />
      <ul className="sf-rise-list">
        {items.map((t) => (
          <li key={t.threadId}>
            <EntityLink
              kind="story" id={t.threadId}
              topic={{ title: t.latestTitle, category: t.category, regions: t.regions, sources: t.sourceCount }}
              asOf={t.changedAt}
              className="sf-rise-row"
            >
              <CategoryTag category={t.category} />
              <span className="sf-rise-title">{t.latestTitle}</span>
              <span className="sf-count">{listCounts(t.articleCount, t.dayCount)}</span>
            </EntityLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function StoriesChanged({ threads, analyses, baseline, now, peek, showRising = true }) {
  if (!Number.isFinite(baseline) && !(showRising && railRising(threads, now).length)) return null;
  return (
    <div className="sf-rail">
      <ChangedList threads={threads} analyses={analyses} baseline={baseline} now={now} peek={peek} />
      {showRising ? <Rising threads={threads} now={now} /> : null}
    </div>
  );
}
