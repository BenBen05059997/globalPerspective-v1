import Card from '@/shared/ui/Card.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import { sumCounts } from '@/features/board/lib/recordProjection.js';
import { dueCounts } from '@/features/board/lib/branchDays.js';
import { dayMonth } from '@/shared/lib/branchWording.js';
export default function UnsettledZone({ ids, counts, stories, today }) {
  const { byDate, loading, error, week, since, visit } = counts;
  const generated = week.some((d) => byDate[d]);
  const counted = sumCounts(byDate, week, ids);
  const due = dueCounts(stories, today);
  const total = { ...counted, branchesDue: due.dueThisWeek };
  const fresh = since ? sumCounts(byDate, since, ids).newEntries : 0;
  if (error || (!loading && !generated)) return null;
  return <Card as="section" aria-label="This week, unsettled"><SectionHeader label="This week, unsettled" as="h2" />
    {loading ? <p className="board-line">Loading this week’s counts.</p>
      : !generated ? null
        : total.newEntries || total.branchesDue || total.verdicts || due.late
          ? <p className="board-line">this week, unsettled: {total.newEntries} new entries, {total.branchesDue} branches due, {total.verdicts} verdicts{due.late ? `, ${due.late} past due` : ''}</p>
          : <p className="board-line">Nothing new this week.</p>}
    {!loading && fresh > 0 && dayMonth(visit) ? <p className="board-note">{fresh} new entries since {dayMonth(visit)}</p> : null}
  </Card>;
}
