import StoryRow from '@/shared/ui/StoryRow.jsx';
import CategoryTag from '@/shared/ui/CategoryTag.jsx';
import EntryRole from '@/shared/ui/EntryRole.jsx';
import { StoryName, storyName, shortDay } from '@/shared/ui/StoryCard.jsx';
import { peekData } from '@/shared/lib/peekData.js';
import { storyHref } from '@/shared/lib/links.js';
import { crisisOf, tierOf, storySummary, watchingOf, listCounts, deriveBoardStatus } from '@/features/threads/lib/storyGroups';
import { plusMore } from '@/shared/lib/plusMore.js';

// StoryLine — one story as the shared StoryRow: crisis-hue bar, TierChip (word + ring weight, the
// number only when the analysis has a score, "Not scored" otherwise), title (the thread analysis
// title when present, else the latest entry title), place, last-change age. The whole row is the
// link to the story page; StoryPeek opens on hover/focus. A dim one-line summary (first sentence of the
// analysis story arc, else of the newest entry's summary) and a "Watching: <question>" line appear
// only when the data has them. Coverage "rising" is a small text mark
// computed from the archive's own counts; the row shows no tracker status because story threads
// carry none (the StatusGlyph vocabulary is the situations' tracker states, not coverage volume).
export function placeOf(thread) {
  const r = thread.regions || [];
  if (!r.length) return null;
  return r.slice(0, 2).join(' · ') + plusMore(r, 2);
}

export default function StoryLine({ thread, analysis = null, now, peek = null, dim = false, showCount = true, showText = true, scope = 'feed' }) {
  const title = thread.latestTitle;
  // Entries are newest day first, each day in the order we recorded them: the newest is the last of the first day.
  const newestDay = thread.entries?.[0]?.date;
  const newestEntry = (thread.entries || []).filter((e) => e.date === newestDay).at(-1) || null;
  const name = storyName(analysis?.name, title); // SPEC §6b: the stamped name + tag, then the newest step under it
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
