import StoryRow from '@/shared/ui/StoryRow.jsx';
import CategoryTag from '@/shared/ui/CategoryTag.jsx';
import EntryRole from '@/shared/ui/EntryRole.jsx';
import { StoryName, storyName, shortDay } from '@/shared/ui/StoryCard.jsx';
import { peekData } from '@/shared/lib/peekData.js';
import { storyHref } from '@/shared/lib/links.js';
import { crisisOf, tierOf, storySummary, watchingOf, listCounts, deriveBoardStatus } from '@/features/threads/lib/storyGroups';
import { plusMore } from '@/shared/lib/plusMore.js';

export function placeOf(thread) {
  const r = thread.regions || [];
  if (!r.length) return null;
  return r.slice(0, 2).join(' · ') + plusMore(r, 2);
}

export default function StoryLine({ thread, analysis = null, now, peek = null, dim = false, showCount = true, showText = true, scope = 'feed' }) {
  const title = thread.latestTitle;
  const newestDay = thread.entries?.[0]?.date;
  const newestEntry = (thread.entries || []).filter((e) => e.date === newestDay).at(-1) || null;
  const name = storyName(analysis?.name, title);
  const { tier, score } = tierOf(analysis);
  const crisis = crisisOf(thread);
  const data = peekData(
    { title, category: thread.category, regions: thread.regions, sources: thread.sourceCount },
    { asOf: thread.changedAt },
  );
  if (data) data.hint = 'Click to open the story';
  return (
    <StoryRow
      id={`${scope}:${thread.threadId}`}
      to={storyHref(thread.threadId)}
      title={name ? <StoryName name={name} interactive={false} small /> : title}
      newest={name && newestEntry ? `Newest step ${shortDay(newestEntry.date)}: ${title}` : null}
      place={placeOf(thread)}
      crisis={crisis === 'neutral' ? null : crisis}
      tier={tier}
      score={score}
      changedAt={thread.changedAt}
      now={now}
      dim={dim}
      summary={showText ? storySummary(thread, analysis) : null}
      watching={showText ? watchingOf(analysis) : null}
      peek={peek}
      peekData={data}
      meta={(
        <>
          <EntryRole role={newestEntry?.role} />
          <CategoryTag category={thread.category} />
          {showCount ? (
            <span className="sf-count">
              {listCounts(thread.articleCount, thread.dayCount)}
            </span>
          ) : null}
          {deriveBoardStatus(thread, now).key === 'rising' ? <span className="sf-rising" title="Rising on the Board: more steps in the last 3 days than in the 3 before">▲ rising</span> : null}
        </>
      )}
    />
  );
}
