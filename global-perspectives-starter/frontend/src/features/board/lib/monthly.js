import { dueBranches } from '@/features/board/components/DueStrip.jsx';
import { dueCounts, uniqueStories, branchesOf } from '@/features/board/lib/branchDays.js';

const DAY = 86400000;
const MONTH_DAYS = 30;
const QUIET_DAYS = 28;
const day = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : '');
const ago = (today, n) => new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10);

function summaryVersions(board) {
  return (board?.summary?.versions || []).filter((v) => v?.text && day(v.writtenAt))
    .map((v) => ({ text: v.text, date: day(v.writtenAt) })).sort((a, b) => (a.date < b.date ? 1 : -1));
}

export const firstLine = (text) => (/^[\s\S]*?[.!?](?=\s|$)/.exec(text.trim())?.[0] || text.trim());

const branchRows = (stories) => uniqueStories(stories).flatMap(({ story }) => branchesOf(story));

export function monthlyView(board, stories, today) {
  const since = ago(today, MONTH_DAYS);
  const versions = summaryVersions(board);
  const branches = branchRows(stories);
  const settledOn = (b) => ['yes', 'no'].includes(b.verdict?.result);

  const ours = {
    settled: branches.filter((b) => settledOn(b) && day(b.verdict.at) >= since).length,
    ...dueCounts(stories, today),
  };
  const weighted = Object.entries(board?.weights || {}).flatMap(([forkId, byBranch]) => Object.keys(byBranch).map((branchId) => ({ forkId, branchId })));
  const yours = {
    set: weighted.length,
    settled: weighted.filter((w) => branches.some((b) => b.forkId === w.forkId && b.branchId === w.branchId && settledOn(b))).length,
  };

  const strings = (board?.strings || []).flatMap((s) => {
    if (s.cutAt && day(s.cutAt) >= since && s.owner === 'yours') return [{ ...s, change: 'cut', date: day(s.cutAt) }];
    if (!s.cutAt && s.keptAt && day(s.keptAt) >= since) return [{ ...s, change: s.owner === 'yours' ? 'kept' : 'held', date: day(s.keptAt) }];
    return [];
  }).sort((a, b) => (a.date < b.date ? 1 : -1));

  const quiet = (board?.pins || []).filter((p) => p.kind === 'thread' && !p.retiredAt && day(p.lastMoved) && day(p.lastMoved) <= ago(today, QUIET_DAYS))
    .map((p) => ({ pinId: p.pinId, weeks: Math.floor((Date.parse(today) - Date.parse(day(p.lastMoved))) / (7 * DAY)) }));

  return {
    arc: versions.filter((v) => v.date >= since).reverse(),
    previous: versions.slice(1),
    strings,
    ours: ours.settled || ours.dueThisWeek || ours.late ? ours : null,
    yours: yours.set ? yours : null,
    missed: board?.coverage?.note || null,
    quiet,
    dates: dueBranches(stories, today),
  };
}
